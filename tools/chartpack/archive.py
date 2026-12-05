"""Portable chart-pack archive: one `<id>-<version>.plotpack` file the phone installs from.

    python3 tools/chartpack/archive.py build chartpacks/obx-ne-nc [--out DIR]
    python3 tools/chartpack/archive.py verify DIR/obx-ne-nc-<version>.plotpack

Format: a plain ZIP (PKWARE APPNOTE) whose members are all STORED (no compression), no
ZIP64, manifest.json first, then every file of manifest.json `files` in sorted order, each
with a fixed 1980-01-01 timestamp and 0644 mode, so the same pack gives a byte-identical
archive. Stored members let the app read each member by byte range and hash it without an
inflater (the app has none); the tiles are small and the index is read in place, so
compression would buy little. Any unzip tool can still open it. Without ZIP64 an archive
is capped at 4 GiB and 65535 members; both exceed the pack budget in pack.py.

`build` verifies the result and writes `<archive>.json` beside it: sha256, size, id,
version and member count (the archive cannot carry its own hash).
`verify` checks an archive without extracting it: complete ZIP, manifest.json first with a
supported schemaVersion, name matching `<id>-<version>.plotpack`, verify.py PASS recorded,
exactly the manifest's files as STORED members with matching size and sha256.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import zipfile
from pathlib import Path

# Standard library only, so the app's tests can build fixture archives with a plain python3.
MANIFEST_SCHEMA_VERSION = 1  # must equal pack.MANIFEST_SCHEMA_VERSION (tested)
SUFFIX = ".plotpack"
FIXED_TIME = (1980, 1, 1, 0, 0, 0)
MAX_MEMBERS = 0xFFFF


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def archive_name(manifest: dict) -> str:
    return f"{manifest['id']}-{manifest['version']}{SUFFIX}"


def _member(rel: str, size: int) -> zipfile.ZipInfo:
    info = zipfile.ZipInfo(rel, FIXED_TIME)
    info.compress_type = zipfile.ZIP_STORED
    info.external_attr = 0o100644 << 16
    info.create_system = 3
    info.file_size = size
    return info


def build(pack: Path, out_dir: Path, log=print) -> dict:
    manifest = json.loads((pack / "manifest.json").read_text())
    members = ["manifest.json"] + sorted(f["path"] for f in manifest["files"])
    if len(members) > MAX_MEMBERS:
        raise SystemExit(f"{len(members)} members exceed the {MAX_MEMBERS} a non-ZIP64 archive holds")
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / archive_name(manifest)
    part = out.with_name(out.name + ".part")
    try:
        with zipfile.ZipFile(part, "w", zipfile.ZIP_STORED, allowZip64=False) as z:
            for rel in members:
                src = pack / rel
                with open(src, "rb") as fin, z.open(_member(rel, src.stat().st_size), "w") as fout:
                    for chunk in iter(lambda: fin.read(1 << 20), b""):
                        fout.write(chunk)
    except zipfile.LargeZipFile as e:
        part.unlink(missing_ok=True)
        raise SystemExit(f"archive would need ZIP64 (over 4 GiB): {e}")
    part.replace(out)
    errors = verify(out)
    if errors:
        raise SystemExit(f"archive {out} failed verification: {'; '.join(errors[:5])}")
    meta = {"archive": out.name, "sha256": sha256_file(out), "size": out.stat().st_size, "id": manifest["id"], "version": manifest["version"],
            "members": len(members), "format": "ZIP, all members STORED, no ZIP64, manifest.json first (tools/chartpack/archive.py)"}
    Path(str(out) + ".json").write_text(json.dumps(meta, indent=1))
    log(f"archive {out}: {meta['size']} bytes, {meta['members']} members, sha256 {meta['sha256']}")
    return meta


def verify(path: Path) -> list[str]:
    """Every problem found, or [] when the archive can be installed. Nothing is extracted."""
    try:
        z = zipfile.ZipFile(path)
    except (zipfile.BadZipFile, OSError) as e:
        return [f"not a complete archive (truncated or not a ZIP): {e}"]
    with z:
        infos = z.infolist()
        if not infos or infos[0].filename != "manifest.json":
            return ["manifest.json is not the first member"]
        try:
            manifest = json.loads(z.read("manifest.json"))
        except (zipfile.BadZipFile, ValueError) as e:
            return [f"manifest.json unreadable: {e}"]
        if manifest.get("schemaVersion") != MANIFEST_SCHEMA_VERSION:
            return [f"unsupported manifest schemaVersion {manifest.get('schemaVersion')} (expected {MANIFEST_SCHEMA_VERSION})"]
        if path.name != archive_name(manifest):
            return [f"wrong version: archive is named {path.name} but its manifest is {archive_name(manifest)}"]
        errors = []
        if manifest.get("verification", {}).get("result") != "PASS":
            errors.append(f"pack was not verified by verify.py (result {manifest.get('verification', {}).get('result')})")
        listed = {f["path"]: f for f in manifest["files"]}
        seen = set()
        for info in infos[1:]:
            rel = info.filename
            if rel in seen:
                errors.append(f"duplicate member {rel}")
                continue
            seen.add(rel)
            f = listed.get(rel)
            if f is None:
                errors.append(f"unlisted member {rel}")
            elif info.compress_type != zipfile.ZIP_STORED:
                errors.append(f"member {rel} is compressed; members must be stored")
            elif info.file_size != f["size"]:
                errors.append(f"size mismatch {rel}: {info.file_size} != {f['size']}")
            else:
                h = hashlib.sha256()
                try:
                    with z.open(info) as src:
                        for chunk in iter(lambda: src.read(1 << 20), b""):
                            h.update(chunk)
                except (zipfile.BadZipFile, OSError, EOFError) as e:
                    errors.append(f"corrupt member {rel}: {e}")
                    continue
                if h.hexdigest() != f["sha256"]:
                    errors.append(f"sha256 mismatch {rel}")
        errors += [f"missing member {rel}" for rel in sorted(listed.keys() - seen)]
        return errors


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build")
    b.add_argument("pack", type=Path)
    b.add_argument("--out", type=Path, help="output directory (default chartpacks/.build/<id>)")
    v = sub.add_parser("verify")
    v.add_argument("archive", type=Path)
    a = ap.parse_args(argv)
    if a.cmd == "build":
        out = a.out or a.pack.resolve().parent / ".build" / a.pack.resolve().name
        build(a.pack, out)
        return 0
    errors = verify(a.archive)
    for e in errors[:20]:
        print("FAIL " + e)
    print(f"archive verification: {'FAIL' if errors else 'PASS'}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())

"""Offline verification of a built chart pack. Uses no network.

    python3 tools/chartpack/verify.py chartpacks/obx-ne-nc [--write]

Checks: manifest schema; every listed file present with matching sha256/size and no unlisted
files; style references resolve inside the pack (tile dirs, glyph ranges, sprite images);
every safety-class object (dangers, buoys, beacons, lights) of each band reaches that band's
maximum-zoom tiles (no thinning); region-edge coverage; feature-index search; pack budget.
With --write the result is recorded in manifest.json `verification` (manifest.json is not in
its own file list, so this does not invalidate the hashes).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pack as packer  # noqa: E402
import region as regions  # noqa: E402
import tiles as tilegen  # noqa: E402

REQUIRED = ["schemaVersion", "id", "version", "label", "bounds", "coverage", "sourceCells", "rejectedCells", "generatedAt", "sourceRetrievedAt",
            "schemaVersions", "horizontalDatum", "verticalReference", "supportedScales", "attribution", "portrayalLimitations", "files", "totalBytes", "verification"]


def check_files(pack: Path, manifest: dict) -> list[str]:
    errors = []
    listed = {f["path"]: f for f in manifest["files"]}
    for rel, f in listed.items():
        p = pack / rel
        if not p.is_file():
            errors.append(f"missing {rel}")
        elif p.stat().st_size != f["size"]:
            errors.append(f"size mismatch {rel}: {p.stat().st_size} != {f['size']}")
        elif packer.sha256_file(p) != f["sha256"]:
            errors.append(f"sha256 mismatch {rel}")
    for p in pack.rglob("*"):
        rel = p.relative_to(pack).as_posix()
        if p.is_file() and rel not in listed and rel not in ("manifest.json",):
            errors.append(f"unlisted file {rel}")
    return errors


def check_style(pack: Path) -> list[str]:
    errors = []
    style = json.loads((pack / "style.json").read_text())
    for sid, src in style["sources"].items():
        d = pack / src["tiles"][0].removeprefix("pack://").split("/{z}")[0]
        for z in range(src["minzoom"], src["maxzoom"] + 1):
            if not any((d / str(z)).glob("*/*.pbf")):
                errors.append(f"{sid}: no tiles at z{z}")
    fonts = {f for layer in style["layers"] for f in layer.get("layout", {}).get("text-font", [])}
    for f in sorted(fonts):
        if not (pack / "fonts" / f / "0-255.pbf").is_file():
            errors.append(f"glyphs missing for {f}")
    for suffix in ("", "@2x"):
        sj = pack / "sprites" / f"sprite{suffix}.json"
        if not sj.is_file() or not (pack / "sprites" / f"sprite{suffix}.png").is_file():
            errors.append(f"sprite{suffix} missing")
            continue
        names = set(json.loads(sj.read_text()))
        for layer in style["layers"]:
            img = layer.get("layout", {}).get("icon-image")
            # A literal name, or a ["match", input, label, output, ..., fallback] expression.
            wanted = [img] if isinstance(img, str) else (img[3:-1:2] + [img[-1]] if isinstance(img, list) else [])
            for name in wanted:
                if name not in names:
                    errors.append(f"sprite{suffix} lacks {name} ({layer['id']})")
    return errors


def _pb(buf: bytes):
    """Yield (field number, wire type, value) from a protobuf message (varint and length-delimited)."""
    i = 0
    while i < len(buf):
        key, i = _varint(buf, i)
        num, wire = key >> 3, key & 7
        if wire == 0:
            val, i = _varint(buf, i)
        elif wire == 2:
            n, i = _varint(buf, i)
            val, i = buf[i : i + n], i + n
        elif wire == 1:
            val, i = buf[i : i + 8], i + 8
        elif wire == 5:
            val, i = buf[i : i + 4], i + 4
        else:
            raise ValueError(f"wire type {wire}")
        yield num, wire, val


def _varint(buf: bytes, i: int) -> tuple[int, int]:
    shift = result = 0
    while True:
        b = buf[i]
        i += 1
        result |= (b & 0x7F) << shift
        if b < 0x80:
            return result, i
        shift += 7


def mvt_fids(tile: bytes) -> set[str]:
    """`fid` values of every feature in a Mapbox Vector Tile (spec 2.1), decoded directly."""
    fids: set[str] = set()
    for num, _, layer in _pb(tile):
        if num != 3:
            continue
        keys, values, feats = [], [], []
        for n, _, v in _pb(layer):
            if n == 3:
                keys.append(v.decode())
            elif n == 4:
                values.append(next((x.decode() for fn, _, x in _pb(v) if fn == 1), None))
            elif n == 2:
                feats.append(v)
        k = keys.index("fid") if "fid" in keys else -1
        for f in feats:
            for n, _, v in _pb(f):
                if n == 2:  # packed tags: key index, value index, ...
                    tags, j = [], 0
                    while j < len(v):
                        t, j = _varint(v, j)
                        tags.append(t)
                    for ki, vi in zip(tags[::2], tags[1::2]):
                        if ki == k and values[vi] is not None:
                            fids.add(values[vi])
    return fids


def tile_fids(pack: Path, band: int) -> set[str]:
    z = tilegen.BAND_ZOOMS[band][1]
    fids: set[str] = set()
    for tile in (pack / "tiles" / f"b{band}" / str(z)).glob("*/*.pbf"):
        fids |= mvt_fids(tile.read_bytes())
    return fids


def check_no_thinning(pack: Path, index: sqlite3.Connection, manifest: dict) -> list[str]:
    errors = []
    safety = sorted(tilegen.SAFETY)
    for scale in manifest["supportedScales"]:
        band = scale["band"]
        want = {r[0] for r in index.execute(f"SELECT fid FROM features WHERE band = ? AND objl IN ({','.join('?' * len(safety))})", (band, *safety))}
        have = tile_fids(pack, band)
        missing = want - have
        if missing:
            errors.append(f"band {band}: {len(missing)} safety objects absent from z{tilegen.BAND_ZOOMS[band][1]} tiles, e.g. {sorted(missing)[:5]}")
        scale["_safetyChecked"] = len(want)
    return errors


def point_in_geom(p, g) -> bool:
    polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"] if g["type"] == "MultiPolygon" else []
    for poly in polys:
        if regions.point_in_ring(p, [tuple(c) for c in poly[0]]) and not any(regions.point_in_ring(p, [tuple(c) for c in hole]) for hole in poly[1:]):
            return True
    return False


def check_edges(pack: Path, manifest: dict) -> tuple[list[str], dict]:
    """Sample the region boundary just inside and just outside; report coverage and best band."""
    cov = json.loads((pack / "coverage.geojson").read_text())
    covs = [f for f in cov["features"] if f["properties"]["role"] == "coverage"]
    ring = next(f for f in cov["features"] if f["properties"]["role"] == "region")["geometry"]["coordinates"][0]
    x0, y0, x1, y1 = regions.bbox([tuple(p) for p in ring])
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    samples = {"inside": [], "outside": []}
    for (ax, ay), (bx, by) in zip(ring, ring[1:]):
        for t in (0.1, 0.3, 0.5, 0.7, 0.9):
            x, y = ax + (bx - ax) * t, ay + (by - ay) * t
            for kind, sign in (("inside", 1), ("outside", -1)):
                # The region is axis-aligned: step 0.01 deg perpendicular to the edge.
                p = (x + sign * (0.01 if cx > x else -0.01), y) if ax == bx else (x, y + sign * (0.01 if cy > y else -0.01))
                bands = sorted({f["properties"]["band"] for f in covs if point_in_geom(p, f["geometry"])})
                samples[kind].append({"lon": round(p[0], 4), "lat": round(p[1], 4), "bands": bands})
    errors = [f"region edge point {s} has no ENC coverage" for s in samples["inside"] if not s["bands"]]
    return errors, samples


def check_search(index: sqlite3.Connection) -> tuple[list[str], dict]:
    found = {
        "name 'Oregon Inlet'": index.execute("SELECT COUNT(*) FROM features WHERE name LIKE '%Oregon Inlet%'").fetchone()[0],
        "class WRECKS": index.execute("SELECT COUNT(*) FROM features WHERE objl = 'WRECKS'").fetchone()[0],
        "class LIGHTS": index.execute("SELECT COUNT(*) FROM features WHERE objl = 'LIGHTS'").fetchone()[0],
        "class DEPARE": index.execute("SELECT COUNT(*) FROM features WHERE objl = 'DEPARE'").fetchone()[0],
        "class SOUNDG": index.execute("SELECT COUNT(*) FROM features WHERE objl = 'SOUNDG'").fetchone()[0],
    }
    return [f"search {k} found nothing" for k, v in found.items() if v == 0], found


def verify(pack: Path) -> dict:
    checks = []

    def record(name: str, errors: list[str], detail=None) -> None:
        checks.append({"name": name, "ok": not errors, "errors": errors[:20], **({"detail": detail} if detail is not None else {})})

    manifest = json.loads((pack / "manifest.json").read_text())
    record("manifest schema", [f"missing field {k}" for k in REQUIRED if k not in manifest])
    record("file hashes", check_files(pack, manifest))
    if not checks[-1]["ok"]:
        return {"result": "FAIL", "verifiedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "tool": "tools/chartpack/verify.py", "checks": checks}
    record("style references (tiles, glyphs, sprites)", check_style(pack))
    index = sqlite3.connect(f"file:{pack / 'feature-index.sqlite'}?mode=ro", uri=True)
    record("no thinning of safety objects at band max zoom", check_no_thinning(pack, index, manifest),
           {str(s["band"]): s.pop("_safetyChecked") for s in manifest["supportedScales"]})
    errs, samples = check_edges(pack, manifest)
    record("region edges covered", errs, samples)
    errs, found = check_search(index)
    record("feature index search", errs, found)
    budget = manifest["budget"]
    record("size budget", [] if manifest["totalBytes"] <= budget["budgetBytes"] - budget["headroomBytes"] else ["over budget"], {"totalBytes": manifest["totalBytes"]})
    return {"result": "PASS" if all(c["ok"] for c in checks) else "FAIL", "verifiedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "tool": "tools/chartpack/verify.py", "checks": checks}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("pack", type=Path)
    ap.add_argument("--write", action="store_true", help="record the result in manifest.json")
    a = ap.parse_args(argv)
    os.environ.pop("http_proxy", None)
    result = verify(a.pack)
    for c in result["checks"]:
        print(("PASS " if c["ok"] else "FAIL ") + c["name"] + ("" if c["ok"] else ": " + "; ".join(c["errors"][:5])))
    print(f"verification: {result['result']}")
    if a.write:
        m = json.loads((a.pack / "manifest.json").read_text())
        m["verification"] = result
        (a.pack / "manifest.json").write_text(json.dumps(m, indent=1))
    return 0 if result["result"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())

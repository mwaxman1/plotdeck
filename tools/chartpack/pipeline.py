"""End-to-end chart pack build: catalog -> update chain -> S-57 extract -> tiles/style -> pack -> verify -> archive.

    python3 tools/chartpack/pipeline.py --region obx-ne-nc

Downloads land in chartpacks/.build/<region>/source (archived zips + sha256 in catalog.json),
the intermediate store in chartpacks/.build/<region>/work, the pack in chartpacks/<region>, and
the installable <region>-<version>.plotpack (archive.py) plus its .json sidecar in chartpacks/.build/<region>.
Both .build and the bulky pack artifacts are gitignored; manifest.json, hashes.json and
coverage.geojson are committed.
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import archive as archiver  # noqa: E402
import catalog as cat  # noqa: E402
import extract  # noqa: E402
import pack as packer  # noqa: E402
import tiles as tilegen  # noqa: E402
import verify as verifier  # noqa: E402

REPO = HERE.parent.parent


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--region", required=True)
    ap.add_argument("--offline", action="store_true", help="reuse the archived download instead of fetching")
    a = ap.parse_args(argv)
    build = REPO / "chartpacks" / ".build" / a.region
    pack = REPO / "chartpacks" / a.region
    log_path = build / "pipeline.log"
    build.mkdir(parents=True, exist_ok=True)
    log_file = open(log_path, "w")

    def log(msg: str) -> None:
        line = f"[{time.strftime('%H:%M:%S')}] {msg}"
        print(line, flush=True)
        log_file.write(line + "\n")

    def stage(name: str, fn):
        t = time.time()
        log(f"== stage {name}")
        out = fn()
        log(f"== stage {name} done in {time.time() - t:.1f}s")
        return out

    extract.check_toolchain()
    if a.offline:
        record = json.loads((build / "source" / "catalog.json").read_text())
    else:
        record = stage("catalog+update-chain", lambda: cat.fetch_region(a.region, build / "source", log))
    accepted = [c for c in record["cells"] if c["accepted"]]
    log(f"cells: {len(accepted)} accepted, {len(record['cells']) - len(accepted)} rejected")
    index = stage("extract", lambda: extract.build(record, build / "work", log))
    # Keep the committed metadata files; everything else in the pack dir is regenerated.
    for p in pack.iterdir() if pack.exists() else []:
        if p.name not in ("manifest.json", "hashes.json", "coverage.geojson"):
            shutil.rmtree(p) if p.is_dir() else p.unlink()
    pack.mkdir(parents=True, exist_ok=True)
    tile_info = stage("tiles+style", lambda: tilegen.build(record, pack, REPO, "m", log))
    stage("pack", lambda: packer.build(record, pack, index, tile_info, a.region, log))
    result = stage("verify", lambda: verifier.verify(pack))
    for c in result["checks"]:
        log(("PASS " if c["ok"] else "FAIL ") + c["name"] + ("" if c["ok"] else ": " + "; ".join(c["errors"][:5])))
    m = json.loads((pack / "manifest.json").read_text())
    m["verification"] = result
    (pack / "manifest.json").write_text(json.dumps(m, indent=1))
    log(f"verification: {result['result']}; log at {log_path}")
    if result["result"] != "PASS":
        return 1
    stage("archive", lambda: archiver.build(pack, build, log))
    return 0


if __name__ == "__main__":
    sys.exit(main())

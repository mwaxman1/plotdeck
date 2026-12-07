"""Package the pack directory and emit ChartManifest (docs/build/04 §1).

Layout: chartpacks/<region-id>/{tiles/, style.json, sprites/, fonts/, feature-index.sqlite,
coverage.geojson, manifest.json, hashes.json}. manifest.json lists every other file with its
sha256 and size (hashes.json included); hashes.json is the same list in `sha256sum` spirit.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import shutil
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import extract  # noqa: E402
import region as regions  # noqa: E402
import tiles as tilegen  # noqa: E402

MANIFEST_SCHEMA_VERSION = 1
GIB = 1 << 30
BUDGET_BYTES = 5 * GIB
HEADROOM_BYTES = 1 * GIB

PORTRAYAL_LIMITATIONS = [
    "Planning pack — not for navigation. Custom MapLibre portrayal of NOAA ENC data: not S-52/ECDIS portrayal, not certified, and it does not inherit NOAA's certification of the source cells.",
    "Simplified symbols, not S-52: buoy shape from BOYSHP and colour from the first COLOUR code; beacons, daymarks and lights use generic marks. Light sectors, characters and ranges are not drawn — inspect the object.",
    "Depth shading uses fixed 0/2/5/10 m breaks. There is no user safety contour or safety depth.",
    "Soundings appear from the zoom derived from their SCAMIN attribute; every other portrayed object is shown at all zooms of its band (never thinned).",
    "At a band's lowest zooms, features smaller than one tile unit (1/4096 of a tile) can collapse; full geometry is present at each band's maximum tile zoom and in the feature index.",
    "Coarser bands are overzoomed beyond their compilation scale where no finer cell exists; check the scale band shown on the chart.",
    "Labels are drawn with Latin-1 (0-255) glyphs only.",
    "Dense bathymetry is not proof of obstacle-free water.",
]


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def file_list(pack: Path) -> list[dict]:
    out = []
    for p in sorted(pack.rglob("*")):
        rel = p.relative_to(pack).as_posix()
        if p.is_file() and rel not in ("manifest.json", "hashes.json"):
            out.append({"path": rel, "sha256": sha256_file(p), "size": p.stat().st_size})
    return out


def coverage(index: Path, region_id: str) -> dict:
    db = sqlite3.connect(index)
    feats = []
    for fid, cell, band, geom, attrs, cscale, edtn, updn in db.execute(
        "SELECT f.fid, f.cell, f.band, f.geom, f.attrs, c.cscale, c.edtn, c.updn FROM features f JOIN cells c ON c.name = f.cell WHERE f.objl = 'M_COVR' ORDER BY f.band, f.cell"
    ):
        catcov = json.loads(attrs).get("CATCOV")
        if catcov != 1:  # 1 = coverage available, 2 = no coverage available (S-57 CATCOV)
            continue
        feats.append({"type": "Feature", "geometry": json.loads(geom), "properties": {"role": "coverage", "fid": fid, "cell": cell, "band": band, "cscale": cscale, "edtn": edtn, "updn": updn}})
    r = regions.region(region_id)
    for role in ("region", "corridor"):
        feats.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [[list(p) for p in r[role if role == "corridor" else "polygon"]]]}, "properties": {"role": role, "name": r["name"]}})
    return {"type": "FeatureCollection", "features": feats}


def _decode(enums: dict, attr: str, code) -> dict:
    return {"code": code, "name": enums.get(attr, {}).get(str(code), f"code {code} (not in GDAL's S-57 table)")} if code is not None else {"code": None, "name": "unknown"}


def build(catalog: dict, pack: Path, index: Path, tile_info: dict, region_id: str, log=print) -> dict:
    shutil.copyfile(index, pack / "feature-index.sqlite")
    cov = coverage(index, region_id)
    (pack / "coverage.geojson").write_text(json.dumps(cov))
    _, enums = extract.s57_tables()
    db = sqlite3.connect(index)
    cells = {r[0]: r for r in db.execute("SELECT name, hdat, vdat, sdat, duni FROM cells")}
    msdat = sorted({r[0] for r in db.execute("SELECT DISTINCT verdat FROM features WHERE objl = 'M_SDAT' AND verdat IS NOT NULL")})
    mvdat = sorted({r[0] for r in db.execute("SELECT DISTINCT verdat FROM features WHERE objl = 'M_VDAT' AND verdat IS NOT NULL")})

    def grouped(col: int, attr: str) -> list[dict]:
        groups: dict = {}
        for name, *vals in cells.values():
            groups.setdefault(vals[col - 1], []).append(name)
        return [{**_decode(enums, attr, k), "cells": sorted(v)} for k, v in sorted(groups.items(), key=lambda kv: (kv[0] is None, kv[0]))]

    hdat = grouped(1, "HORDAT")
    duni = grouped(4, "DUNITS")
    if len(duni) != 1 or duni[0]["code"] != 1:
        raise SystemExit(f"depth units differ from metres in some cells: {duni}; the style's depth shading assumes metres")
    accepted = [c for c in catalog["cells"] if c["accepted"]]
    rejected = [{"name": c["name"], "edtn": c["edtn"], "updn": c["updn"], "reason": c["reason"]} for c in catalog["cells"] if not c["accepted"]]
    source_cells = [
        {"name": c["name"], "title": c["lname"], "band": c["band"], "cscale": c["cscale"], "edition": c["edtn"], "update": c["updn"],
         "issueDate": c["isdt"], "updateApplicationDate": c["uadt"], "zipSha256": c["zipSha256"], "zipSize": c["zipSize"], "retrievedAt": c["retrievedAt"],
         "files": [{"file": f["file"], "sha256": f["sha256"]} for f in c["files"]]}
        for c in accepted
    ]
    ident = hashlib.sha256(json.dumps([(c["name"], c["edition"], c["update"]) for c in source_cells]).encode()).hexdigest()[:8]
    pts = [p for f in cov["features"] if f["properties"]["role"] == "coverage" for p in extract.flat_coords(f["geometry"])]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    r = regions.region(region_id)
    by_band: dict[int, list[int]] = {}
    for c in accepted:
        by_band.setdefault(c["band"], []).append(c["cscale"])
    manifest = {
        "schemaVersion": MANIFEST_SCHEMA_VERSION,
        "id": region_id,
        "name": r["name"],
        "version": f"{catalog['catalogHeader'].get('date_created', '').replace('-', '')}-{ident}",
        "label": "planning pack — not for navigation",
        "bounds": [min(xs), min(ys), max(xs), max(ys)],
        "regionBounds": list(regions.bbox(r["polygon"])),
        "coverage": {"file": "coverage.geojson", "source": "M_COVR (CATCOV=1) of every accepted source cell, plus the region and corridor polygons"},
        "sourceCatalog": {"url": catalog["catalogUrl"], "sha256": catalog["catalogSha256"], "dtValid": catalog["catalogHeader"].get("dt_valid")},
        "sourceCells": source_cells,
        "rejectedCells": rejected,
        "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "sourceRetrievedAt": catalog["catalogRetrievedAt"],
        "schemaVersions": {"manifest": MANIFEST_SCHEMA_VERSION, "tiles": tilegen.TILE_SCHEMA_VERSION, "featureIndex": extract.INDEX_SCHEMA_VERSION, "style": tilegen.STYLE_VERSION},
        "horizontalDatum": hdat,
        "verticalReference": {
            "soundingDatum": grouped(3, "VERDAT"),
            "soundingDatumOverrides": [_decode(enums, "VERDAT", v) for v in msdat],
            "heightDatum": grouped(2, "VERDAT"),
            "heightDatumOverrides": [_decode(enums, "VERDAT", v) for v in mvdat],
            "depthUnits": duni[0],
            "note": "Cell-level values from each cell's DSPM record. M_SDAT/M_VDAT areas inside a cell override them locally; the app resolves the datum at each queried point.",
        },
        "supportedScales": [
            {"band": b, "name": tilegen.BAND_NAMES[b], "compilationScales": sorted(set(s)), "cellCount": len(s), "minzoom": tilegen.BAND_ZOOMS[b][0], "maxzoom": tilegen.BAND_ZOOMS[b][1],
             "features": tile_info["featureCounts"].get(b, 0)}
            for b, s in sorted(by_band.items())
        ],
        "fonts": tile_info["fonts"],
        "attribution": [
            "Source data: NOAA Office of Coast Survey Electronic Navigational Charts (S-57), cells and editions listed in sourceCells. Converted by PlotDeck; this pack is not an official NOAA product.",
            "Label fonts: Inter (SIL Open Font License 1.1).",
        ],
        "portrayalLimitations": PORTRAYAL_LIMITATIONS,
        "files": [],
        "totalBytes": 0,
        "budget": {"budgetBytes": BUDGET_BYTES, "headroomBytes": HEADROOM_BYTES},
        "verification": {"result": "NOT RUN"},
    }
    hashes_path = pack / "hashes.json"
    listed = [f for f in file_list(pack)]
    hashes_path.write_text(json.dumps({f["path"]: f["sha256"] for f in listed}, indent=0))
    listed.append({"path": "hashes.json", "sha256": sha256_file(hashes_path), "size": hashes_path.stat().st_size})
    manifest["files"] = listed
    manifest["totalBytes"] = sum(f["size"] for f in listed)
    if manifest["totalBytes"] > BUDGET_BYTES - HEADROOM_BYTES:
        raise SystemExit(f"pack is {manifest['totalBytes']} bytes; budget {BUDGET_BYTES} with {HEADROOM_BYTES} headroom")
    (pack / "manifest.json").write_text(json.dumps(manifest, indent=1))
    log(f"pack {pack}: {len(listed)} files, {manifest['totalBytes'] / 1048576:.1f} MiB (budget 5 GiB, headroom 1 GiB), version {manifest['version']}")
    return manifest

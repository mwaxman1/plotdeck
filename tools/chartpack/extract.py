"""S-57 extraction into the provenance-preserving intermediate store.

Toolchain: GDAL's S57 driver as bundled in the pinned pyogrio wheel (requirements.txt). The
driver applies each cell's update files (.001 ...) to the base cell; catalog.py has already
proved that chain complete and in sequence, and rejected cells are never opened here.

Output per accepted cell:
  <work>/intermediate/<CELL>.geojsonseq — one GeoJSON Feature per S-57 feature object with
      the raw object class acronym/code and the full raw attribute list (values exactly as
      the driver decodes them; nothing rounded, flattened or renamed), plus provenance.
  <work>/feature-index.sqlite — cells (DSID/DSPM: edition, update, datums, units, scale) and
      features (provenance columns, bbox, the same raw attributes, geometry) for inspection,
      search and route screening.

Coordinates are written with 7 decimals: NOAA cells use COMF = 10,000,000 (DSPM), so S-57
coordinates are integer multiples of 1e-7 degrees and this rounding is lossless.
"""

from __future__ import annotations

import csv
import json
import math
import os
import sqlite3
import struct
import sys
from pathlib import Path

import numpy as np
import pyogrio
import pyogrio.raw

GDAL_VERSION = "3.12.4"
S57_OPTIONS = "UPDATES=APPLY,SPLIT_MULTIPOINT=ON,ADD_SOUNDG_DEPTH=ON,RETURN_LINKAGES=OFF,LNAM_REFS=ON,RECODE_BY_DSSI=ON,RETURN_PRIMITIVES=OFF"
PROVENANCE = ("RCID", "PRIM", "GRUP", "OBJL", "RVER", "AGEN", "FIDN", "FIDS", "LNAM")
INDEX_SCHEMA_VERSION = 1

GDAL_DATA = Path(pyogrio.__file__).parent / "gdal_data"


def _csv(name: str) -> list[dict]:
    # GDAL ships these tables as ISO-8859-1.
    with open(GDAL_DATA / name, encoding="latin-1", newline="") as f:
        return list(csv.DictReader(f))


def s57_tables() -> tuple[dict[str, str], dict[str, dict[str, str]]]:
    """Object class names and attribute enumeration meanings from GDAL's S-57 tables."""
    classes = {r["Acronym"]: r["ObjectClass"] for r in _csv("s57objectclasses.csv")}
    code_to_acr = {r["Code"]: r["Acronym"] for r in _csv("s57attributes.csv")}
    enums: dict[str, dict[str, str]] = {}
    for r in _csv("s57expectedinput.csv"):
        acr = code_to_acr.get(r["Code"])
        if acr:
            enums.setdefault(acr, {})[r["ID"]] = r["Meaning"]
    return classes, enums


def check_toolchain() -> None:
    have = pyogrio.__gdal_version_string__
    if have != GDAL_VERSION:
        raise SystemExit(f"GDAL {have} found; this pipeline is pinned to {GDAL_VERSION} (pyogrio==0.13.0)")
    drivers = pyogrio.list_drivers()
    if "S57" not in drivers or "MVT" not in drivers:
        raise SystemExit("bundled GDAL lacks the S57 or MVT driver")


# --- WKB -> GeoJSON -------------------------------------------------------------------


def wkb_to_geojson(buf: bytes) -> dict:
    pos = 0

    def geom() -> dict:
        nonlocal pos
        order = "<" if buf[pos] == 1 else ">"
        (code,) = struct.unpack_from(order + "I", buf, pos + 1)
        pos += 5
        # Extended WKB flags the dimensions in the high bits; ISO WKB adds 1000/2000/3000.
        iso = (code & 0x0FFFFFFF) // 1000
        has_z = bool(code & 0x80000000) or iso in (1, 3)
        has_m = bool(code & 0x40000000) or iso in (2, 3)
        base = (code & 0x0FFFFFFF) % 1000
        dim = 2 + has_z + has_m

        def coords(n: int) -> list:
            nonlocal pos
            vals = struct.unpack_from(order + "d" * (n * dim), buf, pos)
            pos += 8 * n * dim
            out = []
            for i in range(n):
                c = [round(vals[i * dim], 7), round(vals[i * dim + 1], 7)]
                if has_z:
                    c.append(vals[i * dim + 2])
                out.append(c)
            return out

        def count() -> int:
            nonlocal pos
            (n,) = struct.unpack_from(order + "I", buf, pos)
            pos += 4
            return n

        if base == 1:
            return {"type": "Point", "coordinates": coords(1)[0]}
        if base == 2:
            return {"type": "LineString", "coordinates": coords(count())}
        if base == 3:
            return {"type": "Polygon", "coordinates": [coords(count()) for _ in range(count())]}
        if base in (4, 5, 6):
            kind = {4: "MultiPoint", 5: "MultiLineString", 6: "MultiPolygon"}[base]
            return {"type": kind, "coordinates": [geom()["coordinates"] for _ in range(count())]}
        if base == 7:
            return {"type": "GeometryCollection", "geometries": [geom() for _ in range(count())]}
        raise ValueError(f"unsupported WKB geometry type {code}")

    return geom()


def flat_coords(g: dict) -> list:
    if g["type"] == "GeometryCollection":
        return [p for sub in g["geometries"] for p in flat_coords(sub)]
    out: list = []

    def walk(c):
        if isinstance(c[0], (int, float)):
            out.append(c)
        else:
            for x in c:
                walk(x)

    walk(g["coordinates"])
    return out


def bbox_of(g: dict) -> tuple[float, float, float, float]:
    pts = flat_coords(g)
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def plain(v):
    """numpy/driver value -> JSON value. Missing stays None; lists stay lists (raw strings)."""
    if v is None:
        return None
    if isinstance(v, np.ndarray):
        return [plain(x) for x in v.tolist()]
    if isinstance(v, (np.floating, float)):
        f = float(v)
        return None if math.isnan(f) else f
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, bytes):
        return v.hex()
    return v


def _num(v) -> float | None:
    try:
        return None if v is None else float(v)
    except (TypeError, ValueError):
        return None


# Depth-bearing attribute per class, all in the cell's DUNI depth units (below the sounding datum).
DEPTH_FIELDS = {"DEPARE": ("DRVAL1", "DRVAL2"), "DRGARE": ("DRVAL1", "DRVAL2"), "SOUNDG": ("DEPTH", None), "DEPCNT": ("VALDCO", None)}
HAZARD_DEPTH = ("WRECKS", "OBSTRN", "UWTROC")  # VALSOU


def read_cell(path: Path) -> tuple[dict, list[dict]]:
    """Return (DSID/DSPM record, features) for one base cell with its updates applied."""
    os.environ["OGR_S57_OPTIONS"] = S57_OPTIONS
    meta, _, _, fields = pyogrio.raw.read(str(path), layer="DSID")
    dsid = {name: plain(col[0]) for name, col in zip(meta["fields"], fields)}
    feats: list[dict] = []
    for layer in pyogrio.list_layers(str(path))[:, 0]:
        if layer == "DSID":
            continue
        meta, _, geoms, fields = pyogrio.raw.read(str(path), layer=layer)
        names = list(meta["fields"])
        for i in range(len(geoms) if geoms is not None else 0):
            if geoms[i] is None:
                continue  # S-57 feature without geometry (e.g. collection objects): nothing to place
            attrs = {n: plain(fields[j][i]) for j, n in enumerate(names)}
            feats.append({"objl": layer, "attrs": attrs, "geometry": wkb_to_geojson(bytes(geoms[i])), "wkb": bytes(geoms[i])})
    return dsid, feats


SCHEMA = f"""
CREATE TABLE meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
CREATE TABLE cells (
  name TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, band INTEGER NOT NULL, cscale INTEGER NOT NULL,
  edtn INTEGER NOT NULL, updn INTEGER NOT NULL, uadt TEXT, isdt TEXT,
  hdat INTEGER, vdat INTEGER, sdat INTEGER, duni INTEGER, huni INTEGER, puni INTEGER,
  comf INTEGER, somf INTEGER, agen INTEGER, dsid_json TEXT NOT NULL
);
CREATE TABLE classes (acronym TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL);
CREATE TABLE enums (attr TEXT NOT NULL, code TEXT NOT NULL, meaning TEXT NOT NULL, PRIMARY KEY (attr, code));
CREATE TABLE features (
  fid TEXT PRIMARY KEY NOT NULL,          -- <cell>:<RCID>
  cell TEXT NOT NULL REFERENCES cells(name),
  rcid INTEGER NOT NULL, objl TEXT NOT NULL, objl_code INTEGER, prim INTEGER, grup INTEGER,
  rver INTEGER, agen INTEGER, fidn INTEGER, fids INTEGER, lnam TEXT,
  band INTEGER NOT NULL,
  name TEXT,                              -- OBJNAM, verbatim
  depth_min REAL, depth_max REAL,         -- raw DRVAL1/DRVAL2, VALSOU, DEPTH or VALDCO; cell DUNI units
  verdat INTEGER,                         -- feature-level VERDAT when the feature carries one
  minx REAL NOT NULL, miny REAL NOT NULL, maxx REAL NOT NULL, maxy REAL NOT NULL,
  attrs TEXT NOT NULL,                    -- every attribute the driver returned, raw
  geom TEXT NOT NULL                      -- GeoJSON geometry, WGS84 lon/lat
);
CREATE INDEX features_objl ON features (objl);
CREATE INDEX features_bbox ON features (minx, maxx, miny, maxy);
CREATE INDEX features_name ON features (name COLLATE NOCASE);
"""


def build(catalog: dict, work: Path, log=print) -> Path:
    check_toolchain()
    classes, enums = s57_tables()
    inter = work / "intermediate"
    inter.mkdir(parents=True, exist_ok=True)
    index = work / "feature-index.sqlite"
    if index.exists():
        index.unlink()
    db = sqlite3.connect(index)
    db.executescript(SCHEMA)
    db.executemany("INSERT INTO meta VALUES (?, ?)", [("index_schema_version", str(INDEX_SCHEMA_VERSION)), ("gdal", GDAL_VERSION), ("s57_options", S57_OPTIONS)])
    used: set[str] = set()
    total = 0
    for cell in catalog["cells"]:
        if not cell["accepted"]:
            continue
        name = cell["name"]
        src = work.parent / "source" / "cells" / name / f"{name}.000"
        dsid, feats = read_cell(src)
        # The driver reports the edition/update it actually reached; it must equal the verified chain.
        if int(dsid["DSID_EDTN"]) != cell["edtn"] or int(dsid["DSID_UPDN"]) != cell["updn"]:
            raise SystemExit(f"{name}: GDAL applied edition {dsid['DSID_EDTN']} update {dsid['DSID_UPDN']}, catalog says {cell['edtn']}/{cell['updn']}")
        db.execute(
            "INSERT INTO cells VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (name, cell["lname"], cell["band"], cell["cscale"], cell["edtn"], cell["updn"], cell["uadt"], cell["isdt"],
             dsid.get("DSPM_HDAT"), dsid.get("DSPM_VDAT"), dsid.get("DSPM_SDAT"), dsid.get("DSPM_DUNI"), dsid.get("DSPM_HUNI"),
             dsid.get("DSPM_PUNI"), dsid.get("DSPM_COMF"), dsid.get("DSPM_SOMF"), dsid.get("DSID_AGEN"), json.dumps(dsid)),
        )
        rows = []
        with open(inter / f"{name}.geojsonseq", "w") as out:
            for f in feats:
                a = f["attrs"]
                objl = f["objl"]
                used.add(objl)
                # SPLIT_MULTIPOINT gives every sounding of a SOUNDG object the same RCID;
                # the per-sounding suffix keeps fids unique and stays traceable to the RCID.
                fid = f"{name}:{a['RCID']}"
                if objl == "SOUNDG":
                    fid += f":{len(rows)}"
                dmin = dmax = None
                if objl in DEPTH_FIELDS:
                    lo, hi = DEPTH_FIELDS[objl]
                    dmin, dmax = _num(a.get(lo)), _num(a.get(hi)) if hi else None
                elif objl in HAZARD_DEPTH:
                    dmin = _num(a.get("VALSOU"))
                g = f["geometry"]
                b = bbox_of(g)
                prov = {
                    "fid": fid, "cell": name, "band": cell["band"], "cscale": cell["cscale"], "edtn": cell["edtn"], "updn": cell["updn"],
                    "objl": objl, "objl_code": a.get("OBJL"), "rcid": a.get("RCID"), "rver": a.get("RVER"), "lnam": a.get("LNAM"),
                }
                out.write(json.dumps({"type": "Feature", "id": fid, "geometry": g, "properties": {**prov, "attrs": a}}) + "\n")
                verdat = _num(a.get("VERDAT"))
                rows.append((fid, name, a["RCID"], objl, a.get("OBJL"), a.get("PRIM"), a.get("GRUP"), a.get("RVER"), a.get("AGEN"),
                             a.get("FIDN"), a.get("FIDS"), a.get("LNAM"), cell["band"], a.get("OBJNAM"), dmin, dmax,
                             None if verdat is None else int(verdat), *b, json.dumps(a), json.dumps(g, separators=(",", ":"))))
                f["fid"] = fid
        db.executemany("INSERT INTO features VALUES (" + ",".join("?" * 23) + ")", rows)
        total += len(rows)
        cell["_features"] = feats  # handed to tiles.py in-process
        log(f"extract {name}: edition {cell['edtn']} update {cell['updn']}, {len(rows)} features")
    db.executemany("INSERT INTO classes VALUES (?, ?)", [(k, v) for k, v in classes.items() if k in used])
    db.executemany("INSERT INTO enums VALUES (?, ?, ?)", [(attr, code, m) for attr, table in enums.items() for code, m in table.items()])
    db.commit()
    db.execute("VACUUM")
    db.close()
    log(f"extract: {total} features into {index}")
    return index


if __name__ == "__main__":
    work = Path(sys.argv[1])
    build(json.loads((work.parent / "source" / "catalog.json").read_text()), work)

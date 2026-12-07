"""NOAA ENC catalog, cell download and update-chain verification.

Source of truth: the NOAA ENC Product Catalog (https://www.charts.noaa.gov/ENCs/ENCProdCat.xml)
and the per-cell zips it points to. Each zip holds the base cell (.000) plus its update files
(.001 ...). The chain is accepted only when every update from the base's own update number up
to the catalog's current update number is present and each file's DSID record names the same
edition and its own sequence number. Anything else is REJECTED and the cell is left out of
the pack (never applied partially), with the reason recorded.

    python3 tools/chartpack/catalog.py --region obx-ne-nc --list
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import io
import json
import ssl
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import region as regions  # noqa: E402

CATALOG_URL = "https://www.charts.noaa.gov/ENCs/ENCProdCat.xml"


def _context() -> ssl.SSLContext:
    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def http_get(url: str, attempts: int = 3) -> bytes:
    last: Exception | None = None
    for i in range(attempts):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "plotdeck-chartpack/1"})
            with urllib.request.urlopen(req, timeout=120, context=_context()) as r:
                return r.read()
        except Exception as e:  # network errors are retried, then surfaced
            last = e
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"GET {url} failed: {last}")


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def usage_band(name: str) -> int:
    """S-57 navigational purpose (usage band) is the third character of a NOAA cell name."""
    return int(name[2])


def parse_catalog(xml_bytes: bytes) -> tuple[dict, list[dict]]:
    root = ET.fromstring(xml_bytes)
    header = {e.tag: (e.text or "").strip() for e in root.find("Header")}
    cells = []
    for c in root.iter("cell"):
        panels = []
        for p in c.iter("panel"):
            ring = [(float(v.findtext("long")), float(v.findtext("lat"))) for v in p.iter("vertex")]
            panels.append({"panel_no": p.findtext("panel_no"), "type": p.findtext("type"), "ring": ring})
        cells.append(
            {
                "name": c.findtext("name").strip(),
                "lname": (c.findtext("lname") or "").strip(),
                "cscale": int(c.findtext("cscale")),
                "status": c.findtext("status"),
                "zip": c.findtext("zipfile_location"),
                "zip_datetime": c.findtext("zipfile_datetime_iso8601"),
                "zip_size": int(c.findtext("zipfile_size") or 0),
                "edtn": int(c.findtext("edtn")),
                "updn": int(c.findtext("updn")),
                "uadt": c.findtext("uadt"),
                "isdt": c.findtext("isdt"),
                "panels": panels,
            }
        )
    return header, cells


def select_cells(cells: list[dict], region_id: str) -> list[dict]:
    polys = regions.polygons(region_id)
    out = [
        c
        for c in cells
        if c["status"] == "Active"
        and any(regions.rings_intersect(p["ring"], poly) for p in c["panels"] for poly in polys)
    ]
    return sorted(out, key=lambda c: (usage_band(c["name"]), c["name"]))


# --- ISO 8211 / S-57 DSID -------------------------------------------------------------


def read_dsid(data: bytes) -> dict:
    """Edition/update fields of the DSID record of an S-57 base or update file.

    ISO 8211: the first record is the data descriptive record; the DSID field is in the
    first data record. DSID starts with RCNM(b11) RCID(b14) EXPP(b11) INTU(b11) = 7 bytes,
    then DSNM, EDTN, UPDN as unit-terminated (0x1f) ASCII, then UADT/ISDT A(8).
    """

    def record(offset: int) -> tuple[dict[str, bytes], int]:
        length = int(data[offset : offset + 5])
        base = int(data[offset + 12 : offset + 17])
        len_size, pos_size, tag_size = int(data[offset + 20 : offset + 21]), int(data[offset + 21 : offset + 22]), int(data[offset + 23 : offset + 24])
        fields: dict[str, bytes] = {}
        entry = offset + 24
        step = tag_size + len_size + pos_size
        while data[entry] != 0x1E:
            tag = data[entry : entry + tag_size].decode("ascii")
            flen = int(data[entry + tag_size : entry + tag_size + len_size])
            fpos = int(data[entry + tag_size + len_size : entry + step])
            fields[tag] = data[offset + base + fpos : offset + base + fpos + flen]
            entry += step
        return fields, offset + length

    _, nxt = record(0)
    fields, _ = record(nxt)
    raw = fields.get("DSID")
    if raw is None:
        raise ValueError("no DSID field in first data record")
    parts = raw[7:].split(b"\x1f")
    dsnm, edtn, updn = (p.decode("ascii", "replace") for p in parts[:3])
    rest = parts[3]
    return {"dsnm": dsnm, "edtn": int(edtn), "updn": int(updn), "uadt": rest[:8].decode("ascii", "replace").strip(), "isdt": rest[8:16].decode("ascii", "replace").strip()}


def check_chain(cell: str, catalog_edtn: int, catalog_updn: int, files: dict[int, dict]) -> tuple[bool, str]:
    """Validate a cell's update chain. `files` maps file extension number (0 = base) to its DSID.

    Accept only: base present with the catalog edition; updates base_updn+1 .. catalog_updn
    all present, contiguous, same edition, each DSID UPDN equal to its extension; no update
    beyond the catalog's current number.
    """
    base = files.get(0)
    if base is None:
        return False, f"{cell}: base cell .000 missing"
    if base["edtn"] != catalog_edtn:
        return False, f"{cell}: base edition {base['edtn']} != catalog edition {catalog_edtn}"
    start = base["updn"]
    if start > catalog_updn:
        return False, f"{cell}: base update {start} is newer than catalog update {catalog_updn}"
    extra = sorted(n for n in files if n > catalog_updn)
    if extra:
        return False, f"{cell}: update file(s) {extra} beyond catalog update {catalog_updn}"
    for n in range(start + 1, catalog_updn + 1):
        f = files.get(n)
        if f is None:
            return False, f"{cell}: update .{n:03d} missing (chain {start}->{catalog_updn} broken); not applied"
        if f["edtn"] != catalog_edtn:
            return False, f"{cell}: update .{n:03d} is for edition {f['edtn']}, cell edition is {catalog_edtn}"
        if f["updn"] != n:
            return False, f"{cell}: update file .{n:03d} carries UPDN {f['updn']} (out of sequence)"
    stale = sorted(n for n in files if 0 < n <= start)
    note = f" (updates {stale} already merged into the re-issued base, ignored)" if stale else ""
    return True, f"{cell}: edition {catalog_edtn}, updates {start}->{catalog_updn} complete{note}"


def fetch_cell(cell: dict, dest: Path) -> dict:
    """Download one cell zip, archive it with its hash, unpack and verify the update chain."""
    retrieved = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    blob = http_get(cell["zip"])
    zip_path = dest / "zips" / f"{cell['name']}.zip"
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    zip_path.write_bytes(blob)
    cell_dir = dest / "cells" / cell["name"]
    cell_dir.mkdir(parents=True, exist_ok=True)
    files: dict[int, dict] = {}
    listing = []
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        for info in z.infolist():
            name = Path(info.filename).name
            if not name.startswith(cell["name"] + "."):
                continue
            ext = name.rsplit(".", 1)[1]
            if not ext.isdigit():
                continue
            data = z.read(info)
            (cell_dir / name).write_bytes(data)
            dsid = read_dsid(data)
            files[int(ext)] = dsid
            listing.append({"file": name, "sha256": sha256(data), "size": len(data), "dsid": dsid})
    ok, reason = check_chain(cell["name"], cell["edtn"], cell["updn"], files)
    return {
        "name": cell["name"],
        "lname": cell["lname"],
        "band": usage_band(cell["name"]),
        "cscale": cell["cscale"],
        "edtn": cell["edtn"],
        "updn": cell["updn"],
        "uadt": cell["uadt"],
        "isdt": cell["isdt"],
        "zip": cell["zip"],
        "zipDatetime": cell["zip_datetime"],
        "zipSha256": sha256(blob),
        "zipSize": len(blob),
        "retrievedAt": retrieved,
        "files": sorted(listing, key=lambda f: f["file"]),
        "accepted": ok,
        "reason": reason,
        "panels": cell["panels"],
    }


def fetch_region(region_id: str, dest: Path, log=print) -> dict:
    dest.mkdir(parents=True, exist_ok=True)
    retrieved = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    xml_bytes = http_get(CATALOG_URL)
    (dest / "ENCProdCat.xml").write_bytes(xml_bytes)
    header, cells = parse_catalog(xml_bytes)
    chosen = select_cells(cells, region_id)
    log(f"catalog {CATALOG_URL} dt_valid={header.get('dt_valid')} sha256={sha256(xml_bytes)[:16]}… cells in region: {len(chosen)}")
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(lambda c: fetch_cell(c, dest), chosen))
    for r in results:
        log(("ACCEPT " if r["accepted"] else "REJECT ") + r["reason"])
    record = {
        "catalogUrl": CATALOG_URL,
        "catalogHeader": header,
        "catalogSha256": sha256(xml_bytes),
        "catalogRetrievedAt": retrieved,
        "region": region_id,
        "cells": results,
    }
    (dest / "catalog.json").write_text(json.dumps(record, indent=1))
    return record


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--region", required=True)
    ap.add_argument("--list", action="store_true", help="print intersecting cells from the live catalog")
    ap.add_argument("--fetch", type=Path, help="download + verify cells into this directory")
    a = ap.parse_args(argv)
    if a.list:
        header, cells = parse_catalog(http_get(CATALOG_URL))
        chosen = select_cells(cells, a.region)
        print(f"# NOAA ENC Product Catalog dt_valid={header.get('dt_valid')} — {len(chosen)} active cells intersect {a.region}")
        print(f"{'cell':9} band {'scale':>8} edtn updn {'uadt':10} {'isdt':10} title")
        for c in chosen:
            print(f"{c['name']:9} {usage_band(c['name']):>4} {c['cscale']:>8} {c['edtn']:>4} {c['updn']:>4} {c['uadt']:10} {c['isdt']:10} {c['lname']}")
    if a.fetch:
        rec = fetch_region(a.region, a.fetch)
        rejected = [c for c in rec["cells"] if not c["accepted"]]
        print(f"{len(rec['cells']) - len(rejected)} accepted, {len(rejected)} rejected")
    return 0


if __name__ == "__main__":
    sys.exit(main())

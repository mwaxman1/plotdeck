"""Vector tiles, portrayal style, glyphs and sprites for the chart pack.

Tiles: GDAL's MVT driver (pinned via pyogrio) writes one tile directory per ENC usage band,
each with a single layer `enc`. Every tile feature carries its provenance (fid = <cell>:<RCID>,
cell, band) so a rendered object always leads back to its source record in the feature index.

Portrayal rules (scale bands, thinning, symbols) are documented in style/README.md; the code
below is the single implementation of those rules.
"""

from __future__ import annotations

import json
import math
import shutil
import struct
import zlib
from pathlib import Path

import numpy as np
import pyogrio
import pyogrio.raw

STYLE_VERSION = 1
TILE_SCHEMA_VERSION = 1

# Usage band -> tile zoom range. A band's data is drawn from `min` upward (overzoomed past
# `max`); finer bands are drawn above coarser ones, so where a finer cell exists its opaque
# depth/land fills hide the coarser portrayal beneath it.
BAND_ZOOMS = {1: (0, 6), 2: (5, 8), 3: (7, 10), 4: (9, 12), 5: (11, 14), 6: (13, 16)}
BAND_NAMES = {1: "overview", 2: "general", 3: "coastal", 4: "approach", 5: "harbour", 6: "berthing"}

DEPTH_AREAS = ["DEPARE", "DRGARE"]
DANGERS = ["WRECKS", "OBSTRN", "UWTROC"]
BUOYS = ["BOYLAT", "BOYCAR", "BOYISD", "BOYSAW", "BOYSPP"]
BEACONS = ["BCNLAT", "BCNCAR", "BCNISD", "BCNSAW", "BCNSPP", "DAYMAR"]
REGULATORY = ["RESARE", "CTNARE", "MIPARE", "ACHARE", "DMPGRD", "PRCARE", "CBLARE", "PIPARE"]
CABLES = ["CBLSUB", "CBLOHD", "PIPSOL"]
SHORE = ["COALNE", "SLCONS"]
NAMED = ["SEAARE", "LNDRGN"]
PORTRAYED = set(DEPTH_AREAS + DANGERS + BUOYS + BEACONS + REGULATORY + CABLES + SHORE + NAMED + ["SOUNDG", "DEPCNT", "LNDARE", "UNSARE", "LIGHTS"])
# Classes that may never be thinned: verify.py proves each one reaches its band's max-zoom tiles.
SAFETY = set(DANGERS + BUOYS + BEACONS + ["LIGHTS"])

# OGC standardized rendering pixel (0.28 mm) at MapLibre's 512 px tiles.
EARTH_CIRCUMFERENCE_M = 40075016.686
PIXEL_M = 0.00028


def scamin_zoom(scamin: float, lat: float) -> int:
    """Smallest zoom whose display scale is at least as large as the S-57 SCAMIN denominator."""
    return math.ceil(math.log2(EARTH_CIRCUMFERENCE_M * math.cos(math.radians(lat)) / (512 * PIXEL_M * scamin)))


def _first_code(v) -> int | None:
    if isinstance(v, list):
        v = v[0] if v else None
    try:
        return None if v is None else int(v)
    except (TypeError, ValueError):
        return None


def _fmt(v: float) -> str:
    return f"{v:g}"


def tile_props(objl: str, a: dict, band: int, fid: str, cell: str, lat: float, unit: str) -> dict:
    """Portrayal subset carried into tiles. Values are copied, never estimated."""
    p = {"fid": fid, "cell": cell, "band": band, "objl": objl, "nm": a.get("OBJNAM") or "", "lbl": "", "col": -1, "shp": -1, "minz": BAND_ZOOMS[band][0]}
    for key, attr in (("d1", "DRVAL1"), ("d2", "DRVAL2"), ("vs", "VALSOU")):
        v = a.get(attr)
        p[key] = float(v) if v is not None else -9999.0  # -9999 = attribute absent (styled as unknown)
    p["col"] = _first_code(a.get("COLOUR")) or -1
    p["shp"] = _first_code(a.get("BOYSHP") or a.get("BCNSHP")) or -1
    if objl == "SOUNDG" and a.get("DEPTH") is not None:
        p["lbl"] = _fmt(a["DEPTH"])
        p["d1"] = float(a["DEPTH"])
        scamin = a.get("SCAMIN")
        if scamin:
            p["minz"] = max(BAND_ZOOMS[band][0], scamin_zoom(float(scamin), lat))
    elif objl == "DEPCNT" and a.get("VALDCO") is not None:
        p["lbl"] = f"{_fmt(a['VALDCO'])} {unit}"
    elif objl in DANGERS and a.get("VALSOU") is not None:
        p["lbl"] = _fmt(a["VALSOU"])
    return p


def write_band_tiles(band: int, feats: list[tuple[bytes, dict]], out_dir: Path) -> int:
    lo, hi = BAND_ZOOMS[band]
    fields = ["fid", "cell", "band", "objl", "nm", "lbl", "col", "shp", "minz", "d1", "d2", "vs"]
    data = [np.array([f[1][k] for f in feats], dtype=object if k in ("fid", "cell", "objl", "nm", "lbl") else (np.float64 if k in ("d1", "d2", "vs") else np.int32)) for k in fields]
    geoms = np.array([f[0] for f in feats], dtype=object)
    target = out_dir / f"b{band}"
    if target.exists():
        shutil.rmtree(target)
    pyogrio.raw.write(
        str(target), geoms, data, fields, driver="MVT", layer="enc", geometry_type="Unknown", crs="EPSG:4326",
        dataset_options={
            "FORMAT": "DIRECTORY", "TILE_EXTENSION": "pbf", "COMPRESS": "NO", "MINZOOM": str(lo), "MAXZOOM": str(hi),
            # No size/feature caps and no simplification: GDAL would otherwise drop or thin
            # features in dense tiles, silently removing safety objects.
            "MAX_SIZE": str(1 << 30), "MAX_FEATURES": str(1 << 30), "SIMPLIFICATION": "0", "NAME": f"enc-b{band}",
        },
    )
    return len(feats)


# --- glyphs --------------------------------------------------------------------------

FONTS = {
    "Inter-Regular": "node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf",
    "Inter-SemiBold": "node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf",
}


def _varint(n: int) -> bytes:
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n:
            return bytes(out)


def _field(num: int, wire: int, payload) -> bytes:
    key = _varint((num << 3) | wire)
    if wire == 0:
        return key + _varint(payload)
    return key + _varint(len(payload)) + payload


def _zigzag(n: int) -> int:
    return (n << 1) ^ (n >> 31)


def signed_distance(mask: np.ndarray, px: np.ndarray, py: np.ndarray, scale: float) -> np.ndarray:
    """Signed distance (positive outside) from sample points to the edge of a high-res mask.

    px/py are sample coordinates in mask pixel units; the result is divided by `scale`.
    """
    h, w = mask.shape
    pad = np.pad(mask, 1)
    edge = pad[1:-1, 1:-1] & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
    ey, ex = np.nonzero(edge)
    inside = np.zeros(px.shape, dtype=bool)
    ix, iy = np.floor(px).astype(int), np.floor(py).astype(int)
    ok = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h)
    inside[ok] = mask[iy[ok], ix[ok]]
    if len(ex) == 0:
        return np.full(px.shape, 1e9)
    d = np.sqrt(((px.reshape(-1, 1) - (ex + 0.5)) ** 2 + (py.reshape(-1, 1) - (ey + 0.5)) ** 2).min(axis=1)).reshape(px.shape) / scale
    return np.where(inside, -d, d)


def sdf_bytes(d: np.ndarray) -> np.ndarray:
    # sdf-glyph-foundry encoding: radius 8 px (256/8 per px), cutoff 0.25, inverted.
    return (255 - np.clip(d * 32 + 0.25 * 256, 0, 255)).astype(np.uint8)


def glyph_pbf(font_path: Path, name: str, start: int, end: int) -> bytes:
    import freetype

    ss = 4  # supersampling for the distance field
    face = freetype.Face(str(font_path))
    face.set_char_size(24 * 64)
    ascender = face.size.ascender // 64
    hi = freetype.Face(str(font_path))
    hi.set_char_size(24 * ss * 64)
    glyphs = b""
    for cp in range(start, end + 1):
        if face.get_char_index(cp) == 0:
            continue
        face.load_char(cp, freetype.FT_LOAD_DEFAULT)
        advance = face.glyph.metrics.horiAdvance // 64
        hi.load_char(cp, freetype.FT_LOAD_RENDER)
        bm = hi.glyph.bitmap
        body = _field(1, 0, cp)
        if bm.width == 0 or bm.rows == 0:
            body += _field(3, 0, 0) + _field(4, 0, 0) + _field(5, 0, 0) + _field(6, 0, _zigzag(-ascender)) + _field(7, 0, advance)
            glyphs += _field(3, 2, body)
            continue
        mask = np.array(bm.buffer, dtype=np.uint8).reshape(bm.rows, bm.pitch)[:, : bm.width] >= 128
        bl, bt = hi.glyph.bitmap_left, hi.glyph.bitmap_top
        # Rounded outline box, as sdf-glyph-foundry does.
        left = round(bl / ss)
        top = round(bt / ss)
        width = round((bl + bm.width) / ss) - left
        height = top - round((bt - bm.rows) / ss)
        buf = 3
        ys, xs = np.mgrid[0 : height + 2 * buf, 0 : width + 2 * buf]
        gx = left - buf + xs + 0.5
        gy = top + buf - ys - 0.5
        d = signed_distance(mask, gx * ss - bl, bt - gy * ss, ss)
        body += _field(2, 2, sdf_bytes(d).tobytes())
        body += _field(3, 0, width) + _field(4, 0, height) + _field(5, 0, _zigzag(left)) + _field(6, 0, _zigzag(top - ascender)) + _field(7, 0, advance)
        glyphs += _field(3, 2, body)
    stack = _field(1, 2, name.encode()) + _field(2, 2, f"{start}-{end}".encode()) + glyphs
    return _field(1, 2, stack)


def write_glyphs(repo: Path, out: Path) -> list[str]:
    names = []
    for name, rel in FONTS.items():
        d = out / name
        d.mkdir(parents=True, exist_ok=True)
        (d / "0-255.pbf").write_bytes(glyph_pbf(repo / rel, name, 0, 255))
        names.append(name)
    return names


# --- sprites -------------------------------------------------------------------------


def _shape(name: str, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """Icon shapes on a unit square (x right, y down, 0..1). Simplified, not S-52 symbols."""
    cx, cy = x - 0.5, y - 0.5
    if name == "tri":  # conical/nun buoy
        return (y <= 0.85) & (y >= 0.15) & (np.abs(cx) <= (y - 0.15) * 0.5)
    if name == "square":  # can buoy
        return (np.abs(cx) <= 0.3) & (np.abs(cy) <= 0.3)
    if name == "circle":  # spherical / other buoy
        return cx**2 + cy**2 <= 0.33**2
    if name == "pillar":  # pillar / spar buoy
        return (np.abs(cx) <= 0.14) & (np.abs(cy) <= 0.38)
    if name == "diamond":  # beacon / daymark
        return np.abs(cx) + np.abs(cy) <= 0.36
    if name == "flare":  # light: teardrop leaning right, like a chart light flare
        u, v = (cx + cy) / math.sqrt(2), (cy - cx) / math.sqrt(2)
        return (np.abs(u) <= 0.12 * (1 - (v + 0.4) / 0.8)) & (v >= -0.4) & (v <= 0.4) | (u**2 + (v + 0.4) ** 2 <= 0.12**2)
    if name == "wreck":  # hull line with three masts
        hull = (np.abs(cy) <= 0.05) & (np.abs(cx) <= 0.4)
        masts = (np.abs(cy) <= 0.22) & ((np.abs(cx) <= 0.04) | (np.abs(cx - 0.2) <= 0.04) | (np.abs(cx + 0.2) <= 0.04))
        return hull | masts
    if name == "ring":  # obstruction
        r = np.sqrt(cx**2 + cy**2)
        return (r <= 0.36) & (r >= 0.24)
    if name == "cross":  # rock
        return ((np.abs(cx) <= 0.06) & (np.abs(cy) <= 0.36)) | ((np.abs(cy) <= 0.06) & (np.abs(cx) <= 0.36))
    raise ValueError(name)


ICONS = ["tri", "square", "circle", "pillar", "diamond", "flare", "wreck", "ring", "cross"]


def _png(rgba: np.ndarray) -> bytes:
    h, w, _ = rgba.shape
    raw = b"".join(b"\x00" + rgba[r].tobytes() for r in range(h))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def write_sprites(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for ratio, suffix in ((1, ""), (2, "@2x")):
        size = 24 * ratio
        ss = 8
        atlas = np.zeros((size, size * len(ICONS), 4), dtype=np.uint8)
        index = {}
        hy, hx = np.mgrid[0 : size * ss, 0 : size * ss]
        for i, name in enumerate(ICONS):
            mask = _shape(name, (hx + 0.5) / (size * ss), (hy + 0.5) / (size * ss))
            ys, xs = np.mgrid[0:size, 0:size]
            d = signed_distance(mask, (xs + 0.5) * ss, (ys + 0.5) * ss, ss * ratio)
            atlas[:, i * size : (i + 1) * size, 3] = sdf_bytes(d)
            index[name] = {"x": i * size, "y": 0, "width": size, "height": size, "pixelRatio": ratio, "sdf": True}
        (out / f"sprite{suffix}.png").write_bytes(_png(atlas))
        (out / f"sprite{suffix}.json").write_text(json.dumps(index, indent=1))


# --- style ---------------------------------------------------------------------------

COLOURS = {"red": "#C62828", "green": "#2E7D32", "yellow": "#E0A800", "black": "#212121", "white": "#FAFAFA", "unknown": "#7B1FA2"}


def _colour_expr() -> list:
    # S-57 COLOUR codes (first listed colour): 1 white, 2 black, 3 red, 4 green, 6 yellow.
    return ["match", ["get", "col"], 1, COLOURS["white"], 2, COLOURS["black"], 3, COLOURS["red"], 4, COLOURS["green"], 6, COLOURS["yellow"], COLOURS["unknown"]]


def style(bands: list[int], sounding_zooms: dict[int, list[int]], unit: str) -> dict:
    layers: list[dict] = [{"id": "sheet", "type": "background", "paint": {"background-color": "#F4F1EA"}}]
    for b in sorted(bands):
        src, mz = f"enc-b{b}", BAND_ZOOMS[b][0]

        def L(kind: str, name: str, flt: list, paint: dict, layout: dict | None = None, minzoom: int = mz) -> None:
            layer = {"id": f"b{b}-{name}", "type": kind, "source": src, "source-layer": "enc", "minzoom": minzoom, "filter": flt, "paint": paint}
            if layout:
                layer["layout"] = layout
            layers.append(layer)

        is_ = lambda classes: ["in", ["get", "objl"], ["literal", classes]]  # noqa: E731
        # Multi* included: newer MapLibre builds report multi-part geometry types separately.
        gt = lambda *kinds: ["in", ["geometry-type"], ["literal", list(kinds)]]  # noqa: E731
        poly = gt("Polygon", "MultiPolygon")
        line = gt("LineString", "MultiLineString", "Polygon", "MultiPolygon")
        point = gt("Point", "MultiPoint")
        # Depth shading, pack depth units (metres, asserted in pack.py). -9999 = DRVAL1 absent.
        L("fill", "depth", ["all", is_(DEPTH_AREAS), poly], {"fill-color": ["case", ["==", ["get", "d1"], -9999], "#D6D6D6",
          ["<", ["get", "d1"], 0], "#B9CFA4", ["<", ["get", "d1"], 2], "#8FC1E3", ["<", ["get", "d1"], 5], "#B5D7EE", ["<", ["get", "d1"], 10], "#D5E8F5", "#F2F8FC"]})
        L("fill", "unsurveyed", ["all", is_(["UNSARE"]), poly], {"fill-color": "#D6D6D6"})
        L("fill", "land", ["all", is_(["LNDARE"]), poly], {"fill-color": "#E6D9AE"})
        L("line", "depcnt", ["all", is_(["DEPCNT"]), line], {"line-color": "#6B8CA6", "line-width": 0.7})
        L("line", "shore", ["all", is_(SHORE), line], {"line-color": "#3E3E3E", "line-width": 1.2})
        # No line-dasharray anywhere: on MapLibre RN 11 Android any dash pattern hid the layer.
        L("line", "regulatory", ["all", is_(REGULATORY), line], {"line-color": "#AD3AAD", "line-width": 1.2, "line-opacity": 0.8})
        L("line", "cables", ["all", is_(CABLES), line], {"line-color": "#AD3AAD", "line-width": 1.0})
        L("line", "danger-area", ["all", is_(DANGERS), poly], {"line-color": "#212121", "line-width": 1.2})
        for z in sounding_zooms.get(b, []):
            L("symbol", f"soundg-z{z}", ["all", is_(["SOUNDG"]), ["==", ["get", "minz"], z]], {"text-color": "#2F5475"},
              {"text-field": ["get", "lbl"], "text-font": ["Inter-Regular"], "text-size": 11, "text-allow-overlap": True, "text-ignore-placement": True}, minzoom=z)
        L("symbol", "depcnt-label", ["all", is_(["DEPCNT"]), line], {"text-color": "#4F6F88", "text-halo-color": "#FFFFFF", "text-halo-width": 1},
          {"text-field": ["get", "lbl"], "text-font": ["Inter-Regular"], "text-size": 10, "symbol-placement": "line"})
        icon_layout = {"icon-allow-overlap": True, "icon-ignore-placement": True, "icon-size": 0.9}
        danger_icon = ["match", ["get", "objl"], "WRECKS", "wreck", "UWTROC", "cross", "ring"]
        L("symbol", "dangers", ["all", is_(DANGERS), point], {"icon-color": "#212121", "icon-halo-color": "#FFFFFF", "icon-halo-width": 1.5,
          "text-color": "#212121", "text-halo-color": "#FFFFFF", "text-halo-width": 1},
          {**icon_layout, "icon-image": danger_icon, "text-field": ["get", "lbl"], "text-font": ["Inter-SemiBold"], "text-size": 10, "text-offset": [0, 1.1], "text-optional": True})
        L("symbol", "lights", ["all", is_(["LIGHTS"]), point], {"icon-color": ["match", ["get", "col"], 3, COLOURS["red"], 4, COLOURS["green"], "#D98E04"], "icon-halo-color": "#FFFFFF", "icon-halo-width": 1},
          {**icon_layout, "icon-image": "flare", "icon-anchor": "bottom-left"})
        buoy_icon = ["match", ["get", "shp"], 1, "tri", 2, "square", 3, "circle", 4, "pillar", 5, "pillar", "circle"]
        L("symbol", "buoys", ["all", is_(BUOYS), point], {"icon-color": _colour_expr(), "icon-halo-color": "#424242", "icon-halo-width": 1,
          "text-color": "#212121", "text-halo-color": "#FFFFFF", "text-halo-width": 1},
          {**icon_layout, "icon-image": buoy_icon, "text-field": ["get", "nm"], "text-font": ["Inter-Regular"], "text-size": 10, "text-offset": [0, 1.2], "text-optional": True})
        L("symbol", "beacons", ["all", is_(BEACONS), point], {"icon-color": _colour_expr(), "icon-halo-color": "#424242", "icon-halo-width": 1},
          {**icon_layout, "icon-image": "diamond"})
        L("symbol", "names", ["all", is_(NAMED)], {"text-color": "#5A5A5A", "text-halo-color": "#FFFFFF", "text-halo-width": 1},
          {"text-field": ["get", "nm"], "text-font": ["Inter-SemiBold"], "text-size": 12})
    return {
        "version": 8,
        "name": "PlotDeck planning pack",
        "metadata": {"plotdeck:style-version": STYLE_VERSION, "plotdeck:depth-unit": unit},
        "glyphs": "pack://fonts/{fontstack}/{range}.pbf",
        "sprite": "pack://sprites/sprite",
        "sources": {f"enc-b{b}": {"type": "vector", "tiles": [f"pack://tiles/b{b}/{{z}}/{{x}}/{{y}}.pbf"], "minzoom": BAND_ZOOMS[b][0], "maxzoom": BAND_ZOOMS[b][1]} for b in sorted(bands)},
        "layers": layers,
    }


def build(catalog: dict, pack: Path, repo: Path, unit: str, log=print) -> dict:
    by_band: dict[int, list[tuple[bytes, dict]]] = {}
    for cell in catalog["cells"]:
        if not cell["accepted"]:
            continue
        for f in cell["_features"]:
            if f["objl"] not in PORTRAYED:
                continue
            g = f["geometry"]
            c = g["coordinates"] if g["type"] == "Point" else None
            lat = c[1] if c else 35.5
            by_band.setdefault(cell["band"], []).append((f["wkb"], tile_props(f["objl"], f["attrs"], cell["band"], f["fid"], cell["name"], lat, unit)))
    tiles = pack / "tiles"
    tiles.mkdir(parents=True, exist_ok=True)
    counts = {}
    sounding_zooms: dict[int, list[int]] = {}
    for band, feats in sorted(by_band.items()):
        counts[band] = write_band_tiles(band, feats, tiles)
        sounding_zooms[band] = sorted({p["minz"] for _, p in feats if p["objl"] == "SOUNDG"})
        log(f"tiles band {band} ({BAND_NAMES[band]}): {counts[band]} features, z{BAND_ZOOMS[band][0]}-{BAND_ZOOMS[band][1]}, sounding zooms {sounding_zooms[band]}")
    fonts = write_glyphs(repo, pack / "fonts")
    write_sprites(pack / "sprites")
    (pack / "style.json").write_text(json.dumps(style(list(by_band), sounding_zooms, unit), indent=1))
    log(f"style v{STYLE_VERSION}: fonts {fonts}, sprites {ICONS}")
    return {"bands": sorted(by_band), "featureCounts": counts, "fonts": fonts}

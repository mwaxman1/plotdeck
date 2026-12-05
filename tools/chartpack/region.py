"""Named pilot region and route corridor for the first chart pack (WGS84 lon/lat).

Region approved by Mike on 2026-09-25: Outer Banks / NE North Carolina — Oregon Inlet to
Cape Hatteras (inshore + nearshore) plus the Albemarle/Pamlico sounds west of the barrier
islands.

Every vertex is a corner of a NOAA ENC band-4 cell coverage panel as published in the NOAA
ENC Product Catalog (https://www.charts.noaa.gov/ENCs/ENCProdCat.xml, header
date_created 2026-09-25). NOAA's re-schemed band-4 cells sit on a regular 0.3 degree grid,
so the polygons below are unions of named grid cells rather than hand-drawn shapes. The
cell each vertex comes from is named next to it; `catalog.py --list` re-reads the live
catalog and would show if any of these panels moved.
"""

from __future__ import annotations

# (lon, lat) — GeoJSON order.
REGIONS: dict[str, dict] = {
    "obx-ne-nc": {
        "name": "Outer Banks / NE North Carolina",
        # Union of band-4 cells rows E..I (34.8-36.3 N) x columns H..L (76.8-75.3 W):
        # US4NC1EH..EL, FH..FL, GH..GL, HH..HL, IH..IL. Covers Pamlico Sound from the Neuse
        # mouth and Ocracoke Inlet north through Croatan/Roanoke sounds to Albemarle Sound,
        # and the ocean side out to 75.3 W (about 20 km off Cape Hatteras).
        "polygon": [
            (-76.8, 34.8),  # SW: US4NC1EH panel 1 SW corner (34.8 N, 76.8 W)
            (-75.3, 34.8),  # SE: US4NC1EL panel 1 SE corner (34.8 N, 75.3 W)
            (-75.3, 36.3),  # NE: US4NC1IL panel 1 NE corner (36.3 N, 75.3 W)
            (-76.8, 36.3),  # NW: US4NC1IH panel 1 NW corner (36.3 N, 76.8 W)
            (-76.8, 34.8),
        ],
        # Oregon Inlet (US4NC1HL "Pamlico Sound and Oregon Inlet") south to Cape Hatteras
        # (US4NC1FL "Cape Hatteras and Pamlico Sound"), inshore + nearshore: cells FK, FL,
        # GK, GL, HK, HL.
        "corridor": [
            (-75.9, 35.1),  # SW: US4NC1FK panel 1 SW corner (35.1 N, 75.9 W)
            (-75.3, 35.1),  # SE: US4NC1FL panel 1 SE corner (35.1 N, 75.3 W)
            (-75.3, 36.0),  # NE: US4NC1HL panel 1 NE corner (36.0 N, 75.3 W)
            (-75.9, 36.0),  # NW: US4NC1HK panel 1 NW corner (36.0 N, 75.9 W)
            (-75.9, 35.1),
        ],
    }
}


def region(region_id: str) -> dict:
    if region_id not in REGIONS:
        raise SystemExit(f"unknown region {region_id!r}; known: {', '.join(REGIONS)}")
    return REGIONS[region_id]


def polygons(region_id: str) -> list[list[tuple[float, float]]]:
    """Polygons used both to select ENC cells and to clip the pack coverage."""
    r = region(region_id)
    return [r["polygon"]]


def bbox(ring: list[tuple[float, float]]) -> tuple[float, float, float, float]:
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return min(xs), min(ys), max(xs), max(ys)


def _segments_cross(a, b, c, d) -> bool:
    def orient(p, q, r):
        v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
        return (v > 0) - (v < 0)

    o1, o2, o3, o4 = orient(a, b, c), orient(a, b, d), orient(c, d, a), orient(c, d, b)
    return o1 != o2 and o3 != o4


def point_in_ring(p: tuple[float, float], ring: list[tuple[float, float]]) -> bool:
    inside = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > p[1]) != (y2 > p[1]) and p[0] < (x2 - x1) * (p[1] - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def rings_intersect(a: list[tuple[float, float]], b: list[tuple[float, float]]) -> bool:
    """True when two simple rings overlap with positive area (shared edges alone do not count).

    Cells on the same 0.3 degree grid touch the region along its edge; those neighbours are
    outside the region and must not be selected, so a pure edge/corner contact is rejected
    by testing interior points of the overlap rectangle rather than edge contact.
    """
    ax0, ay0, ax1, ay1 = bbox(a)
    bx0, by0, bx1, by1 = bbox(b)
    if min(ax1, bx1) - max(ax0, bx0) <= 1e-9 or min(ay1, by1) - max(ay0, by0) <= 1e-9:
        return False
    # ponytail: vertex/edge sampling suffices for the convex catalog panels and region
    # rectangles used here; switch to a real polygon clipper for concave regions.
    if any(point_in_ring(p, b) for p in a[:-1]) or any(point_in_ring(p, a) for p in b[:-1]):
        return True
    for p, q in zip(a, a[1:]):
        for r, s in zip(b, b[1:]):
            if _segments_cross(p, q, r, s):
                return True
    # Overlap-rectangle centre: catches equal/aligned rectangles whose vertices sit on edges.
    cx = (max(ax0, bx0) + min(ax1, bx1)) / 2
    cy = (max(ay0, by0) + min(ay1, by1)) / 2
    return point_in_ring((cx, cy), a) and point_in_ring((cx, cy), b)

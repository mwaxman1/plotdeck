"""Regenerates the synthetic media fixtures (no downloads): python3 make_fixtures.py

plain.jpg     32x24 baseline JPEG with no metadata segments.
gps-exif.jpg  the same image data plus EXIF (DateTimeOriginal, GPS lat/lon, IFD1
              thumbnail carrying its own comment), an XMP packet with a GPS field, a COM comment and a
              Samsung-style trailer after EOI. The coordinates are invented test
              values, not a real place anyone fished.
"""
import io
import struct
from pathlib import Path

from PIL import Image

HERE = Path(__file__).parent


def jpeg(w, h):
    img = Image.new('RGB', (w, h))
    img.putdata([((x * 8) % 256, (y * 10) % 256, 128) for y in range(h) for x in range(w)])
    out = io.BytesIO()
    img.save(out, 'JPEG', quality=90)
    return out.getvalue()


def ifd(entries, base, next_ifd=0):
    """entries: (tag, type, count, payload bytes). Returns IFD bytes placed at `base`."""
    head = struct.pack('<H', len(entries))
    data_at = base + 2 + 12 * len(entries) + 4
    data = b''
    for tag, typ, count, payload in sorted(entries):
        if len(payload) <= 4:
            head += struct.pack('<HHI', tag, typ, count) + payload.ljust(4, b'\0')
        else:
            head += struct.pack('<HHII', tag, typ, count, data_at + len(data))
            data += payload + (b'\0' if len(payload) % 2 else b'')
    return head + struct.pack('<I', next_ifd) + data


def rational(*pairs):
    return b''.join(struct.pack('<II', n, d) for n, d in pairs)


def exif_app1(thumb):
    # Lay out IFD0 at 8, then Exif, GPS, IFD1 and the thumbnail; sizes are fixed so
    # offsets are computed in two passes.
    def build(exif_at, gps_at, ifd1_at, thumb_at):
        ifd0 = ifd([
            (0x010F, 2, 13, b'PlotDeckTest\0'),
            (0x8769, 4, 1, struct.pack('<I', exif_at)),
            (0x8825, 4, 1, struct.pack('<I', gps_at)),
        ], 8, ifd1_at)
        exif = ifd([
            (0x9003, 2, 20, b'2026:09:27 06:41:05\0'),
            (0x9011, 2, 7, b'-04:00\0'),
        ], exif_at)
        gps = ifd([
            (0x0000, 1, 4, bytes([2, 3, 0, 0])),
            (0x0001, 2, 2, b'N\0'),
            (0x0002, 5, 3, rational((41, 1), (7, 1), (3000, 100))),
            (0x0003, 2, 2, b'W\0'),
            (0x0004, 5, 3, rational((71, 1), (30, 1), (1500, 100))),
        ], gps_at)
        ifd1 = ifd([
            (0x0103, 3, 1, struct.pack('<H', 6)),
            (0x0201, 4, 1, struct.pack('<I', thumb_at)),
            (0x0202, 4, 1, struct.pack('<I', len(thumb))),
        ], ifd1_at)
        return ifd0, exif, gps, ifd1

    a, b, c, d = build(0, 0, 0, 0)
    exif_at = 8 + len(a)
    gps_at = exif_at + len(b)
    ifd1_at = gps_at + len(c)
    thumb_at = ifd1_at + len(d)
    a, b, c, d = build(exif_at, gps_at, ifd1_at, thumb_at)
    tiff = b'II*\0' + struct.pack('<I', 8) + a + b + c + d + thumb
    return segment(0xE1, b'Exif\0\0' + tiff)


def segment(marker, payload):
    return bytes([0xFF, marker]) + struct.pack('>H', len(payload) + 2) + payload


plain = jpeg(32, 24)
thumb = jpeg(8, 6)
thumb = thumb[:2] + segment(0xFE, b'thumbnail comment') + thumb[2:]
xmp = segment(0xE1, b'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><exif:GPSLatitude>41,7.5N</exif:GPSLatitude></x:xmpmeta>')
com = segment(0xFE, b'caught at the secret ledge')
tagged = plain[:2] + exif_app1(thumb) + xmp + com + plain[2:] + b'SEFHtrailer-with-private-data'
(HERE / 'plain.jpg').write_bytes(plain)
(HERE / 'gps-exif.jpg').write_bytes(tagged)

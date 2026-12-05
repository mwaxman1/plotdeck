#!/usr/bin/env python3
"""Offline i-Pilot button-frame encoder. Pure computation: nothing is ever sent.

    db ff 19 01 | 50 01 08 00 <seq> 15 <C> 00 00 00 00 00 | <fcs>

`db ff 19 01` is the RFCOMM UIH header (address, control, length 12 << 1 | EA, credit octet);
the payload is the app frame. The RFCOMM FCS for a UIH frame covers address+control only, so
it is computed with the decoder's own `fcs8` (no second implementation).

There is no release/hold frame in this protocol; none is encoded here. The module has no
socket/Bluetooth/serial import (guarded by tests/test_motor_command.py). `--self-test` reads
the recorded captures from evidence/ through the decoder, read-only.
"""
from __future__ import annotations

import argparse
import collections
import sys
from pathlib import Path

from ipilot_decode import MAPPED_CODES, decode_capture, fcs8

REPO = Path(__file__).resolve().parent.parent
HEADER = bytes([0xDB, 0xFF, 0x19, 0x01])
BUTTON_MARKER = 0x15
BUTTON_CODES = frozenset(MAPPED_CODES)  # 0x11 0x22 0x33 0x44 0x55 0x69 0x99 0xbb


def encode_button(code: int, seq: int) -> bytes:
    if code not in BUTTON_CODES:
        raise ValueError(f"0x{code:02x} is not a mapped button code")
    if seq not in range(4):
        raise ValueError(f"seq must be 0..3, got {seq}")
    payload = bytes([0x50, 0x01, 0x08, 0x00, seq, BUTTON_MARKER, code, 0, 0, 0, 0, 0])
    return HEADER + payload + bytes([fcs8(HEADER[:2])])


class Sequence:
    """Rolling type-1 counter: 0,1,2,3,0,..."""

    def __init__(self) -> None:
        self.value = 0

    def next(self) -> int:
        seq = self.value
        self.value = (self.value + 1) % 4
        return seq


def wire_bytes(f) -> bytes:
    """Rebuild the on-air bytes of a decoded RFCOMM UIH frame (1-byte length, optional credit octet)."""
    credit = b"" if f.credits is None else bytes([f.credits])
    return bytes([f.addr, f.ctrl, f.length << 1 | 1]) + credit + f.payload + bytes([f.fcs])


def self_test() -> int:
    missing = [f"evidence/{n}.btsnoop" for n in ("ipilot", "map", "verify") if not (REPO / "evidence" / f"{n}.btsnoop").exists()]
    if missing:
        print(f"SKIP: motor_command --self-test: captures not present ({' '.join(missing)}); they are withheld from the public tree")
        return 0
    total = 0
    per_code = collections.Counter()
    mismatches, seq_dev, flat_dev, rejected = [], [], [], collections.Counter()
    for name in ("ipilot", "map", "verify"):
        decoded = decode_capture((REPO / "evidence" / f"{name}.btsnoop").read_bytes())
        sent = sorted((a for a in decoded["app_frames"]
                       if a.type == 1 and a.frame.channel[3] == "sent"),
                      key=lambda a: a.frame.frame_number)
        conns, flat = {}, {}  # per (handle, epoch) connection / whole capture, interleaved
        seen = {id(conns): set(), id(flat): set()}
        for idx, a in enumerate(sent):
            total += 1
            seq, marker, code = a.body[0], a.body[1], a.body[2]
            raw = wire_bytes(a.frame)
            if marker == BUTTON_MARKER and code in BUTTON_CODES:
                per_code[code] += 1
                if encode_button(code, seq) != raw:
                    mismatches.append((name, idx, raw.hex()))
            else:  # f1/ff/f3 are not buttons: the encoder must refuse them
                try:
                    encode_button(code, seq)
                    mismatches.append((name, idx, f"encoder accepted non-button {raw.hex()}"))
                except ValueError:
                    rejected[(marker, code)] += 1
            for tracker, key, dev in ((conns, a.frame.channel[:2], seq_dev), (flat, None, flat_dev)):
                t = tracker.setdefault(key, Sequence())
                if key in seen[id(tracker)] and t.next() != seq:
                    dev.append((name, idx, marker, code, raw.hex()))
                seen[id(tracker)].add(key)
                t.value = seq
                t.next()  # .value is now the successor the next frame must carry
    for name, idx, hexs in mismatches:
        print(f"  MISMATCH {name}[{idx}] {hexs}")
    for name, idx, marker, code, hexs in seq_dev:
        kind = "0xf3 status" if marker == 0xF3 else "BUTTON/OTHER"
        print(f"  SEQ DEVIATION {name}[{idx}] {kind} {hexs}")
    for name, idx, marker, code, hexs in flat_dev:
        kind = "0xf3 status" if marker == 0xF3 else "BUTTON/OTHER"
        print(f"  SEQ DEVIATION (capture-wide order, connection switch) {name}[{idx}] {kind} {hexs}")
    buttons = sum(per_code.values())
    print(f"sent type-1 frames: {total}; button frames reproduced byte-exact: "
          f"{buttons - sum(1 for m in mismatches if 'accepted' not in m[2])}/{buttons}; "
          f"distinct button codes: {len(per_code)}/8 "
          f"({', '.join(f'0x{c:02x}={n}' for c, n in sorted(per_code.items()))})")
    print("non-button frames refused by encoder: "
          + ", ".join(f"marker 0x{m:02x} code 0x{c:02x} x{n}" for (m, c), n in sorted(rejected.items())))
    print(f"sequence deviations: {len(seq_dev)} "
          f"(0xf3 status: {sum(1 for d in seq_dev if d[2] == 0xF3)}); capture-wide order "
          f"deviations: {len(flat_dev)} (0xf3 status: {sum(1 for d in flat_dev if d[2] == 0xF3)})")
    ok = (total > 0 and not mismatches and len(per_code) == 8
          and all(d[2] == 0xF3 for d in seq_dev + flat_dev))
    print("OK" if ok else "FAIL")
    return 0 if ok else 1


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--self-test", action="store_true", help="reproduce every recorded button frame")
    ap.parse_args()
    return self_test()


if __name__ == "__main__":
    sys.exit(main())

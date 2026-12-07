#!/usr/bin/env python3
"""The motor session-handshake digest: an independent implementation of its structure.

The digest is a pure function of the motor's 128-byte challenge and a 48-byte constant:
SHA-1 over challenge[79..119], then a 32-byte window of the constant selected by
(challenge[0] >> 1) & 15, then challenge[3..48]; each of the 20 output bytes is XORed
with challenge[57 + i]. There is no per-device secret.

The 48-byte constant is NOT distributed with this repository. Supply it yourself with
`--t0 <path>` or the PLOTDECK_T0 environment variable (a path to the raw 48 bytes).
"""
from __future__ import annotations

import argparse
import hashlib
import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

# Offsets and lengths of the structure described above.
CHALLENGE_LEN = 128
DIGEST_LEN = 20
SEG1_OFF, SEG1_LEN = 79, 41
T0_LEN = 32
SEG3_OFF, SEG3_LEN = 3, 46
XOR_OFF = 57


def load_t0(path: str | None = None) -> bytes | None:
    """Read t0 from `path` or $PLOTDECK_T0; None when not supplied."""
    path = path or os.environ.get("PLOTDECK_T0")
    if not path:
        return None
    data = Path(path).read_bytes()
    if len(data) < 48:
        raise ValueError("t0 must be at least 48 bytes")
    return data[:48]


def compute_digest(challenge: bytes, t0: bytes | None = None) -> bytes:
    """Return the 20-byte Frame B digest for a 128-byte motor challenge.

    The reference receive buffer is a *129*-byte buffer; the 128-byte challenge occupies
    buffer indices 0..127 and index 128 is an unused trailing byte (0x00 in every
    recorded pair). Byte i of the buffer is challenge byte i, which is what makes the
    recorded pairs reproduce exactly.
    """
    if len(challenge) != CHALLENGE_LEN:
        raise ValueError(f"challenge must be {CHALLENGE_LEN} bytes, got {len(challenge)}")
    if t0 is None:
        t0 = load_t0()
    if t0 is None:
        raise ValueError("t0 not supplied (not distributed with this repository)")
    if len(t0) < 48:
        raise ValueError("t0 must be at least 48 bytes")

    buf = challenge + b"\x00"  # 129-byte receive buffer

    md = hashlib.sha1()
    md.update(buf[SEG1_OFF:SEG1_OFF + SEG1_LEN])
    t0_off = (buf[0] >> 1) & 15
    md.update(t0[t0_off:t0_off + T0_LEN])
    md.update(buf[SEG3_OFF:SEG3_OFF + SEG3_LEN])
    digest = md.digest()

    return bytes(d ^ buf[XOR_OFF + i] for i, d in enumerate(digest))


def self_test(t0: bytes | None = None) -> int:
    """Reproduce every recorded challenge/response pair from evidence/*.btsnoop."""
    import importlib.util

    spec = importlib.util.spec_from_file_location("ipilot_decode", REPO / "tools" / "ipilot_decode.py")
    dec = importlib.util.module_from_spec(spec)
    sys.modules["ipilot_decode"] = dec
    spec.loader.exec_module(dec)

    pairs: list[tuple[bytes, bytes]] = []
    for name in ("ipilot", "map", "verify"):
        decoded = dec.decode_capture((REPO / "evidence" / f"{name}.btsnoop").read_bytes())
        frames = sorted(decoded["app_frames"], key=lambda a: a.frame.frame_number)
        pending = None
        for a in frames:
            if a.type != 4:
                continue
            if len(a.body) == CHALLENGE_LEN:
                pending = a.body
            elif len(a.body) == DIGEST_LEN and pending is not None:
                if (pending, a.body) not in pairs:
                    pairs.append((pending, a.body))
                pending = None

    ok = 0
    for i, (challenge, expected) in enumerate(pairs):
        got = compute_digest(challenge, t0)
        match = got == expected
        ok += match
        print(f"  pair{i}: {'MATCH' if match else 'FAIL'}  {got.hex()}")
    print(f"\n{ok}/{len(pairs)} recorded pairs reproduced")
    return 0 if ok == len(pairs) and pairs else 1


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--challenge", help="128-byte challenge as hex")
    ap.add_argument("--self-test", action="store_true", help="reproduce the recorded pairs")
    ap.add_argument("--t0", help="path to the 48-byte constant (or set PLOTDECK_T0)")
    args = ap.parse_args()

    t0 = load_t0(args.t0)
    if t0 is None:
        if args.self_test or not args.challenge:
            print("SKIP: t0 not supplied (not distributed with this repository)")
            return 0
        print("error: t0 not supplied (use --t0 <path> or PLOTDECK_T0); it is not distributed with this repository", file=sys.stderr)
        return 2
    if args.self_test or not args.challenge:
        return self_test(t0)
    print(compute_digest(bytes.fromhex(args.challenge), t0).hex())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Independently verify docs/test-results/protocol-replay-table.json against the captures.

The replay table is a *fallback* artifact: if the motor issues a challenge we have
recorded, we replay the recorded response verbatim.  If the table is wrong, the
handshake silently declines (fail-closed) - which is safe but useless.

This tool re-derives every pair from evidence/*.btsnoop in true capture order and
compares it to the committed table.  Exit non-zero on any mismatch, so a drifted
table fails a gate instead of shipping.

Usage:  python3 tools/verify_replay_table.py [--captures ipilot,map,verify]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
TABLE = REPO / "docs" / "test-results" / "protocol-replay-table.json"
EVIDENCE = REPO / "evidence"

CHALLENGE_LEN = 128
RESPONSE_LEN = 20


def load_decoder():
    """Import tools/ipilot_decode.py as a real module (its dataclasses need __module__ set)."""
    path = REPO / "tools" / "ipilot_decode.py"
    spec = importlib.util.spec_from_file_location("ipilot_decode", path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules["ipilot_decode"] = mod
    spec.loader.exec_module(mod)
    return mod


def derive(dec, captures: list[str]):
    """Return (ordered_pairs, conflicts).

    Pairs are read in TRUE capture order (sorted by RFCOMM frame number), which is
    the only ordering that keeps a challenge next to its own response.
    """
    ordered: list[tuple[str, str, str]] = []  # (challenge, response, capture)
    for name in captures:
        path = EVIDENCE / f"{name}.btsnoop"
        decoded = dec.decode_capture(path.read_bytes())
        frames = sorted(decoded["app_frames"], key=lambda a: a.frame.frame_number)
        pending = None
        for a in frames:
            if a.type != 4:
                continue
            if len(a.body) == CHALLENGE_LEN:
                pending = a.body
            elif len(a.body) == RESPONSE_LEN and pending is not None:
                ordered.append((pending.hex(), a.body.hex(), name))
                pending = None

    # Fold to unique challenges, detecting any challenge that ever maps to two responses.
    fold: dict[str, dict] = {}
    conflicts: list[tuple[str, str, str]] = []
    for challenge, response, name in ordered:
        entry = fold.get(challenge)
        if entry is None:
            fold[challenge] = {"challenge_hex": challenge,
                               "response_hex": response,
                               "observed_in": [name]}
        else:
            if entry["response_hex"] != response:
                conflicts.append((challenge, entry["response_hex"], response))
            if name not in entry["observed_in"]:
                entry["observed_in"].append(name)
    return list(fold.values()), conflicts, len(ordered)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--captures", default="ipilot,map,verify")
    args = ap.parse_args()
    captures = [c.strip() for c in args.captures.split(",") if c.strip()]
    missing = [f"evidence/{n}.btsnoop" for n in captures if not (REPO / "evidence" / f"{n}.btsnoop").exists()]
    if missing:
        print(f"SKIP: verify_replay_table: captures not present ({' '.join(missing)}); they are withheld from the public tree")
        return 0

    if not TABLE.exists():
        print(f"FAIL: {TABLE} does not exist")
        return 1

    dec = load_decoder()
    derived, conflicts, n_observed = derive(dec, captures)
    committed = json.loads(TABLE.read_text())
    committed_map = {p["challenge_hex"]: p["response_hex"] for p in committed["pairs"]}

    print(f"captures           : {', '.join(captures)}")
    print(f"handshakes observed: {n_observed}")
    print(f"unique challenges  : {len(derived)}")
    print(f"committed entries  : {len(committed_map)}")
    print(f"conflicts          : {conflicts if conflicts else 'none'}")
    print()

    bad = 0
    for entry in derived:
        c = entry["challenge_hex"]
        actual = entry["response_hex"]
        got = committed_map.get(c)
        if got is None:
            print(f"  MISSING  {c[:16]}...  should map to {actual}")
            bad += 1
        elif got != actual:
            print(f"  WRONG    {c[:16]}...  table={got}  actual={actual}")
            bad += 1

    extra = set(committed_map) - {e["challenge_hex"] for e in derived}
    for c in extra:
        print(f"  EXTRA    {c[:16]}...  not present in any capture")
        bad += 1

    print()
    if bad or conflicts:
        print(f"FAIL: {bad} bad entr{'y' if bad == 1 else 'ies'}"
              f"{', plus ' + str(len(conflicts)) + ' conflict(s)' if conflicts else ''}")
        return 1

    # A cross-check on the table's own claim about how many challenges it holds.
    declared = committed.get("pairs", [])
    if any(len(p["challenge_hex"]) != CHALLENGE_LEN * 2 for p in declared):
        print("FAIL: an entry's challenge is not 128 bytes")
        return 1
    if any(len(p["response_hex"]) != RESPONSE_LEN * 2 for p in declared):
        print("FAIL: an entry's response is not 20 bytes")
        return 1

    print(f"OK: all {len(derived)} pairs match the committed table exactly")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

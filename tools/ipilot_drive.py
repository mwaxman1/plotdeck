#!/usr/bin/env python3
"""Drive the Minn Kota i-Pilot Android app with labeled, timestamped taps.

The i-Pilot app renders its control wheel in an android.view.SurfaceView, so
`uiautomator dump` reports essentially nothing (6 nodes, no controls). Taps must
therefore be blind screen coordinates. Coordinates below were read off real
screenshots of the control wheel at 1080x2340 and must be re-verified on any
other device/resolution.

Every tap is logged with a monotonic+wall timestamp so the resulting HCI frames
(btsnoop microseconds since 2000-01-01) can be correlated back to a control.

SAFETY — READ BEFORE RUNNING
  This actuates a trolling motor. Every control on this screen except MENU/back
  sends a command to the motor: the arrows steer the servo, +/- change prop
  speed, the centre button toggles the prop, ANCHOR engages Spot-Lock. Do not run
  this with the propeller out of the water, or with anyone near the prop.
  Coordinate-only mapping (MENU navigation) is non-actuating and safe.

Usage:
    ipilot_drive.py --probe                # non-actuating: MENU navigation only
    ipilot_drive.py --press speed_up --press steer_left   # explicit, ordered
    ipilot_drive.py --labels "12:15:10 speed_up,12:15:20 anchor"
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

# Control wheel geometry on 1080x2340. These are NOT eyeballed: each centre is
# the centroid of the button's connected bright component, measured with
# scipy.ndimage.label on a real screenshot. Eyeball/vision estimates were off by
# 100-250 px and every tap missed silently (prop speed stayed 0).
CONTROLS = {
    "menu":         (95, 225),
    "heading_n":    (537, 752),    # blob x[354-721] y[665-856]
    "speed_preset": (200, 878),    # blob x[37-358]  y[723-1040]
    "anchor":       (875, 878),    # blob x[718-1038] y[723-1044]  Spot-Lock
    "speed_up":     (538, 1016),   # blob x[276-801] y[917-1132]
    "steer_left":   (254, 1297),   # blob x[153-372] y[1036-1559]
    "prop_toggle":  (543, 1353),   # blob x[340-738] y[1099-1497]  centre
    "steer_right":  (821, 1298),   # blob x[707-922] y[1037-1561]
    "speed_down":   (538, 1580),   # blob x[276-801] y[1466-1681]
}

# Safe (non-actuating) subset — navigation only, no motor commands.
SAFE = {"menu"}

SCRATCH = Path(os.environ.get("PLOTDECK_SCRATCH") or Path(tempfile.gettempdir()) / "plotdeck")
OUT = SCRATCH / "snoop" / "tap_log.jsonl"

# Append-only. NEVER truncate this file: it is the labelled evidence that makes a
# capture decodable, and a clobbered log silently destroys the only record of
# which control was pressed when. Tag each record with a run label instead, and
# filter by it when correlating.
def log_record(rec: dict) -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("a") as f:
        f.write(json.dumps(rec) + "\n")


def read_run(run: str) -> list[dict]:
    if not OUT.exists():
        return []
    out = []
    for line in OUT.read_text().splitlines():
        if not line.strip():
            continue
        rec = json.loads(line)
        if rec.get("run") == run:
            out.append(rec)
    return out


def sh(cmd: str, timeout: int = 60) -> str:
    return subprocess.run(cmd, shell=True, capture_output=True, text=True,
                          timeout=timeout).stdout


def ipilot_connected() -> bool:
    out = sh("adb shell dumpsys bluetooth_manager")
    return any("i-Pilot" in ln and "(Connected)" in ln for ln in out.splitlines())


def tap(name: str, note: str = "", run: str = "default") -> dict:
    x, y = CONTROLS[name]
    wall = dt.datetime.now().astimezone().isoformat(timespec="milliseconds")
    mono = time.monotonic()
    sh(f"adb shell input tap {x} {y}")
    rec = {"run": run, "control": name, "xy": [x, y], "wall": wall,
           "monotonic": round(mono, 3), "note": note}
    log_record(rec)
    print(f"  [{wall}] tapped {name:<13} ({x},{y})  {note}")
    return rec


def screenshot(tag: str) -> str:
    p = SCRATCH / f"{tag}.png"
    subprocess.run(f"adb exec-out screencap -p > {p}", shell=True, timeout=120)
    return str(p)


def preflight(allow_actuating: bool, presses: list[str]) -> None:
    if not ipilot_connected():
        sys.exit("i-Pilot is NOT connected. Open the app and let it link first.")
    print("[i] i-Pilot connected")
    if allow_actuating:
        bad = [c for c in presses if c in SAFE and False]
        if presses:
            print("\n  !! ACTUATING CONTROLS REQUESTED:", ", ".join(presses))
            print("  !! The motor will physically move. Prop clear, nobody near it.")
    else:
        print("[i] probe mode — MENU navigation only, no motor commands")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--press", action="append", default=[],
                    help=f"control to tap, repeatable. options: {', '.join(CONTROLS)}")
    ap.add_argument("--probe", action="store_true", help="non-actuating MENU only")
    ap.add_argument("--labels", help='"HH:MM:SS control,HH:MM:SS control" (operator notes)')
    ap.add_argument("--gap", type=float, default=4.0, help="seconds between presses")
    ap.add_argument("--run", default=None, help="run label for the tap log (default: timestamp)")
    args = ap.parse_args()

    run = args.run or dt.datetime.now().strftime("%Y%m%d-%H%M%S")

    presses = list(args.press)
    if args.probe:
        presses.append("menu")
    if args.labels:
        for item in args.labels.split(","):
            item = item.strip()
            if item:
                presses.append(item.split()[-1])

    if not presses:
        sys.exit("nothing to do: pass --press <control> (or --probe)")

    actuating = [p for p in presses if p not in SAFE]
    preflight(allow_actuating=bool(actuating), presses=actuating)

    for p in presses:
        if p not in CONTROLS:
            sys.exit(f"unknown control {p!r}; options: {', '.join(CONTROLS)}")
        tap(p, run=run)
        time.sleep(args.gap)

    shot = screenshot("driver_after")
    print(f"\n[i] run label: {run}  (filter the tap log with read_run({run!r}))")
    print(f"[i] final screenshot: {shot}")
    print(f"[i] tap log: {OUT}")
    print("[i] now collect: adb bugreport /path/br.zip, then")
    print("    python3 ~/.hermes/scripts/ipilot_decode.py --bugreport /path/br.zip")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

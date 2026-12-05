#!/usr/bin/env python3
"""Deterministic, read-only verification of the i-Pilot button map from the
existing captures and labelled tap log (WP-00).

What this does
  1. Hashes the evidence files — the three captures AND tap_log.jsonl, each
     pinned to the committed originals — and appends a specific failure on
     any mismatch; re-hashes all four after decoding to prove the evidence
     is untouched.
  2. Strictly decodes each capture with tools/ipilot_decode.py (file
     structure, connection epochs, direction-qualified L2CAP reassembly,
     RFCOMM FCS/credits, app-frame grammar).
  3. Derives the residual clock offset between the tap log's wall clock
     and the capture clock from the (tap, event) deltas themselves, then
     correlates non-overlapping tap windows: the `map` run must reproduce
     8/8 button codes plus a silent null tap, the independent shuffled
     `verify` run must reproduce 8/8.  `drive-first` is historical data
     and is reported, not tested.  Every mapped-code event in every
     capture must be accounted for by a window or explicitly listed as
     pre-run activity; nothing may be cherry-picked.
  4. Compares the native decode frame-by-frame against TShark
     (btspp.data rows) for every RFCOMM data frame in all three
     captures.  If TShark is missing or disagrees, the result is FAIL.

It touches no radio, no device, and no motor.  Exit 0 only on a full
evidence match; any failure prints an explicit FAIL report and exits 1.
"""

from __future__ import annotations

import argparse
import collections
import hashlib
import json
import os
import statistics
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ipilot_decode as decode  # noqa: E402

CAPTURES = ("map.btsnoop", "verify.btsnoop", "ipilot.btsnoop")
EXPECTED_HASHES = {
    "map.btsnoop": "72f68e07a7a06bc83cade1a00f54df30e8a306bdfa4083315376a5e5a91db1f2",
    "verify.btsnoop": "b69e524996d632e7c3f0119c181f953d6579d01c605258316fc129c3c782a2fd",
    "ipilot.btsnoop": "fe760a0979b094e22fca211266d04ef48ae101e1296a9d14854e485f143978b0",
}
# Pinned alongside the captures; only an explicit expected_tap_log_hash
# override (synthetic fixtures in tests) can ever bypass this literal.
EXPECTED_TAP_LOG_SHA256 = "0857517d0358a17cd0f3b17f2a5b3c5baeeaa0d937db2892ed4c9200dd43e55f"
ASSERTED_RUNS = ("map", "verify")
HISTORICAL_RUNS = ("drive-first",)
# Which captures contain each run's windows (all are within the session
# covered by verify.btsnoop; map.btsnoop ends before the verify run).
RUN_CAPTURES = {
    "map": ("map.btsnoop", "verify.btsnoop"),
    "verify": ("verify.btsnoop",),
    "drive-first": ("map.btsnoop", "verify.btsnoop"),
}
# Window half-widths in seconds, sized to the minimum tap spacing of each
# run (map ~9.1s, verify ~8.5s, drive-first ~3.2s) and to the measured
# sub-second tap-to-event jitter.
WINDOW = {"map": (2.0, 3.0), "verify": (2.0, 3.0), "drive-first": (1.0, 1.0)}
STEER_CODES = {0x11, 0x22}


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_tap_log(path):
    taps = []
    with open(path, "r", encoding="utf-8") as fh:
        for lineno, line in enumerate(fh, 1):
            line = line.strip()
            if not line:
                continue
            try:
                taps.append(json.loads(line))
            except json.JSONDecodeError as exc:
                raise ValueError(f"line {lineno} is not valid JSON: {exc}") from exc
    return taps


def validate_tap_rows(taps):
    """Return (valid_taps, problems).  A malformed row is a failure, never a
    silent skip."""
    valid, problems = [], []
    for i, tap in enumerate(taps):
        where = f"tap log row {i + 1}"
        if not isinstance(tap, dict):
            problems.append(f"{where}: not a JSON object")
            continue
        for key in ("run", "control", "wall"):
            if not isinstance(tap.get(key), str) or not tap[key]:
                problems.append(f"{where}: missing or non-string {key!r}")
                break
        else:
            try:
                wall_to_us(tap["wall"])
            except (TypeError, ValueError) as exc:
                problems.append(f"{where}: {exc}")
                continue
            valid.append(tap)
    return valid, problems


def check_tap_coverage(taps, run, failures):
    """Assert presence and exact coverage of one asserted run's taps.

    `map` must have exactly one null tap plus each of the eight mapped labels
    exactly once; `verify` must have the eight labels exactly once and no
    null.  Unknown controls, duplicates and missing labels all fail.
    """
    labels = set(decode.MAPPED_CODES.values())
    run_taps = [t for t in taps if t["run"] == run]
    non_null = [t for t in run_taps if t["control"] != "null"]
    nulls = [t for t in run_taps if t["control"] == "null"]
    counts = collections.Counter(t["control"] for t in non_null)
    for control in sorted(counts):
        if control not in labels:
            failures.append(f"{run}: tap control {control!r} is not a mapped "
                            f"button or null")
        elif counts[control] > 1:
            failures.append(f"{run}: tap control {control!r} appears "
                            f"{counts[control]} times (expected exactly once)")
    for label in sorted(labels - set(counts)):
        failures.append(f"{run}: tap control {label!r} missing "
                        f"(expected exactly once)")
    if run == "map" and len(nulls) != 1:
        failures.append(f"map: expected exactly 1 null tap, found {len(nulls)}")
    if run == "verify" and nulls:
        failures.append(f"verify: expected no null tap, found {len(nulls)}")


def wall_to_us(wall):
    """Parse an ISO-8601 wall timestamp with offset into epoch microseconds."""
    import datetime as dt
    t = dt.datetime.fromisoformat(wall)
    if t.tzinfo is None:
        raise ValueError(f"tap wall time {wall!r} lacks a timezone offset")
    return int(t.timestamp() * 1_000_000)


# --------------------------------------------------------------------------- #
# TShark independent dissection
# --------------------------------------------------------------------------- #
def _run(argv, timeout):
    try:
        return subprocess.run(argv, capture_output=True, text=True,
                               timeout=timeout, check=False)
    except FileNotFoundError:
        return None
    except subprocess.TimeoutExpired:
        return None


def real_tshark_runner(paths, tshark="tshark", timeout=120):
    """Run tshark read-only over the captures.  Returns (version, rows).

    rows: capture -> list of (frame, dir, dlci, length, credits, fcs, data)
    or (None, None) if tshark is unavailable or fails: never a silent pass.
    """
    ver = _run([tshark, "--version"], 30)
    if ver is None or ver.returncode != 0:
        return None, None
    version = ver.stdout.splitlines()[0].strip() if ver.stdout else "unknown"
    rows = {}
    for name, path in paths.items():
        proc = _run([tshark, "-r", path, "-Y", "btspp.data", "-T", "fields",
                     "-e", "frame.number", "-e", "hci_h4.direction",
                     "-e", "btrfcomm.dlci", "-e", "btrfcomm.len",
                     "-e", "btrfcomm.credits", "-e", "btrfcomm.fcs",
                     "-e", "btspp.data"], timeout)
        if proc is None or proc.returncode != 0:
            return version, None
        out = []
        for line in proc.stdout.splitlines():
            f = line.split("\t")
            if len(f) != 7 or not f[0]:
                continue
            out.append((int(f[0]),
                        "sent" if f[1] == "0x00" else "rcvd",
                        int(f[2], 16),        # btrfcomm.dlci prints hex
                        int(f[3]),            # btrfcomm.len prints decimal
                        int(f[4]) if f[4] else None,
                        int(f[5], 16) if f[5] else None,
                        f[6]))
        rows[name] = out
    return version, rows


def native_rows(decoded):
    rows = []
    for f in decoded["frames"]:
        if f.ctrl_type == "UIH" and f.dlci != 0 and f.length > 0:
            rows.append((f.frame_number, f.channel[3], f.dlci, f.length,
                         f.credits, f.fcs, f.payload.hex()))
    return rows


# --------------------------------------------------------------------------- #
# Verification
# --------------------------------------------------------------------------- #
def derive_offset(taps, events_by_capture, primary, coverage_tol_s=2.0):
    """Derive the tap-log -> capture-clock residual offset from the data.

    For every (button tap, mapped event) pair the delta tap_us - event_us is
    computed; the delta covering the most taps within +/-coverage_tol wins.
    Nothing is hard-coded: the offset comes out of the captures and log.
    """
    pairs = []  # (delta_us, tap_us, event)
    for run, capture in primary:
        run_events = [e for e in events_by_capture.get(capture, [])
                       if e.kind == "mapped"]
        for tap in taps:
            if tap["run"] != run or tap["control"] == "null":
                continue
            tap_us = wall_to_us(tap["wall"])
            for e in run_events:
                pairs.append((tap_us - e.unix_us, tap_us, e))
    if not pairs:
        return None, 0, 0, []
    best_center, best_cov = None, None
    tol = coverage_tol_s * 1_000_000
    for center, _, _ in pairs:
        cov = collections.defaultdict(list)
        for delta, tap_us, e in pairs:
            if abs(delta - center) <= tol:
                cov[tap_us].append((delta, e))
        if best_cov is None or len(cov) > len(best_cov):
            best_center, best_cov = center, cov
    n_button_taps = sum(1 for t in taps
                        if t["run"] in ASSERTED_RUNS and t["control"] != "null")
    residuals = []
    for tap_us, matches in best_cov.items():
        d, _e = min(matches, key=lambda m: abs(m[0] - best_center))
        residuals.append(d)
    return statistics.median(residuals), len(best_cov), n_button_taps, residuals


def correlate(decoded, taps, run, capture, offset_us):
    """Correlate one run's tap windows inside one capture."""
    pre, post = WINDOW[run]
    entries = []
    windows = []
    run_taps = sorted((t for t in taps if t["run"] == run), key=lambda t: t["wall"])
    for tap in run_taps:
        tap_us = wall_to_us(tap["wall"])
        lo = tap_us - offset_us - int(pre * 1_000_000)
        hi = tap_us - offset_us + int(post * 1_000_000)
        windows.append((lo, hi, tap))
    events = [e for e in decoded["events"]]
    for lo, hi, tap in windows:
        in_win = [e for e in events if lo <= e.unix_us < hi]
        expected_code = None
        for code, label in decode.MAPPED_CODES.items():
            if label == tap["control"]:
                expected_code = code
        expected_hex = f"0x{expected_code:02x}" if expected_code is not None else None
        entry = {
            "control": tap["control"],
            "expectedCode": expected_hex,
            "wall": tap["wall"],
            "windowStartCaptureClockUs": lo,
            "windowEndCaptureClockUs": hi,
            "events": [event_json(e) for e in in_win if e.kind != "idle"],
            "idlePolls": sum(1 for e in in_win if e.kind == "idle"),
        }
        counts = collections.Counter(e.kind for e in in_win)
        other = [e for e in in_win if e.kind == "mapped"
                 and expected_code is not None and e.code != expected_code]
        expected_n = sum(1 for e in in_win if e.kind == "mapped"
                         and expected_code is not None and e.code == expected_code)
        problems = []
        if tap["control"] == "null":
            if counts["mapped"] or counts["modifier"]:
                problems.append(f"null window contains "
                                f"{counts['mapped']} mapped / {counts['modifier']} modifier events")
        else:
            if expected_code is None:
                problems.append(f"tap control {tap['control']!r} is not a mapped button")
            elif expected_n != 1:
                problems.append(f"expected exactly 1 event 0x{expected_code:02x}, "
                                f"found {expected_n}")
            if other:
                problems.append("unexpected mapped codes in window: "
                                + ", ".join(sorted(f"0x{e.code:02x}" for e in other)))
            if counts["modifier"] and expected_code not in STEER_CODES:
                problems.append(f"steer-modifier frames in a non-steer window "
                                f"({counts['modifier']})")
            bad_dir = [e for e in in_win if e.kind == "mapped" and e.direction != "sent"]
            if bad_dir:
                problems.append("mapped event not Sent by the phone")
        entry["counts"] = {"mapped": counts["mapped"], "idle": counts["idle"],
                           "modifier": counts["modifier"], "status": counts["status"]}
        entry["status"] = "PASS" if not problems else "FAIL"
        entry["problems"] = problems
        entries.append(entry)
    return entries, windows


def event_json(e):
    return {
        "kind": e.kind, "code": f"0x{e.code:02x}", "label": e.code_label,
        "seq": f"0x{e.seq:02x}", "captureClockUtc": decode.fmt_ts(e.unix_us),
        "captureClockUs": e.unix_us, "frameNumber": e.frame_number,
        "firstFrameNumber": e.first_frame_number, "byteOffset": e.byte_offset,
        "direction": e.direction, "handle": e.handle, "epoch": e.epoch,
        "cid": e.cid, "dlci": e.dlci, "payload": e.payload_hex,
    }


def verify(capture_dir, tap_log_path, tshark="tshark", tshark_timeout=120,
           tshark_runner=None, expected_hashes=None,
           expected_tap_log_hash=None):
    """Run the whole offline verification.  Returns (report, failures).

    `expected_hashes` overrides the capture pins only; the tap-log pin is a
    separate, explicit `expected_tap_log_hash` override so no caller can
    bypass it through the capture-hash dict.  Neither override exists on the
    production CLI, which always pins all four files.
    """
    failures = []
    paths = {name: os.path.join(capture_dir, name) for name in CAPTURES}
    expected_hashes = expected_hashes or EXPECTED_HASHES
    expected_tap_log_hash = (expected_tap_log_hash if expected_tap_log_hash
                             is not None else EXPECTED_TAP_LOG_SHA256)

    evidence = {}
    pre_hashes = {}
    hashes_ok = True
    for name, path in paths.items():
        digest = sha256_file(path)
        pre_hashes[name] = digest
        evidence[name] = {"sha256": digest, "bytes": os.path.getsize(path)}
        if digest != expected_hashes[name]:
            hashes_ok = False
            failures.append(f"{name}: sha256 {digest} does not match the committed "
                            f"original {expected_hashes[name]}")
    tap_sha = sha256_file(tap_log_path)
    pre_hashes["tap_log.jsonl"] = tap_sha
    evidence["tap_log.jsonl"] = {"sha256": tap_sha,
                                 "bytes": os.path.getsize(tap_log_path)}
    tap_log_pinned = tap_sha == expected_tap_log_hash
    if not tap_log_pinned:
        failures.append(f"tap_log.jsonl: sha256 {tap_sha} does not match the "
                        f"pinned original {expected_tap_log_hash}")

    # ---- tap log: parse, validate rows, assert exact coverage ------------- #
    try:
        raw_taps = load_tap_log(tap_log_path)
    except (OSError, ValueError) as exc:
        failures.append(f"tap_log.jsonl: malformed tap log: {exc}")
        raw_taps = []
    taps, row_problems = validate_tap_rows(raw_taps)
    failures.extend(row_problems)
    known_runs = set(ASSERTED_RUNS) | set(HISTORICAL_RUNS)
    for tap in taps:
        if tap["run"] not in known_runs:
            failures.append(f"tap log: unexpected run {tap['run']!r}")
    for run in ASSERTED_RUNS:
        check_tap_coverage(taps, run, failures)

    decoded = {}
    capture_reports = {}
    captures_ok = True
    for name, path in paths.items():
        try:
            with open(path, "rb") as fh:
                decoded[name] = decode.decode_capture(fh.read())
        except decode.DecodeError as exc:
            failures.append(f"{name}: strict decode failed: {exc}")
            captures_ok = False
            continue
        cap = decoded[name]["capture"]
        st = decoded[name]["stats"]
        mapped = [e for e in decoded[name]["events"] if e.kind == "mapped"]
        capture_reports[name] = {
            "sha256": evidence[name]["sha256"], "bytes": evidence[name]["bytes"],
            "records": st["records"],
            "firstTimestampCaptureClock": decode.fmt_ts(cap.first_unix_us),
            "lastTimestampCaptureClock": decode.fmt_ts(cap.last_unix_us),
            "droppedRecords": st["dropped_records"], "truncated": st["truncated"],
            "trailingBytes": st["trailing_bytes"],
            "maxBackwardTimestampJumpUs": st["max_backward_ts_jump_us"],
            "h4ClassMix": st["h4_class_mix"],
            "l2Sdus": st["l2_sdus"], "fragmentedL2Sdus": st["fragmented_l2_sdus"],
            "rfcommChannels": [
                {"handle": c["channel"][0], "epoch": c["channel"][1],
                 "cid": c["channel"][2], "direction": c["channel"][3],
                 "sdus": c["sdus"], "rfcomm": c["rfcomm"],
                 "malformedSdus": c["failed"]}
                for c in decoded[name]["channels"]],
            "aclAnomalies": st["acl_anomalies"],
            "rfcommDataFrames": st["rfcomm_data_frames"],
            "appDlcis": decoded[name]["app_dlci"],
            "appFrameCensus": decoded[name]["app_type_census"],
            "stateVValues": decoded[name]["state_v_values"],
            "codeCensus": {f"0x{k:02x}": v for k, v in sorted(
                collections.Counter(e.code for e in decoded[name]["events"]).items())},
            "mappedEvents": len(mapped),
        }
        for e in mapped:
            if e.direction != "sent":
                failures.append(f"{name}: mapped event at frame {e.frame_number} "
                                f"is {e.direction}, not Sent")

    # ---- residual clock offset, derived from the data ---------------------- #
    primary = [("map", "map.btsnoop"), ("verify", "verify.btsnoop")]
    events_by_capture = {n: decoded[n]["events"] for n in CAPTURES if n in decoded}
    offset_us, covered, n_button_taps, residuals = derive_offset(
        taps, events_by_capture, primary)
    if offset_us is None:
        failures.append("could not derive a clock offset: no (tap, event) pairs")
        offset_us = 0
    elif covered != n_button_taps:
        failures.append(f"clock offset derivation covers {covered} of "
                        f"{n_button_taps} asserted button taps")
    offset_us = int(offset_us)
    offset_s = offset_us / 1_000_000
    clock_report = {
        "method": "argmax coverage over tap_us - event_us deltas "
                  "(+-2 s tolerance), offset = median covered delta",
        "residualOffsetSeconds": round(offset_s, 6),
        "tapsCovered": covered, "assertedButtonTaps": n_button_taps,
        "perTapResidualSeconds": sorted(round(r / 1e6, 6) for r in residuals),
        "offsetCloseToWholeHours": abs(offset_s - round(offset_s / 3600) * 3600) < 1.0,
        "interpretation": (
            "The snoop epoch correction (record_us - 0x00dcddb30f2f8000) yields "
            "the capture's real date. The residual beyond that is a measured "
            "offset (here close to a whole number of hours) with sub-second "
            "per-tap spread, derived from the (tap, event) deltas alone. A "
            "timezone-offset explanation — one of the two clocks (the phone's "
            "snoop writer or the host tap logger) applying local wall time "
            "where the other applied UTC — is plausible, but the evidence does "
            "not show which clock or writer applied which convention, so the "
            "cause is a hypothesis, not a demonstrated fact. Likewise the "
            "sub-second spread is consistent with tap dispatch/injection "
            "latency, which this evidence cannot separate from clock skew; "
            "windows tolerate it and it is reported per tap. Correlation never "
            "matches time-of-day alone."),
    }

    # ---- run correlation --------------------------------------------------- #
    runs_report = {}
    matched_by_capture = collections.defaultdict(list)
    all_windows_by_capture = collections.defaultdict(list)
    for run in ASSERTED_RUNS + HISTORICAL_RUNS:
        run_report = {"role": "asserted" if run in ASSERTED_RUNS else "historical",
                      "captures": RUN_CAPTURES[run], "taps": {}}
        for capture in RUN_CAPTURES[run]:
            if capture not in decoded:
                continue
            entries, windows = correlate(decoded[capture], taps, run, capture, offset_us)
            for lo, hi, tap in windows:
                all_windows_by_capture[capture].append((lo, hi, run, tap))
            for entry, (lo, hi, tap) in zip(entries, windows):
                for ev in entry["events"]:
                    if ev["kind"] == "mapped":
                        matched_by_capture[capture].append((tap["run"], tap["control"], ev))
            run_report["taps"][capture] = entries
            # windows of one run must not overlap inside a capture
            ws = sorted((lo, hi) for lo, hi, _ in windows)
            for (a, b), (c, d) in zip(ws, ws[1:]):
                if c < b:
                    failures.append(f"{run}@{capture}: windows overlap "
                                    f"([{a},{b}) vs [{c},{d}))")
        entries = run_report["taps"].get(RUN_CAPTURES[run][0], [])
        if run in ASSERTED_RUNS:
            button = [e for e in entries if e["control"] != "null"]
            matched = sum(1 for e in button if e["status"] == "PASS")
            # null tap rows from the log; null-window events summed over
            # every capture the run was correlated in
            null_windows = [e for caps in run_report["taps"].values()
                            for e in caps if e["control"] == "null"]
            run_report["summary"] = {
                "expected": len(button), "matched": matched,
                "nullTaps": sum(1 for t in taps
                                if t["run"] == run and t["control"] == "null"),
                "nullMappedEvents": sum(e["counts"]["mapped"] for e in null_windows),
                "nullModifierEvents": sum(e["counts"]["modifier"] for e in null_windows),
                "failedTaps": [e["control"] for e in entries if e["status"] == "FAIL"],
            }
            if matched != len(button):
                failures.append(f"{run}: {matched}/{len(button)} taps reproduced "
                                f"(expected 8/8)")
            for capture, caps in run_report["taps"].items():
                for e in caps:
                    for p in e["problems"]:
                        failures.append(f"{run}@{capture} tap "
                                        f"{e['control']}: {p}")
        else:
            button = [e for e in entries if e["control"] != "null"]
            run_report["summary"] = {
                "note": "historical run (drive-first); reported for accounting, "
                        "not an asserted 8/8 test",
                "taps": len(button),
                "matched": sum(1 for e in button if e["status"] == "PASS"),
            }
        runs_report[run] = run_report

    # window overlap across runs within a capture
    for capture, ws in all_windows_by_capture.items():
        ws = sorted(ws)
        for (a, b, r1, t1), (c, d, r2, t2) in zip(ws, ws[1:]):
            if c < b:
                failures.append(f"windows overlap across runs in {capture}: "
                                f"{r1}/{t1['control']} and {r2}/{t2['control']}")

    # ---- event accounting: every mapped event matched or explained --------- #
    accounting = {}
    for capture in CAPTURES:
        if capture not in decoded:
            continue
        mapped = [e for e in decoded[capture]["events"] if e.kind == "mapped"]
        matched_keys = set()
        for run in ASSERTED_RUNS + HISTORICAL_RUNS:
            for entry in runs_report[run]["taps"].get(capture, []):
                for ev in entry["events"]:
                    if ev["kind"] == "mapped" and ev["code"] == entry["expectedCode"]:
                        matched_keys.add((ev["frameNumber"], ev["byteOffset"]))
        out = [event_json(e) for e in mapped
               if (e.frame_number, e.byte_offset) not in matched_keys]
        first_window = min((lo for lo, _, _, _ in all_windows_by_capture[capture]),
                           default=None)
        pre_run_ok = True
        for e in out:
            if first_window is None or e["captureClockUs"] >= first_window:
                pre_run_ok = False
                failures.append(f"{capture}: mapped event {e['code']} at frame "
                                f"{e['frameNumber']} is outside all tap windows and "
                                f"not before the first labeled window; unexplained")
        accounted = len(mapped) == len(matched_keys & {(e.frame_number, e.byte_offset)
                                                        for e in mapped}) + len(out)
        if not accounted:
            failures.append(f"{capture}: mapped-event accounting does not balance")
        accounting[capture] = {
            "totalMapped": len(mapped),
            "windowMatched": len(mapped) - len(out),
            "outOfWindowPreRun": out,
            "outOfWindowNote": ("mapped-code events outside every labeled tap "
                                "window, all strictly before the first labeled "
                                "window (pre-run vendor-app/manual use; no labeled "
                                "tap can account for them and none is claimed)")
            if out else None,
            "accounted": accounted and pre_run_ok,
        }

    # ---- independent TShark comparison ------------------------------------- #
    if tshark_runner is None:
        tshark_runner = lambda paths: real_tshark_runner(
            paths, tshark=tshark, timeout=tshark_timeout)
    tshark_version, tshark_rows = tshark_runner(paths)
    tshark_report = {"tool": None, "available": False}
    if tshark_version is None:
        failures.append("TShark not available or failed; independent verification "
                        "is INCONCLUSIVE, not passed")
    else:
        tshark_report["tool"] = tshark_version
        tshark_report["available"] = True
        if tshark_rows is None:
            failures.append("TShark failed to dissect one or more captures; "
                            "independent verification is INCONCLUSIVE")
        else:
            for capture in CAPTURES:
                if capture not in decoded:
                    continue
                n_rows = native_rows(decoded[capture])
                t_rows = tshark_rows.get(capture, [])
                n_set = collections.Counter(n_rows)
                t_set = collections.Counter(t_rows)
                diff_native = list((n_set - t_set).elements())
                diff_tshark = list((t_set - n_set).elements())
                tshark_report[capture] = {
                    "comparedFrames": len(t_rows), "nativeFrames": len(n_rows),
                    "mismatches": len(diff_native) + len(diff_tshark),
                    "sampleMismatches": [list(x) for x in (diff_native + diff_tshark)[:3]],
                }
                if diff_native or diff_tshark or len(n_rows) != len(t_rows):
                    failures.append(f"{capture}: native decode disagrees with TShark "
                                    f"on {len(diff_native) + len(diff_tshark)} frames")
            # per-run independent checks of the mapped button frames
            for run in ASSERTED_RUNS:
                checks = []
                for capture in RUN_CAPTURES[run]:
                    by_frame = collections.defaultdict(list)
                    for row in tshark_rows.get(capture, []):
                        by_frame[row[0]].append(row)
                    for entry in runs_report[run]["taps"].get(capture, []):
                        for ev in entry["events"]:
                            if ev["kind"] != "mapped":
                                continue
                            rows = by_frame.get(ev["frameNumber"], [])
                            match = any(r[1] == "sent" and r[6] == ev["payload"]
                                        for r in rows)
                            checks.append({
                                "capture": capture, "control": entry["control"],
                                "frameNumber": ev["frameNumber"],
                                "nativeDirection": "sent",
                                "tsharkDirection": rows[0][1] if rows else None,
                                "payload": ev["payload"],
                                "tsharkPayload": rows[0][6] if rows else None,
                                "match": match,
                            })
                            if not match:
                                failures.append(
                                    f"{run}@{capture}: TShark row for frame "
                                    f"{ev['frameNumber']} does not confirm a Sent "
                                    f"frame with payload {ev['payload']}")
                runs_report[run]["independentFrameChecks"] = checks
                if not checks:
                    failures.append(f"{run}: no frames independently compared "
                                    "against TShark")

    # ---- evidence unchanged ------------------------------------------------ #
    post_hashes = {name: sha256_file(path) for name, path in paths.items()}
    post_hashes["tap_log.jsonl"] = sha256_file(tap_log_path)
    unchanged = post_hashes == pre_hashes
    if not unchanged:
        failures.append("evidence files (captures and tap log) changed "
                        "during verification")

    report = {
        "schema": "plotdeck-wp00-verification-report/1",
        "tool": {"name": "tools/verify_protocol.py",
                 "decoder": "tools/ipilot_decode.py",
                 "tshark": tshark_report.get("tool")},
        "evidence": {
            "files": evidence,
            "expectedHashes": expected_hashes,
            "expectedTapLogSha256": expected_tap_log_hash,
            "hashesMatchCommittedOriginals": hashes_ok and tap_log_pinned,
            "unchangedAfterRun": unchanged,
            "note": "all four files (three captures and tap_log.jsonl) are "
                    "pinned to the committed originals and re-hashed after "
                    "the run",
        },
        "captures": capture_reports,
        "clock": clock_report,
        "buttonMap": {f"0x{k:02x}": v for k, v in sorted(decode.MAPPED_CODES.items())},
        "runs": runs_report,
        "eventAccounting": accounting,
        "tsharkComparison": tshark_report,
        "assertions": {
            "capturesWellFormed": captures_ok,
            "mapRunMatched": runs_report.get("map", {}).get("summary", {}).get("matched")
            == runs_report.get("map", {}).get("summary", {}).get("expected") == 8
            and runs_report.get("map", {}).get("summary", {}).get("expected") == 8,
            "verifyRunMatched": runs_report.get("verify", {}).get("summary", {}).get("matched")
            == runs_report.get("verify", {}).get("summary", {}).get("expected") == 8
            and runs_report.get("verify", {}).get("summary", {}).get("expected") == 8,
            "nullZeroMappedEvents": (
                runs_report.get("map", {}).get("summary", {}).get("nullTaps") == 1
                and runs_report.get("map", {}).get("summary", {})
                .get("nullMappedEvents") == 0
                and runs_report.get("map", {}).get("summary", {})
                .get("nullModifierEvents") == 0),
            "unmatchedTaps": sum(len(r.get("summary", {}).get("failedTaps", []))
                                 for r in runs_report.values()),
            "unexpectedEventsInWindows": sum(
                1 for run in ASSERTED_RUNS
                for entries in runs_report[run]["taps"].values()
                for e in entries
                for ev in e["events"]
                if ev["kind"] == "mapped" and ev["code"] != e["expectedCode"]),
            "allMappedEventsAccounted": not any(
                "unexplained" in f or "accounting does not balance" in f
                for f in failures),
            "mappedDirectionSent": not any("not Sent" in f for f in failures),
            "tsharkAgreesAllCaptures": tshark_report.get("available") is True
            and not any("disagrees with TShark" in f for f in failures),
            "independentFramesComparedPerRun": {
                run: len(runs_report[run].get("independentFrameChecks", []))
                for run in ASSERTED_RUNS},
            "evidenceUnchanged": unchanged,
        },
        "result": "PASS" if not failures else "FAIL",
        "failures": failures,
    }
    return report, failures


def build_profile(report, decoded_summary):
    """Assemble the redacted protocol profile from verified observations."""
    return {
        "schema": "plotdeck-protocol-profile/1",
        "profileId": "minnkota-ipilot-bredr-rfcomm/observed-only",
        "status": "replay-audited; no live sender, no physical test",
        "movementEnabled": False,
        "evidence": {
            "captures": {n: report["evidence"]["files"][n]["sha256"] for n in CAPTURES},
            "tapLog": report["evidence"]["files"]["tap_log.jsonl"]["sha256"],
            "verificationReport": "docs/test-results/verification-report.json",
            "tshark": report["tool"]["tshark"],
        },
        "link": {
            "transport": "Classic BR/EDR (HCI snoop, H4 datalink 1002)",
            "rfcommDlci": 54,
            "l2capCids": "dynamic; differ per direction and per connection epoch; "
                         "never hard-code",
            "hciHandles": "ephemeral and reused across reconnects; tracked per "
                          "connection epoch",
            "pairingSecurity": "bonded session observed; encryption state per "
                               "session not re-verified in this slice",
        },
        "directionEvidence": {
            "buttonFrames": "dbff.. RFCOMM UIH frames are SENT by the phone "
                            "(HCI Sent / host->controller); all mapped events are Sent",
            "stateAndHeartbeat": "d9ff.. UIH frames (type 0x02 state reports, "
                                 "type 0x03 telemetry) are RECEIVED from the motor",
            "correction": "the original research decoder read the snoop direction "
                           "bit backwards and labeled both classes wrongly (BT-A1)",
        },
        "frameGrammar": {
            "rfcomm": "address(EA=1, dlci 54) | control (UIH 0xEF/0xFF) | 1-byte "
                      "length | credit octet when P/F set | payload | FCS",
            "fcs": "CRC-8 poly 0x07 init 0xFF final 0xFF-fcs; UIH covers "
                   "address+control, other frames add the length byte(s)",
            "appFrames": "payload is a sequence of 50 <type> <len:le16> <body>",
            "observedShapes": decoded_summary.get("appFrameCensus"),
            "stateVValues": decoded_summary.get("stateVValues"),
        },
        "buttonCodes": report["buttonMap"],
        "nonButtonCodes": {
            "0xf1": "routine idle poll value, present on every poll",
            "0xff": "steer-active modifier observed only after steer events",
            "0xf3": "phone-sent status code, unknown meaning, sparse",
        },
        "knownSemantics": {
            "reproducedButtonIdentity": "8/8 map, 8/8 shuffled verify, silent null",
            "clock": report["clock"],
        },
        "unknownSemantics": [
            "send contract: whether the observed frames alone reproduce motor "
            "actuation outside the vendor app's own session is NOT established",
            "acknowledgement and sequence-number policy (seq byte) not decoded",
            "type 0x02 state-report V values 0x00-0x04: meanings unverified",
            "type 0x03 telemetry body, type 0x04/0x05 frames: unknown",
            "prop on/off state is not observable in this evidence; prop_toggle "
            "is a toggle and cannot serve as a known stop",
            "no stop semantics, no mode status, no error frames decoded",
        ],
        "supportedLiveCommands": [],
        "liveSender": {
            "supported": False,
            "reason": "no send contract, acknowledgement, state feedback or "
                       "prop-state semantics has been established; this slice "
                       "replays captures only",
        },
        "telemetry": {
            "livePropState": "unsupported", "liveSpeed": "unsupported",
            "liveHeading": "unsupported", "livePosition": "unsupported",
            "batteryOrStatusFrames": "present but not decoded",
        },
        "credentials": [],
        "deviceAddresses": [],
        "redaction": "no device addresses, names or credentials appear in this "
                     "profile; payloads shown are short protocol frames only",
    }


def main(argv=None, tshark_runner=None, expected_hashes=None,
         expected_tap_log_hash=None):
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--capture-dir", required=True)
    ap.add_argument("--tap-log", required=True)
    ap.add_argument("--out", required=True, help="verification-report.json path")
    ap.add_argument("--profile-out", required=True, help="protocol-profile.json path")
    ap.add_argument("--tshark", default="tshark")
    ap.add_argument("--tshark-timeout", type=int, default=120)
    args = ap.parse_args(argv)

    report, failures = verify(args.capture_dir, args.tap_log,
                              tshark=args.tshark,
                              tshark_timeout=args.tshark_timeout,
                              tshark_runner=tshark_runner,
                              expected_hashes=expected_hashes,
                              expected_tap_log_hash=expected_tap_log_hash)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2, sort_keys=True)
        fh.write("\n")
    profile = build_profile(report, report["captures"].get("map.btsnoop", {}))
    with open(args.profile_out, "w", encoding="utf-8") as fh:
        json.dump(profile, fh, indent=2, sort_keys=True)
        fh.write("\n")

    s = report["assertions"]
    print(f"result: {report['result']}")
    print(f"  map 8/8:        {s['mapRunMatched']}")
    print(f"  verify 8/8:     {s['verifyRunMatched']}")
    print(f"  null 0 mapped:  {s['nullZeroMappedEvents']}")
    print(f"  unmatched taps: {s['unmatchedTaps']}  "
          f"unexpected in windows: {s['unexpectedEventsInWindows']}")
    print(f"  tshark:         {report['tool']['tshark']} "
          f"(frames compared per run: {s['independentFramesComparedPerRun']})")
    print(f"  offset:         {report['clock']['residualOffsetSeconds']}s "
          f"({report['clock']['tapsCovered']}/{report['clock']['assertedButtonTaps']} taps)")
    print(f"  evidence unchanged: {s['evidenceUnchanged']}")
    if failures:
        print("\nFAIL detail:")
        for f in failures:
            print(f"  - {f}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

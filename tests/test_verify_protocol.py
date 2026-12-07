"""Synthetic-fixture tests for the offline verification CLI.

Fixtures (captures + tap log) are generated here from the protocol grammar
with synthetic timestamps and sequence bytes; nothing is copied from the
raw evidence.  The TShark runner is injected so the comparison logic is
tested deterministically; the real tool runs in the actual CLI invocation.
"""

import bisect
import datetime as dt
import hashlib
import json
import os
import shutil
import sys
import tempfile
import unittest
import unittest.mock

sys.path.insert(0, "tools")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ipilot_decode as d  # noqa: E402
import verify_protocol as vp  # noqa: E402
from test_ipilot_decode import snoop_bytes, h4_conn, button_record  # noqa: E402

BASE_US = 1_700_000_000_000_000
CODES = {label: code for code, label in d.MAPPED_CODES.items()}
TAP_ORDER = ["speed_up", "speed_down", "steer_left", "steer_right", "anchor",
             "speed_preset", "heading_n", "prop_toggle"]
VERIFY_ORDER = ["prop_toggle", "anchor", "steer_right", "speed_down", "heading_n",
                "speed_up", "steer_left", "speed_preset"]


def wall_iso(unix_us):
    return dt.datetime.fromtimestamp(unix_us / 1e6, dt.timezone.utc).isoformat()


def build_taps(offset_s, pre_run=True):
    """Tap log mirroring the real shape: map (with null), verify, drive-first."""
    taps = []
    t0 = BASE_US + 500_000_000  # session clock: conn at BASE, taps start later
    null_t = t0
    taps.append({"run": "map", "control": "null", "xy": [0, 0],
                 "wall": wall_iso(null_t + offset_s * 1e6)})
    for i, ctl in enumerate(TAP_ORDER):
        taps.append({"run": "map", "control": ctl, "xy": [1, i],
                     "wall": wall_iso(null_t + (i + 1) * 9_200_000 + offset_s * 1e6)})
    v0 = null_t + 90_000_000  # ~BASE+590s, inside only the verify capture
    for i, ctl in enumerate(VERIFY_ORDER):
        taps.append({"run": "verify", "control": ctl, "xy": [2, i],
                     "wall": wall_iso(v0 + i * 8_500_000 + offset_s * 1e6)})
    d0 = null_t - 480_000_000  # ~BASE+20s, after the conn record
    df = ["prop_toggle", "speed_up", "speed_up", "steer_left", "steer_right",
          "anchor", "speed_down", "prop_toggle"]
    for i, ctl in enumerate(df):
        taps.append({"run": "drive-first", "control": ctl, "xy": [3, i],
                     "wall": wall_iso(d0 + i * 3_300_000 + offset_s * 1e6)})
    return taps


def wall_us(wall):
    return int(dt.datetime.fromisoformat(wall).timestamp() * 1_000_000)


def sha256_of(path):
    with open(path, "rb") as fh:
        return hashlib.sha256(fh.read()).hexdigest()


def write_evidence(tmpdir, offset_s=14_400.0, pre_run=True, corrupt=None,
                    mutate_map=None, mutate_verify=None, mismatched=None,
                    extra_event=None, null_event=None, drop_event=None):
    """Write synthetic map/verify/ipilot captures + tap log.  Returns paths."""
    taps = build_taps(offset_s, pre_run=pre_run)
    events = []
    for tap in sorted(taps, key=lambda t: wall_us(t["wall"])):
        if tap["control"] == "null":
            continue
        if mismatched and tap["control"] == mismatched:
            # deliberately wrong code for this tap
            events.append((wall_us(tap["wall"]) - int(offset_s * 1e6) + 100_000,
                           0x44))
            continue
        if drop_event and tap["control"] == drop_event and tap["run"] == "map":
            continue
        events.append((wall_us(tap["wall"]) - int(offset_s * 1e6) + 120_000,
                       CODES[tap["control"]]))
    if extra_event:
        # an unexpected mapped code inside the first map tap window
        first_map = [t for t in taps if t["run"] == "map" and t["control"] != "null"][0]
        events.append((wall_us(first_map["wall"]) - int(offset_s * 1e6) + 900_000,
                       0x99))
    if null_event:
        null_tap = [t for t in taps if t["control"] == "null"][0]
        events.append((wall_us(null_tap["wall"]) - int(offset_s * 1e6) + 500_000,
                       0x55))
    events.sort()

    full_recs = [(BASE_US, 0, h4_conn(19))]
    if pre_run:
        full_recs.append(button_record(BASE_US + 1_500_000, 0x55))
    full_recs.append(button_record(BASE_US + 1_000_000, 0xF1))
    for us, code in events:
        if us > BASE_US + 580_000_000:  # verify-run events: map capture stops earlier
            continue
        full_recs.append(button_record(us, code, seq=0x02))
    map_recs = list(full_recs)
    if mutate_map:
        map_recs = mutate_map(map_recs)

    verify_recs = [(BASE_US, 0, h4_conn(19)), button_record(BASE_US + 1_000_000, 0xF1)]
    if pre_run:
        verify_recs.append(button_record(BASE_US + 1_500_000, 0x55))
    for us, code in events:
        verify_recs.append(button_record(us, code, seq=0x02))
    if mutate_verify:
        verify_recs = mutate_verify(verify_recs)

    idle_recs = [(BASE_US, 0, h4_conn(2)), button_record(BASE_US + 1_000_000, 0xF1)]

    os.makedirs(tmpdir, exist_ok=True)
    paths = {}
    blobs = {"map.btsnoop": snoop_bytes(map_recs),
             "verify.btsnoop": snoop_bytes(verify_recs),
             "ipilot.btsnoop": snoop_bytes(idle_recs)}
    if corrupt == "map.btsnoop":
        blobs["map.btsnoop"] = blobs["map.btsnoop"][:-3]  # truncated record
    for name, blob in blobs.items():
        path = os.path.join(tmpdir, name)
        with open(path, "wb") as fh:
            fh.write(blob)
        paths[name] = path
    tap_path = os.path.join(tmpdir, "tap_log.jsonl")
    with open(tap_path, "w") as fh:
        for tap in taps:
            fh.write(json.dumps(tap) + "\n")
    hashes = {name: hashlib.sha256(blob).hexdigest() for name, blob in blobs.items()}
    return tmpdir, tap_path, hashes


def fake_tshark_agree(paths):
    """Injected runner: rows derived by the same decoder (comparison logic
    test).  An undecodable file mirrors real tshark behaviour: the run
    fails, it never silently passes."""
    rows = {}
    for name, path in paths.items():
        try:
            with open(path, "rb") as fh:
                decoded = d.decode_capture(fh.read())
        except d.DecodeError:
            return "TShark (synthetic-test) 4.2.2", None
        rows[name] = vp.native_rows(decoded)
    return "TShark (synthetic-test) 4.2.2", rows


def fake_tshark_disagree(paths):
    version, rows = fake_tshark_agree(paths)
    if rows:
        first = sorted(rows)[0]
        rows[first] = [(f[0], f[1], f[2], f[3], f[4], f[5], "ff" + f[6][2:])
                       for f in rows[first]]
    return version, rows


class TestVerification(unittest.TestCase):
    def scratch_evidence(self):
        """Fresh synthetic fixture; returns (tmp, cap_dir, tap_path, hashes, tap_sha)."""
        tmp = tempfile.mkdtemp(prefix="wp00-")
        self.addCleanup(shutil.rmtree, tmp)
        cap_dir, tap_path, hashes = write_evidence(tmp)
        tap_sha = sha256_of(tap_path)
        return tmp, cap_dir, tap_path, hashes, tap_sha

    def run_verify(self, tap_mutate=None, pin_tap_log=False, **kwargs):
        """Fixture verify() with row-level tap-log mutation.

        The mutated log's own hash is injected as the expected pin override
        (a synthetic fixture, not the committed original), so a FAIL here
        comes from the semantic checks, not the hash pin.  pin_tap_log=True
        keeps the production pin instead.
        """
        tmp = tempfile.mkdtemp(prefix="wp00-")
        self.addCleanup(shutil.rmtree, tmp)
        cap_dir, tap_path, hashes = write_evidence(tmp, **kwargs)
        tap_sha = sha256_of(tap_path)
        if tap_mutate is not None:
            with open(tap_path, "r", encoding="utf-8") as fh:
                taps = [json.loads(line) for line in fh if line.strip()]
            tap_path = os.path.join(tmp, "tap_log_mutated.jsonl")
            with open(tap_path, "w", encoding="utf-8") as fh:
                for tap in tap_mutate(taps):
                    fh.write(json.dumps(tap) + "\n")
            tap_sha = sha256_of(tap_path)
        report, failures = vp.verify(
            cap_dir, tap_path, tshark_runner=fake_tshark_agree,
            expected_hashes=hashes,
            expected_tap_log_hash=None if pin_tap_log else tap_sha)
        return report, failures

    def test_full_pass_with_offset_and_accounting(self):
        report, failures = self.run_verify()
        self.assertEqual(failures, [])
        self.assertEqual(report["result"], "PASS")
        self.assertEqual(report["runs"]["map"]["summary"]["matched"], 8)
        self.assertEqual(report["runs"]["verify"]["summary"]["matched"], 8)
        self.assertEqual(report["runs"]["map"]["summary"]["nullMappedEvents"], 0)
        self.assertTrue(report["assertions"]["mapRunMatched"])
        self.assertTrue(report["assertions"]["verifyRunMatched"])
        self.assertTrue(report["assertions"]["nullZeroMappedEvents"])
        self.assertTrue(report["assertions"]["allMappedEventsAccounted"])
        # the offset is derived, and the pre-run event is accounted for
        self.assertAlmostEqual(report["clock"]["residualOffsetSeconds"],
                               14_400.012, delta=0.5)
        acc = report["eventAccounting"]["map.btsnoop"]
        self.assertEqual((acc["totalMapped"], acc["windowMatched"]), (17, 16))
        self.assertEqual(len(acc["outOfWindowPreRun"]), 1)

    def test_offset_is_derived_not_hardcoded(self):
        report, failures = self.run_verify(offset_s=5_400.0)
        self.assertEqual(failures, [])
        self.assertAlmostEqual(report["clock"]["residualOffsetSeconds"],
                               5_400.012, delta=0.5)

    def test_genuinely_bad_frame_fails(self):
        report, failures = self.run_verify(corrupt="map.btsnoop")
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(failures)
        self.assertIn("strict decode failed", failures[0])
        self.assertFalse(report["assertions"]["capturesWellFormed"])

    def test_deliberately_mismatched_tap_fails(self):
        report, failures = self.run_verify(mismatched="speed_up")
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("expected exactly 1 event 0x33" in f for f in failures))
        self.assertFalse(report["assertions"]["mapRunMatched"])
        self.assertEqual(report["runs"]["map"]["summary"]["failedTaps"], ["speed_up"])

    def test_unexpected_code_in_window_fails(self):
        report, failures = self.run_verify(extra_event=True)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("unexpected mapped codes" in f for f in failures))
        # the extra 0x99 lands inside the speed_up window, which the map run
        # is correlated against in BOTH the map and verify captures
        self.assertEqual(report["assertions"]["unexpectedEventsInWindows"], 2)

    def test_missing_event_fails(self):
        report, failures = self.run_verify(drop_event="speed_up")
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("clock offset derivation covers" in f
                            or "expected exactly 1 event" in f for f in failures))
        self.assertFalse(report["assertions"]["mapRunMatched"])

    def test_mapped_event_in_null_window_fails(self):
        report, failures = self.run_verify(null_event=True)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("null window contains" in f for f in failures))
        self.assertFalse(report["assertions"]["nullZeroMappedEvents"])

    def test_tshark_missing_is_inconclusive_fail(self):
        _, cap_dir, tap_path, hashes, tap_sha = self.scratch_evidence()
        report, failures = vp.verify(
            cap_dir, tap_path, tshark_runner=lambda p: (None, None),
            expected_hashes=hashes, expected_tap_log_hash=tap_sha)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("INCONCLUSIVE" in f for f in failures))

    def test_tshark_disagreement_fails(self):
        _, cap_dir, tap_path, hashes, tap_sha = self.scratch_evidence()
        report, failures = vp.verify(
            cap_dir, tap_path, tshark_runner=fake_tshark_disagree,
            expected_hashes=hashes, expected_tap_log_hash=tap_sha)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("disagrees with TShark" in f for f in failures))
        self.assertFalse(report["assertions"]["tsharkAgreesAllCaptures"])

    def test_evidence_hash_mismatch_fails(self):
        _, cap_dir, tap_path, hashes, tap_sha = self.scratch_evidence()
        hashes["map.btsnoop"] = "0" * 64
        report, failures = vp.verify(cap_dir, tap_path,
                                    tshark_runner=fake_tshark_agree,
                                    expected_hashes=hashes,
                                    expected_tap_log_hash=tap_sha)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("does not match the committed original" in f
                            for f in failures))

    def test_out_of_window_event_after_first_window_fails(self):
        def mutate(recs):
            # a mapped event between the drive-first and map runs, in order
            out = list(recs)
            bisect.insort(out, button_record(BASE_US + 250_000_000, 0x99))
            return out

        tmp = tempfile.mkdtemp(prefix="wp00-")
        self.addCleanup(shutil.rmtree, tmp)
        cap_dir, tap_path, hashes = write_evidence(tmp, mutate_map=mutate,
                                                    mutate_verify=mutate)
        tap_sha = sha256_of(tap_path)
        report, failures = vp.verify(cap_dir, tap_path,
                                     tshark_runner=fake_tshark_agree,
                                     expected_hashes=hashes,
                                     expected_tap_log_hash=tap_sha)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("unexplained" in f for f in failures))

    def test_cli_exit_codes_and_outputs(self):
        tmp = tempfile.mkdtemp(prefix="wp00-")
        self.addCleanup(shutil.rmtree, tmp)
        cap_dir, tap_path, hashes = write_evidence(tmp)
        tap_sha = sha256_of(tap_path)
        out = os.path.join(tmp, "verification-report.json")
        prof = os.path.join(tmp, "protocol-profile.json")
        argv = ["verify_protocol", "--capture-dir", cap_dir, "--tap-log", tap_path,
                "--out", out, "--profile-out", prof]
        with unittest.mock.patch.object(sys, "argv", argv):
            code = vp.main(tshark_runner=fake_tshark_agree,
                           expected_hashes=hashes,
                           expected_tap_log_hash=tap_sha)
        self.assertEqual(code, 0)
        report = json.load(open(out))
        self.assertEqual(report["result"], "PASS")
        profile = json.load(open(prof))
        self.assertFalse(profile["movementEnabled"])
        self.assertEqual(profile["supportedLiveCommands"], [])
        self.assertEqual(profile["deviceAddresses"], [])

        tmp2 = tempfile.mkdtemp(prefix="wp00-")
        self.addCleanup(shutil.rmtree, tmp2)
        cap_dir2, tap_path2, hashes2 = write_evidence(tmp2, mismatched="anchor")
        tap_sha2 = sha256_of(tap_path2)
        out2 = os.path.join(tmp2, "verification-report.json")
        prof2 = os.path.join(tmp2, "protocol-profile.json")
        argv2 = ["verify_protocol", "--capture-dir", cap_dir2, "--tap-log", tap_path2,
                 "--out", out2, "--profile-out", prof2]
        with unittest.mock.patch.object(sys, "argv", argv2):
            code = vp.main(tshark_runner=fake_tshark_agree,
                           expected_hashes=hashes2,
                           expected_tap_log_hash=tap_sha2)
        self.assertEqual(code, 1)
        self.assertEqual(json.load(open(out2))["result"], "FAIL")

    def test_cli_null_tap_removed_from_copy_fails(self):
        """Production CLI against a real copied tap log with the null row
        removed: exit nonzero, FAIL report, nonvacuous null assertion."""
        tmp = tempfile.mkdtemp(prefix="wp00-")
        self.addCleanup(shutil.rmtree, tmp)
        cap_dir, tap_path, hashes = write_evidence(tmp)
        # copy the tap log and drop the null row from the copy
        copied = os.path.join(tmp, "tap_log_no_null.jsonl")
        with open(tap_path, "r", encoding="utf-8") as fh:
            taps = [json.loads(line) for line in fh if line.strip()]
        with open(copied, "w", encoding="utf-8") as fh:
            for tap in taps:
                if not (tap["run"] == "map" and tap["control"] == "null"):
                    fh.write(json.dumps(tap) + "\n")
        copied_sha = sha256_of(copied)
        out = os.path.join(tmp, "verification-report.json")
        prof = os.path.join(tmp, "protocol-profile.json")
        argv = ["verify_protocol", "--capture-dir", cap_dir, "--tap-log", copied,
                "--out", out, "--profile-out", prof]
        with unittest.mock.patch.object(sys, "argv", argv):
            code = vp.main(tshark_runner=fake_tshark_agree,
                           expected_hashes=hashes,
                           expected_tap_log_hash=copied_sha)
        self.assertEqual(code, 1)
        report = json.load(open(out))
        self.assertEqual(report["result"], "FAIL")
        self.assertEqual(report["runs"]["map"]["summary"]["nullTaps"], 0)
        self.assertFalse(report["assertions"]["nullZeroMappedEvents"])
        self.assertTrue(any("expected exactly 1 null tap, found 0" in f
                            for f in report["failures"]))
        # the original fixture tap log still passes the pin
        report2, failures2 = vp.verify(cap_dir, tap_path,
                                       tshark_runner=fake_tshark_agree,
                                       expected_hashes=hashes,
                                       expected_tap_log_hash=sha256_of(tap_path))
        self.assertEqual(failures2, [])

    def test_duplicate_asserted_label_fails(self):
        def duplicate(taps):
            out = list(taps)
            for tap in taps:
                if tap["run"] == "map" and tap["control"] == "speed_up":
                    out.append(dict(tap))
            return out
        report, failures = self.run_verify(tap_mutate=duplicate)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("'speed_up' appears 2 times (expected exactly once)"
                            in f for f in failures))
        self.assertFalse(report["assertions"]["mapRunMatched"])

    def test_missing_asserted_label_fails(self):
        report, failures = self.run_verify(
            tap_mutate=lambda taps: [t for t in taps
                                    if not (t["run"] == "map"
                                            and t["control"] == "anchor")])
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("'anchor' missing (expected exactly once)" in f
                            for f in failures))

    def test_altered_tap_timestamp_fails(self):
        def shift(taps):
            out = []
            for tap in taps:
                tap = dict(tap)
                if tap["run"] == "map" and tap["control"] == "speed_up":
                    tap["wall"] = wall_iso(wall_us(tap["wall"]) + 300_000_000)
                out.append(tap)
            return out
        report, failures = self.run_verify(tap_mutate=shift)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("clock offset derivation covers 15 of 16" in f
                            for f in failures))
        self.assertFalse(report["assertions"]["mapRunMatched"])

    def test_altered_tap_control_fails(self):
        def rename(taps):
            out = []
            for tap in taps:
                tap = dict(tap)
                if tap["run"] == "map" and tap["control"] == "anchor":
                    tap["control"] = "heading_n"
                out.append(tap)
            return out
        report, failures = self.run_verify(tap_mutate=rename)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("'heading_n' appears 2 times (expected exactly once)"
                            in f for f in failures))
        self.assertTrue(any("'anchor' missing (expected exactly once)" in f
                            for f in failures))

    def test_malformed_tap_log_fails(self):
        _, cap_dir, tap_path, hashes, _tap_sha = self.scratch_evidence()
        bad = tap_path + ".bad"
        with open(tap_path, "r", encoding="utf-8") as fh:
            content = fh.read()
        with open(bad, "w", encoding="utf-8") as fh:
            fh.write(content + '{"run": "map", broken\n')
        bad_sha = sha256_of(bad)
        report, failures = vp.verify(cap_dir, bad, tshark_runner=fake_tshark_agree,
                                     expected_hashes=hashes,
                                     expected_tap_log_hash=bad_sha)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("malformed tap log" in f and "not valid JSON" in f
                            for f in failures))

    def test_whitespace_byte_change_fails_pin(self):
        """Captures stay valid; only the tap-log bytes change (whitespace),
        and the pin alone must force a FAIL."""
        _, cap_dir, tap_path, hashes, tap_sha = self.scratch_evidence()
        mutated = tap_path + ".ws"
        with open(tap_path, "rb") as fh:
            data = fh.read()
        with open(mutated, "wb") as fh:
            fh.write(data + b" \n")
        report, failures = vp.verify(cap_dir, mutated,
                                     tshark_runner=fake_tshark_agree,
                                     expected_hashes=hashes,
                                     expected_tap_log_hash=tap_sha)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("tap_log.jsonl: sha256" in f
                            and "does not match the pinned original" in f
                            for f in failures))
        self.assertFalse(report["evidence"]["hashesMatchCommittedOriginals"])

    def test_production_pin_not_bypassed_by_caller_path(self):
        """A production call (no tap-log override) with a caller-supplied
        tap-log path cannot silently pass: expected_hashes injection only
        overrides the capture pins, never the tap-log pin."""
        _, cap_dir, tap_path, hashes, _tap_sha = self.scratch_evidence()
        report, failures = vp.verify(cap_dir, tap_path,
                                     tshark_runner=fake_tshark_agree,
                                     expected_hashes=hashes)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any(f.startswith("tap_log.jsonl: sha256")
                            and "pinned original" in f for f in failures))
        self.assertEqual(report["evidence"]["expectedTapLogSha256"],
                         vp.EXPECTED_TAP_LOG_SHA256)

    def test_tap_log_pin_survives_hash_injection_of_captures_only(self):
        """expected_hashes with a 'tap_log.jsonl' key must not bypass the
        pin: the dict covers the three captures only."""
        _, cap_dir, tap_path, hashes, _tap_sha = self.scratch_evidence()
        injected = dict(hashes)
        injected["tap_log.jsonl"] = sha256_of(tap_path)
        report, failures = vp.verify(cap_dir, tap_path,
                                     tshark_runner=fake_tshark_agree,
                                     expected_hashes=injected)
        self.assertEqual(report["result"], "FAIL")
        self.assertTrue(any("does not match the pinned original" in f
                            for f in failures))

    @unittest.skipUnless(shutil.which("tshark"), "requires the real tshark")
    @unittest.skipUnless(all(os.path.exists(f"evidence/{n}.btsnoop") for n in ("ipilot", "map", "verify")),
                         "evidence/*.btsnoop are withheld from the public tree")
    def test_genuine_original_evidence_passes(self):
        """The four committed originals against the production defaults and
        real TShark: full PASS with the strengthened (nonvacuous) checks."""
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        cap_dir = os.path.join(root, "evidence")
        tap_log = os.path.join(cap_dir, "tap_log.jsonl")
        report, failures = vp.verify(cap_dir, tap_log)
        self.assertEqual(failures, [])
        self.assertEqual(report["result"], "PASS")
        self.assertEqual(report["evidence"]["expectedTapLogSha256"],
                         "0857517d0358a17cd0f3b17f2a5b3c5baeeaa0d937db2892ed4c9200dd43e55f")
        self.assertTrue(report["evidence"]["hashesMatchCommittedOriginals"])
        self.assertTrue(report["assertions"]["evidenceUnchanged"])
        summary = report["runs"]["map"]["summary"]
        self.assertEqual((summary["matched"], summary["expected"]), (8, 8))
        self.assertEqual(summary["nullTaps"], 1)
        self.assertEqual((summary["nullMappedEvents"],
                          summary["nullModifierEvents"]), (0, 0))
        self.assertTrue(report["assertions"]["nullZeroMappedEvents"])
        self.assertEqual(report["runs"]["verify"]["summary"]["matched"], 8)
        self.assertTrue(report["assertions"]["tsharkAgreesAllCaptures"])


if __name__ == "__main__":
    unittest.main()

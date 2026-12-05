# WP-00 — replay the existing i-Pilot captures without actuation

## Context and ground truth
PlotDeck v4's next implementation request is WP-00 and WP-01 (`docs/build/05-build-plan-and-tests.md`). Start with WP-00. The existing repository (`c9d40eebee52e4fac06125cc878473d31d857641`) contains only a research decoder, tap driver, protocol/safety prose and three immutable captures. Read `docs/build/03-bluetooth-and-control.md` and `docs/build/05-build-plan-and-tests.md` first. The existing `tools/ipilot_decode.py` reverses the H4 ACL incoming bit, shares an L2CAP fragment buffer across directions, does not track handle epochs or validate RFCOMM FCS/credits, and its timestamp prose says to match time-of-day only. Do not run `tools/ipilot_drive.py` (not even `--probe`), send motor data, pair/connect to a motor, turn Bluetooth on/off, or use ADB for protocol verification. Analyze files OFFLINE only.

Verified inputs (read-only): `evidence/map.btsnoop` SHA-256 `72f68e07a7a06bc83cade1a00f54df30e8a306bdfa4083315376a5e5a91db1f2` / 51,195 records; `evidence/verify.btsnoop` `b69e524996d632e7c3f0119c181f953d6579d01c605258316fc129c3c782a2fd` / 64,199 records; `evidence/ipilot.btsnoop` `fe760a0979b094e22fca211266d04ef48ae101e1296a9d14854e485f143978b0` / 5,788 records; `evidence/tap_log.jsonl` is labeled input, with 9 `map`, 8 `verify`, 8 separate `drive-first` records. All three files have H4 datalink 1002, version 1, zero dropped records/truncated records/trailing bytes by a bounded first-pass header scan. The archive's original hashes must be unchanged after this work.

Independent dissection is available locally: TShark 4.2.2. Its relevant fields are `frame.number`, `frame.time_epoch`, `hci_h4.direction` (0x00 Sent, 0x01 Rcvd), `btrfcomm.dlci`, `btrfcomm.len`, `btrfcomm.credits`, `btrfcomm.fcs`, `btspp.data`. `tshark -r evidence/map.btsnoop -Y btspp.data -T fields ...` produces 6,178 rows. Example frame 48031 is Sent, data `500108000115330000000000` near the labeled `speed_up` tap; frame 49601 is Sent, `500108000015550000000000` near `prop_toggle`; a null tap window contains only `...15f1...` routine polls. TShark strips the outer `dbff1901` envelope in `btspp.data`, so compare equivalent inner payload bytes and record offsets, not unlike layers. The standard snoop epoch correction produces the capture's date, but TShark wall time appears ~4h before the tap-log wall time (e.g. capture `13:34:44` UTC versus tap `13:34:44` EDT); derive and explain the residual clock offset from the actual captures/log instead of hard-coding or matching time-of-day alone.

## The change
1. Make the offline decoder strict and reproducible: validate magic/version/H4 datalink, original/included length bounds, cumulative drops, truncation and trailer; bad/incomplete input must fail visibly. Correct direction, timestamp normalization with an explicit measured residual offset, connection epoch and direction-qualified L2CAP reassembly, RFCOMM frame boundaries/FCS and P/F credits. Preserve raw record index/byte offset and connection epoch for provenance; do not leak device addresses into the redacted report.
2. Add a deterministic verification CLI reading the three captures and tap log, not touching any radio or device. Correlate defined non-overlapping tap windows for `map` and independent shuffled `verify`, eight exact expected button IDs in each run and zero mapped events for `map/null`. Account for ALL non-idle/non-modifier codes, multiplicity, and window boundaries; no cherry-picked match. Keep `drive-first` as historical data, not a third 8/8 test. Fail with nonzero exit and an explicit FAIL report on any mismatch, missing coverage, dropped/truncated record, malformed required frame, or independent TShark disagreement. If evidence contradicts the v4 spec, report that contradiction plainly and do not synthesize a PASS.
3. Compare native decoder result against TShark 4.2.2 for the relevant map/verify frames and a useful transport sample from all three captures; cite exact frame numbers, direction and payload comparison in a redacted machine report. TShark invocation must be read-only, bounded and use subprocess argv (no shell injection). If TShark missing, report INCONCLUSIVE/FAIL rather than declaring independent verification passed.
4. Export deterministic `docs/test-results/verification-report.json` and `docs/test-results/protocol-profile.json` with hashes, parser/TShark versions, per-tap expected/actual, event counts, provenance, residual clock treatment, explicit unknown send/ack/status/prop/stop semantics and `movementEnabled: false`. Add a short `docs/test-results/protocol-audit.md` distinguishing reproduced button identity from proven independent motor control. Correct source prose in `docs/protocol.md` and `README.md` where the established direction/epoch and driver-guard claims are false; do not assert unmeasured physical behavior or rewrite `docs/safety.md` in this slice.
5. Add synthetic tests for direction flags 0/1, clock conversion/offset, reconnect+handle reuse, interleaved opposite-direction fragments, malformed/truncated packets, FCS, credit-bearing UIH, multiple RFCOMM frames, stream splitting/coalescing, and strict map/verify/null correlation. Keep fixtures generated in tests, not copies of raw capture payloads. Use the smallest workable code, no production sender or hardcoded SDP channel.

## Files you MAY touch (exact allowlist)
- `tools/ipilot_decode.py`
- `tools/verify_protocol.py`
- `tests/test_ipilot_decode.py`
- `tests/test_verify_protocol.py`
- `docs/protocol.md`
- `docs/test-results/protocol-audit.md`
- `docs/test-results/verification-report.json`
- `docs/test-results/protocol-profile.json`
- `README.md`

Orchestration artifacts (`specs/*.md`, dispatch scripts) are explicitly exempt from the product file-set comparison but must not be rewritten by this build.

## Do NOT touch
- `evidence/*`, `tools/ipilot_drive.py`, `docs/safety.md`, `docs/build/*`, mobile code, config/lockfiles, other projects, or any file outside the allowlist. Keep raw addresses, identifying data and full capture payloads OUT of committed results. No motor actuation of any kind. No remote push/publication or paid resource. If a change beyond scope seems needed, STOP and report why; do not make it.

## Acceptance criteria (must actually run; an unrun check fails)
1. `sha256sum evidence/*.btsnoop evidence/tap_log.jsonl` before AND after execution — original capture hashes match the values above; tap-log hash does not change.
2. `python3 -m unittest discover -s tests -p 'test_*.py' -v` — exit 0; synthetic tests include both a genuinely bad frame and a deliberately mismatched tap that cause the verification function/CLI to FAIL.
3. `python3 tools/verify_protocol.py --capture-dir evidence --tap-log evidence/tap_log.jsonl --out docs/test-results/verification-report.json --profile-out docs/test-results/protocol-profile.json` — exit 0 ONLY on full evidence match. The report must programmatically assert map=8/8, verify=8/8, null=0 mapped, unmatched/unexpected=0, independently compared frames>0 in both runs, direction Sent for mapped frame, and raw evidence unchanged. If the observed data fails a criterion, exit nonzero and record actual results; don't weaken assertions.
4. `python3 -m json.tool docs/test-results/verification-report.json` and same for profile — exit 0; profile explicitly has NO supported live send/stop/prop telemetry and no credential/device address. Report no success based solely on an existing narrative or decoder self-report.
5. `git diff --name-only <phase-base>..HEAD` plus working-tree status — only allowlist and orchestration artifacts changed. No `adb shell input`, no raw wire sender, no private evidence copies.

## Verification you must run yourself before reporting
Run the five criteria above once on the final tree, report exact counts and TShark comparison frames. Limit TShark command duration (e.g. 120s per capture); do not hang repeatedly on a broken tool. A fail-closed result is an honest outcome, not permission to change source evidence. Treat `docs/test-results/verification-report.json` as a generated test result, not a hand-authored claim.

## Reporting
State which BT-A1–A5 were settled and which remain unresolved, exact map/verify/null results, independent tool/version, modified file set, test command totals, commit, and what you did NOT do. State `COMMITTED, NOT DEPLOYED` as information. Do not imply a validated sender, physical prop stop, iPhone access, powered test or chart app from this slice.

## Reference files
BUILD-RULES.md (the operator's local build rules; not part of this repository)

# Slice 2 — chart-pack tests in CI and one capability vocabulary

September 28, 2026. Branch `slice2-ci` from `main` `4ee875c`. Plan: [12 slice 2](../build/12-slice-plan-2026-09-28.md). No APK was built and no device was used; there is no APK hash for this slice.

## Built

- `.github/workflows/ci.yml` has a new `chartpack` job. It creates a fresh venv (`.venv-chartpack`), installs the pinned `tools/chartpack/requirements.txt` and runs `python -m unittest discover -s tools/chartpack/tests -p 'test_*.py'`. The venv is cached, keyed on runner OS, the exact Python version and the hash of `requirements.txt`. The tests use synthetic local fixtures only. No NOAA cells are downloaded. If a test fails, unittest exits non-zero and the job fails the PR.
- `apps/mobile/src/status/capability.ts` holds the six capability words from 09 §1 as a union type, the `isCapabilityStatus` type guard, a `parseCapabilityStatus` that throws on any other string, and `capabilityBadge` (a palette color token plus a weight). It also holds the Garmin and motor capability tables. `CapabilityStatusRow` in `src/ui/Blocks.tsx` renders a row. The word is always shown, so color never carries the status alone.
- Boat → Garmin and Boat → Motor render their capability rows from those tables. Other `LOCAL ONLY` strings (the build-mode label in `buildmode.ts`/`statusModel.ts`) describe the build profile, not a capability, so they were left unchanged.

### Word mapping (evidence-based, not automatic)

| Screen | Row | Before | After | Evidence |
|---|---|---|---|---|
| Garmin | Direct Wi-Fi discovery | NOT TESTED | NOT BUILT | Probe does not exist (12 slice 17; README WP-11) |
| Garmin | GPX file creation/import | LOCAL ONLY | IMPLEMENTED / FIXTURE-TESTED | `wp11-garmin-files.md`: unit tests only, no phone/plotter test |
| Garmin | Plotter round-trip → *Plotter round-trip comparator* | UNTESTED | IMPLEMENTED / FIXTURE-TESTED | `wp11-roundtrip-comparator.md`: comparator exists; the UHD2 round trip was never run, so the row now names the comparator it describes |
| Garmin | Live instruments | NOT CONNECTED | NOT BUILT | No NMEA 2000 feed or adapter exists |
| Garmin | Recorded sonar replay | NOT BUILT | NOT BUILT | unchanged |
| Garmin | Live sonar / side-scan | UNPROVEN | NOT BUILT | No stream established; D4 stays disabled |
| Garmin | Plotter control | NOT AVAILABLE | UNSUPPORTED | D5 is deliberately not offered |
| Motor | Motor command transport | (new row) | NOT BUILT | WP-05 gated by design |
| Motor | Android read-only diagnostic | (new row) | NATIVE BUILD PASSED | EAS Android build `a15f90f0` (`wp02-03-…` addendum). S22 session NOT RUN |
| Motor | Captured button-identity replay | (new row) | IMPLEMENTED / FIXTURE-TESTED | `test/motor.test.ts` against the WP-00 profile |

The iPhone inspector row was left off. Its Swift code has never been compiled (slice 20). The motor transport note now says the diagnostic module is in an EAS Android build. Before, it said the native build was untested, which contradicted `wp02-03`.

## Checks

| Command | Result |
|---|---|
| `npm ci` | PASS |
| `npm run typecheck` | PASS (exit 0) |
| `npm test` | PASS — 220 tests in 25 files (baseline 211 in 24; +9 in `capability.test.ts`) |
| `python3 -m venv … && pip install -r tools/chartpack/requirements.txt && python -m unittest discover -s tools/chartpack/tests -p 'test_*.py'` (local, Python 3.11.15) | PASS — 17 tests |
| Workflow YAML parses; jobs `checks`, `chartpack`, `android-native` | PASS |
| Hosted GitHub Actions run of the `chartpack` job | NOT RUN at authoring time (see the PR checks) |

### Mutation checks (each guard fails when removed)

| Mutation | Result |
|---|---|
| `isCapabilityStatus` accepts any string | 2 tests fail |
| `CapabilityStatus` widened to `string` | `tsc` fails: 3 unused `@ts-expect-error` (the `NOT TESTED`/`UNTESTED`/`LOCAL ONLY` compile-time assertions) |
| Hardcoded `value="UNTESTED"` row put back on the Garmin screen | 1 test fails |
| `verify.check_files` short-circuited to `return []` | chart-pack suite exits 1 (`FAILED (failures=2)`) |

## NOT RUN

- Hosted CI run (runs when the PR is opened).
- Native Android/iOS build of this change. No APK was built, so there is no hash.
- S22/iPhone rendering of the new capability rows, including day/night contrast of the badge colors on a device.
- iOS Swift compile.

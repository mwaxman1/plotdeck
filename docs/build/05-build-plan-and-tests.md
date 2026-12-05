# Build sequence, backlog and acceptance

Version 4.1 · Personal development plan · Current status is in the repository README and per-work-package reports; unrun gates stay NOT RUN

## 1. Deliver by working slices

No commercial budget, sales exercise or patent review is part of this plan. Use existing equipment. Do not promise a full-platform date before native transport and chart rendering are measured. The work packages below are dependency-ordered and can progress independently where noted; technical failure of one optional adapter does not block the entire app.

| Slice | User-visible outcome | Exit evidence |
| --- | --- | --- |
| A — foundation | Private S22/iPhone shell, offline persistence and clear simulator; corrected protocol fixtures; Android diagnostic connection | WP-00–03 reports; no live-motion claim |
| A+ — experience foundation | Chart-first visual system, compact prioritized status, real-device task flows and accessibility baseline | UX-0/1 evidence in 07; does not assert missing charts or motor control |
| B — fishing companion | One offline coastal planning region, multi-waypoint editor, catches/tracks/library, phone power, regional conditions and voice logging | WP-04/06/07/09; airplane-mode trip and restore test |
| C — manual motor | Native Android manual controls with verified outcomes and takeover; iPhone controls only if its transport passes | WP-05; operator-supervised physical record |
| D — live friends/files | Two phones privately share real positions/marks; Garmin waypoint/route round trip | WP-08/11; privacy/offline behavior and plotter verification |
| E — supervised routes | Reviewed three-point low-speed route, pause/off, remote override and tested faults | WP-10; sensing and independent-failure prerequisites pass |
| F — deeper boat integration | Actual optional instruments/energy, recorded sonar and selected larger crew tests | WP-09/12/13; each capability independently enabled |

Slices B and D do not need a working motor transport. Slice C need not wait for optional Garmin hardware. D4 live sonar, plotter-hosted UI, public community, group voice chat and long-range offline mesh are separate experiments, not hidden commitments in the first build.

## 2. Implementation work packages

### WP-00 — preserve and reproduce protocol evidence

Dependencies: existing repo only. Inputs: commit-pinned tools, map/verify/idle captures and tap log. Deliver immutable hashes, corrected direction/timestamp/framing tests, independent dissection comparison and machine-readable per-tap correlation report. Resolve BT-A1–A5 from document 03. Do not run the tap driver or request new captures unless the offline evidence is insufficient for a named question.

Done: eight map and eight verify labels reproduce, null result is reported, unexpected events are explained, frame direction is established and unresolved send/status fields remain explicit. A mismatch fails the report; it is not averaged away. First investigation time-box: two focused working sessions, then report a concrete remaining question rather than silently treating the map as a sender implementation.

### WP-01 — scaffold native-capable Expo foundation

Dependencies: none beyond build access. Add workspace, strict TypeScript, Router shell, local profile/settings, SQLite migration runner, fake transport and status strip. Add EAS `development`, `preview-sim` and separately controlled `preview-live` profiles with visible environment labels. Keep credentials out of source; confirm existing signing/build access before remote builds that incur costs or accept terms.

Done: real S22 install/restart, iPhone smoke build when an actual device/signing path is available, unit test CI and crash-safe save/reopen. Lack of an iPhone does not pass iOS tests; mark them pending. No actuator code in the initial shell. Requirements FND-01–05 and initial OPS-01–05.

Current implementation is emulator-verified, not physically qualified. Do not infer the remaining S22/iPhone gates passed from the completed code or 133 mobile tests.

### WP-UX — visual system and on-water usability (cross-cutting)

Dependencies: WP-01/04 first slice for a real interface to evaluate. Begin UX-0 immediately while WP-02/03 device transport research proceeds. Use [07](07-visual-and-ux-quality.md) as the screen/state/component contract and [08](08-review-and-retarget-2026-09-25.md) as the review register. First refine Chart/route, Trips/catch and status/Boat; then apply the gate to Weather, Crew, Voice, Garmin and Motor as each exists. Do not visually soften unknown/stale/unsafe states to achieve a cleaner screenshot.

Done: S22 and iPhone rendered screenshots for day/night, full task walkthroughs, chart viewport measurement, screen-reader/large-text tests, daylight/dusk readability, recoverable interruption/error states and retest of all high-severity findings. The UX report states what was run and what remains pending; emulator-only review is not a device pass. Requirements FND-02/03/06/07 and UX-related portions of every enabled domain.

### WP-02 — Android RFCOMM diagnostics and semantic adapter

Dependencies: WP-00 for payload interpretation; WP-01 for mobile integration. Implement native connection/service owner, exact-device selection, discovery cancellation, cancellable blocking I/O, stream assembly and versioned profile. Session starts non-actuating. Report actual SDP choice, pairing/security, reconnect and incoming stream behavior; do not send arbitrary bytes to discover meanings.

Done: repeatable selected-device connection/teardown and original-frame fixtures correctly parsed despite arbitrary socket chunk boundaries. Profile documents initialization/keepalive/sequence and which fields are not established. Requirements MTR-01/02/04 and T-PRO. This is still not a powered-control pass.

### WP-03 — early iPhone transport result

Dependencies: WP-01; findings from WP-00. Create minimal Swift capability inspection for supported Core Bluetooth/External Accessory paths. Record actual exposed services/protocols, iPhone/iOS and tested session behavior. No fabricated SPP bridge through a BLE library.

Done: one of three written outcomes—direct transport demonstrated; motor access unsupported/pending while app features work; or separately scoped local gateway candidate. Limit initial access investigation to two device sessions, then choose a result rather than postponing the rest. Extend only for a specific new lead. No purchase is automatic.

### WP-04 — offline charts, routes and fishing data

Dependencies: WP-01 and a named coastal region for a real chart pack (OBX/NE-NC is selected). Implement chart pipeline/manifest, object inspection, coverage/scale/datum UI, offline pack lifecycle, map layers, route editor, track recorder, catch/effort library, GPX import/export and local backup. Keep synthetic fixtures explicitly labeled; they are not chart coverage.

Done: planned three-point route survives restart; six-stop trip can be edited/reversed with undo; airplane-mode chart inspection/search/catch/track works; corrupt/partial pack stays unready; original observations preserved. Requirements MAP-01–08, RTE-01–08 excluding live execution, FSH-01–06, OPS-01/03.

Current first slice already implements the offline plotting sheet, route drafts/revisions, trips/catches, marks/tracks, library and GPX on an Android emulator. It does not include a regional chart pack or the remaining items listed in `docs/test-results/wp04-offline-fishing.md`. Retarget the next WP-04 pass to source/coverage/datum-visible coastal chart data and the highest-value route UX before optional media or background recording.

### WP-05 — supervised native manual motor controls

Dependencies: WP-00/02 and exact physical setup reviewed by operator. Complete profile transaction semantics, independent state observation, bounded steering, speed increments, prop desired-state handling where possible, mode conflict handling, stop, takeover and fault UI. Resolve driver/safety issues BT-A6/7 if historical capture tooling is reused; otherwise leave it unused.

Done: each enabled action has observed initial/final state, release/off behavior and interruption evidence. Remote preemption prevents app reassertion. Unknown prop state never produces a toggle-based stop. A failed safe-off or state-feedback test disables affected controls/automation rather than labeling a write successful. Requirements MTR-01–07 and safety-related OPS. Never call a simulator pass a motor pass.

### WP-06 — regional weather and tides

Dependencies: WP-04 region and storage. Implement NWS/CO-OPS adapters, product clocks, station selection/datum/bin, offline snapshots, alerts/revisions and timeline. Add radar/lightning only after a real provider is selected; missing variables remain unavailable.

Done: live and cached regional examples, cancelled/expired alerts, failed refresh warning, timezone/DST and different datum fixtures; no false all-clear or high-tide/slack conflation. Requirements WEA-01–06 and MAP-08.

### WP-07 — local voice workflow

Dependencies: WP-01/04; WP-05 before real motion intents. Begin push-to-talk for mark/catch/status, local grammar and TTS. Add confirmed sharing, then explicitly armed motion intents. Foreground hands-free/wake support is a measured extension, not the first blocking dependency.

Done: offline capability detection, realistic wind/noise corpus, negation/ambiguity/confirmation-expiry tests, headset/call interruption and TTS feedback isolation. No raw voice upload without opt-in. Requirements VOC-01–07. A device without qualified on-device recognition retains touch/text and an honest unavailable label.

### WP-08 — private sync and live crew

Dependencies: WP-01/04; user-authorized identity/service setup and consenting test participants. Implement a TypeScript API/auth service (PD-D15), local outbox/idempotency, immutable share snapshots, permission/precision transforms, session/membership/publisher grants, WebSocket presence and expiry. Keep the versioned contract in `packages/sync-contract`, shared with the Expo client. Start with two phones; use synthetic publishers for capacity testing.

Done: two phones show real authorized fresh/stale positions, exchange a mark, revoke publishing and recover from offline without backfilling a precise trail. Unauthorized identity/object access, leaked invite, added member, pending fanout and expired-session outbox tests pass. Requirements CRE-01–08, OPS-01/03/04 and RTE-08.

### WP-09 — power and optional instruments

Dependencies: WP-01 for phone energy; actual hardware/source only for boat telemetry. Implement phone battery/thermal/drain range, conservative workload profiles, bank configuration and source registry. Add read-only Signal K/BMS adapter against simulator fixtures first; real adapter only with an approved installed source.

Done: phone charge/discharge/unknown/thermal scenarios and eight-hour measurement. Actual boat readings reconcile with the monitor, units/offsets and stale transitions; missing hardware stays unavailable. Requirements PWR-01–05, DEV-03 and OPS-02. No gateway/monitor purchase to complete phone-only work.

### WP-10 — supervised multi-waypoint engine

Dependencies: WP-04/05, measured position/heading, manual takeover and independent failure behavior. Implement native-owned route authority, fixed revisions, geodesic joining/cross-track/arrival, bounded guidance, mode transitions, final action and journal. First use recorded/synthetic position streams; only then a short three-point supervised trial in an appropriate clear area.

Done: all navigation fault scenarios below pass; actual waypoint approach remains within the measured envelope; stop/override always preempts; no resume after fault; app/radio loss has an acceptable independently observed outcome. Requirements MTR-08 and execution portions of RTE-02–04/07. If sensing or independent expiry is absent, deliver simulator/advisory navigation and report the specific missing capability, not an automated route claim.

### WP-11 — Garmin file integration

Dependencies: WP-04 GPX, user access to the plotter and backup. Implement share/import preview and loss report; test supported ActiveCaptain/card workflow on the exact unit. Do not overwrite its existing data or update firmware merely for this test.

Done: one waypoint, three-point route and track round-trip with coordinate/order comparison and confirmed merge; Android/iPhone convenience handoffs tested separately. Requirements DEV-01/02/06. Transferring a route does not cause Garmin to steer the Minn Kota.

### WP-12 — recording replay and bounded live-sonar research

Dependencies: WP-04/11; representative owned recording. Desktop PINGVerter spike -> validated indexed bundle -> phone chart/waterfall viewer and annotations. Validate channel/timing/range against the actual recording display.

Done: one real sample yields correctly labeled recorded playback or a precise unsupported-format report. Requirements DEV-04. For DEV-05, first spend at most two focused interface research sessions identifying an actual live-stream path; without one, keep the adapter disabled and continue recorded playback. Additional work needs a specific testable lead; no invented stream or indefinite blocker.

### WP-13 — integrated reliability and private trial build

Dependencies: whichever capabilities are being shipped in that build. Exercise all enabled components together: chart pan, voice, phone/boat feeds, motor state and crew connection. Run migration/backup, importer bounds, privacy, screen rotation/lock, process death, radio loss and long-session tests. Review dependencies and produce a reproducible EAS build plus a capability/test report.

Done: enabled feature requirements and the relevant WP-UX gates have passing real-device results; pending capabilities are visibly disabled; installation/rollback instructions and actual known limits accompany the private build. This is personal trial readiness, not commercial certification. Requirements OPS-01–05, FND-06/07 and all enabled-domain regressions.

## 3. Traceability matrix

| Test family | Requirements | Work packages | Essential acceptance |
| --- | --- | --- | --- |
| T-FND | FND-01–07 | WP-01/UX/13 | S22/iPhone UI, local-only launch, permission denial, restart recovery, simulator labeling, visual/task/accessibility gates |
| T-MAP | MAP-01–08 | WP-04/06/13 | Regional fixture objects, offline cold start, scale/datum/unit, corrupt pack/rollback, uncertainty |
| T-RTE | RTE-01–08 | WP-04/08/10/13 | Ordered immutable routes, imports/conflicts, geometry edge cases, joining/arrival, no remote mutation |
| T-PRO | BT-A1–A7; MTR-01/02/04 | WP-00/02/03/05 | Correct capture direction/epoch/framing and reproducible mapping; safe driver separation; real OS transport |
| T-MTR | MTR-01–08 | WP-02/03/05/10/13 | Physical outcomes, ambiguous/toggle handling, expiry/release, takeover, failure and no automatic resume |
| T-FSH | FSH-01–06 | WP-04/13 | Request-time capture, zero-catch effort, media privacy, search/export, backup/restore |
| T-WEA | WEA-01–06 | WP-06/13 | Provider coverage, product clocks, datum/station, alert revisions/offline/no-data |
| T-VOC | VOC-01–07 | WP-07/13 | Offline/noisy speech, ambiguity/negation, time-bound confirmation, interruption/TTS isolation |
| T-PWR | PWR-01–05 | WP-09/13 | Measured phone drain, thermal/load, separate banks, unknown values, SOC provenance and reserve behavior |
| T-CRE | CRE-01–08 | WP-08/13 | Consent/ACL/expiry/revocation, freshness, reconnect, exact-location leaks, no authority escalation |
| T-DEV | DEV-01–06 | WP-09/11/12/13 | Exact-model file round-trip, real instrument source, recorded channels, unavailable live capability |
| T-OPS | OPS-01–05 | WP-01/04/08/13 | Crash/migration/restore, overload, malformed imports, redaction, signed private build/rollback |

## 4. Required fault scenarios

### Protocol and control

Wrong device, reused HCI handle in offline evidence, secure pairing rejection, busy vendor connection, split/coalesced socket frames, malformed lengths, sequence rollover, missing acknowledgement, duplicate/non-idempotent input, stale status, prop unknown, mode conflict, release write lost, remote takeover, reconnect and output queue congestion. Disconnect/stop failures must remain visible; no success derived solely from local API return.

### Navigation

Coincident points, reversed route, date-line crossing, wrong units, very short adjacent legs, GNSS jump, stale fix, course undefined at rest, magnetic/true mismatch, heading source change, overshoot, strong current, out-of-corridor approach, mid-route edit/share/import, app lock/call/background, process kill, thermal pressure, low phone battery, motor radio loss and physical remote override. Start with simulation and only use a reviewed physical fault-test procedure; do not improvise dangerous failure injection underway.

### Data, privacy and networking

Internet disappears independently of local motor Bluetooth; plotter Wi-Fi lacks internet; weather provider times out; duplicate outbox submits; route conflict; expired invite; viewer tries publishing; revoked member with an open socket; newly added member receiving older grants; future/frozen/reordered GPS timestamps; offline pause; precise EXIF/catch/course leaking approximate location; untrusted text trying to trigger voice control; full disk; interrupted chart install; broken database migration; denied microphone/location/Bluetooth.

### Performance and endurance

Measure on real S22 and selected iPhone, with OS/build/ambient conditions recorded. Fixtures: one regional offline pack, 100 saved routes of up to 100 points, 10,000 marks/catches, 100,000-point track rendered with a display-only simplification, voice plus two-phone sharing. Later load test 20 crew participants/10 synthetic publishing boats. These are test targets, not performance claims.

Run an eight-hour session with measured drain and thermal trends. Preserve raw track observations while drawing simplified geometry. Measure local stop dispatch separately from radio acknowledgement and physical response; no blended percentile that hides a slow motor stop. Optional media/sonar load must not cause unbounded command backlog.

## 5. Test record and readiness rules

Every result contains: test ID, requirement IDs, repo/build/profile hash, phones/OS, motor/plotter/monitor firmware, data source versions, setup and operator, input sequence, expected/observed outcome, timing definitions, raw evidence references, privacy treatment and PASS/FAIL/INCONCLUSIVE/NOT RUN. Record manual physical observations separately from software logs. The reviewer must be able to reproduce an offline result without access to the boat.

Do not change NOT RUN to PASS because an upstream project supports a feature. Do not generalize S22 success to iPhone or one firmware to another. A simulator is always identified in the result. Chart/data source revisions and SDK upgrades invalidate the relevant tests, not the entire app by default.

Before a powered session: operator present, exact motor/setup known, manufacturer-appropriate operating conditions, people clear, independent shutdown available, planned small action and postcondition recorded. Do not run dry on the strength of the repo's “prop clear” wording. End with physically/telemetrically confirmed prop-off as appropriate; screen images alone are not proof of an independent fail-safe.

## 6. Decisions and next build handoff

No further high-level product discovery is needed to start WP-00/01. Collect firmware versions and first iPhone details alongside actual tests; select a coastal region before creating the real pack. Ask for a specific service/hardware approval only when its work package needs it. Keep optional cloud and device spending itemized; no commercial budget is carried over.

**Current handoff:** WP-00 is audited and WP-01/04 have emulator-tested foundations. The OBX/NE-NC region is selected. Use [09](09-full-feature-implementation.md) for the remaining software build streams and the deferred physical-device gates. Do not enable movement or run `ipilot_drive.py` as part of setup/CI. Advance to WP-05 physical qualification only after the send contract and Android diagnostic connection are demonstrated with the operator. This document does not itself authorize paid resources or unsupervised physical tests.


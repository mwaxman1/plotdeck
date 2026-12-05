# Full-feature implementation contract and device gate

September 25, 2026 · Personal, noncommercial build · Applies to the current PlotDeck Expo app (draft PR #2 was closed, superseded by merged PR #5)

> Status addendum, 2026-09-27: This document is the work contract, and its
> “Current evidence at this handoff” paragraph is historical. WP-04b's NOAA
> OBX/NE-NC chart-pack pipeline and in-app installer are now on `main` (generated
> tiles are not in a fresh clone). Integration PR #5 combines draft PR #2 with
> that chart work and adds a foreground advisory route screen, first OBX
> NWS/CO-OPS conditions screen, and an on-device-only speech/confirmation
> slice. None of these changes qualifies live motor control, Garmin data or
> sonar, or replaces the S22/iPhone/UHD2 device gates. The README and dated
> `docs/test-results/` reports carry the latest exact status.
>
> Status addendum, 2026-09-28: Android EAS `preview-sim` build `a15f90f0`
> (source `e57ea56`) SUCCEEDED, so the Android app, including the read-only
> motor diagnostic and speech modules, is `NATIVE BUILD PASSED`; it is not
> `DEVICE-TESTED`. No iOS build exists (local Apple signing required), so the
> Swift inspector is uncompiled. Not built: library backup/restore, weather
> station picker/currents, Garmin D0 discovery probe, crew sync server and
> client, sonar, command arbiter, supervised route engine, motor send path.
> The chart-pack Python tests are not run in CI. Remaining work, in mergeable
> order, is [12](12-slice-plan-2026-09-28.md).

This is the execution contract for the *remaining* product, not a claim that it is implemented. Read it with [01](01-product-and-experience.md) (requirements), [02](02-architecture-and-data.md) (data and authority), [03](03-bluetooth-and-control.md) (motor), [04](04-data-and-device-integrations.md) (sources/adapters), [05](05-build-plan-and-tests.md) (test families), and [07](07-visual-and-ux-quality.md) (experience gates). The exact OBX chart-pack and local-voice work orders are `specs/wp04b-obx-chart-pack.md` and `specs/wp07-local-voice.md` on `main`. If those documents disagree with this handoff, preserve the more conservative safety/data claim and record a decision before changing code.

## 1. Decision and evidence boundary

Build all software streams now, including hardware-facing native modules, Garmin adapters and a supervised-route engine. **Physical tests on the S22/motor, iPhone and UHD2/GT56 are deferred until the equipment is available; implementation is not deferred.** A module that compiles against a fixture is *implemented but unqualified*, not connected, safe or supported on the actual device. A command or live-sonar interface whose semantics cannot be derived from existing evidence stays fail-closed; do not fill unknown fields with guessed values to satisfy a schedule. A failed/unsupported device result must leave the independent fishing companion usable.

Current evidence at this handoff: the eight i-Pilot button identities are reproduced offline, but there is no independent session/send/acknowledgement/prop-off contract. The app has an emulator-tested offline route/trip/catch/mark foundation and draft PR #2 adds UI, selected GPX exchange, typed catch/spot/status commands and honest phone battery display. Read-only native diagnostic source has since been added; its targeted Android Kotlin module compile passes CI, but the full EAS app build and physical connection remain unverified. It cannot send commands. A pure advisory multi-waypoint engine now has fixture tests but no screen integration or live authority. No actual OBX chart pack, speech recognizer, weather feed, crew service, qualified motor command transport, real UHD2 round-trip or native S22/iPhone acceptance result is established. PR #2 is a draft, not a release. The Outer Banks / NE North Carolina pilot region has been selected; older notes saying a region is needed are historical.

Use these status words consistently in UI, README and reports: `NOT BUILT`, `IMPLEMENTED / FIXTURE-TESTED`, `NATIVE BUILD PASSED`, `DEVICE-TESTED`, `PHYSICALLY QUALIFIED`, `UNSUPPORTED`. Do not map one to another automatically. Every external capability has a per-device/profile evidence record, version, last test date and explicit unknown/failure state.

## 2. Product and architecture invariants

- Keep Expo/React Native, Expo Router, TypeScript strict mode and EAS `development`, `preview-sim`, `preview-live`. Kotlin owns Android Bluetooth/session/recovery; Swift owns iOS capability/session code; TypeScript is the default for the optional sync/crew API, sharing `packages/sync-contract` with the phone (PD-D15). A shared Rust mobile core is optional only when a measured duplication problem justifies it. The JS thread never owns a motor safety timer or arbitrary wire bytes.
- Local SQLite is the source of truth for routes, catches, marks, trips and drafts. Cloud identity is optional. Network loss cannot destroy edits or block a trip. Persist immutable route revisions and original capture time/position; sync conflicts fork geometry into reviewable drafts.
- No server, friend, GPX import, chart feature, weather bulletin or conversational assistant can arm, steer, change an active route or send motor bytes. There is no remote motor endpoint. Simulation and live authority are mutually exclusive and visibly distinct.
- Unknown chart depth/datum, forecast, position, instrument, battery, prop state and sonar channel remain unknown. Derived clearance/runtime/safety assertions are disabled when inputs lack compatible references or freshness. The phone is not a certified primary navigation display.
- Apply one UX system across Chart, Trips, Library, Crew and Boat: map-first hierarchy, one primary action per screen, readable day/night states, large targets, persistent high-priority safety/freshness cues, explicit offline/stale/permission-denied/recovery states. Retain the five-tab route contract until task testing justifies a migration.
- In EAS preview builds, simulation and live labels are unmissable. No OTA update or JS reload may alter an active motor policy. Signing secrets, raw Bluetooth captures, precise crew locations and real audio do not enter source control or default diagnostics.

## 3. Software work streams (build now; qualification as stated)

The work streams below are independently shippable behind capability gates. Each has a code deliverable, automated checks and a separate real-device gate. Passing automated checks alone never closes the device gate.

### A. Delivery, design system and quality automation — WP-01/UX/13

Implement a GitHub PR check running clean install, strict typecheck, mobile unit tests, protocol-tool tests and Android/iOS JavaScript exports; add separate native Android and iOS build checks when runners/signing are available. Pin tool versions and retain test artifacts without private evidence. EAS profiles must build internal-installable artifacts with reproducible build/profile/source identifiers, rollback/install notes and a capability report. A local Gradle APK remains a developer option, not a replacement for EAS.

Complete UX-0/1/2 for every enabled feature: shared spacing/type/color/elevation/icon tokens; component states for loading, unavailable, stale, failed and simulated; compact status rail with one-tap detail; high-fidelity Chart/route, active trip/catch and Boat/status flows; then Weather, Crew, Voice, Garmin and Motor. Build screenshots/story fixtures for every state without fabricated real data. Test narrow/landscape layout, keyboard, long names, 200% text, focus order, day/night contrast and interruption recovery. Physical S22/iPhone daylight, screen-reader and wet/glove-proxy tests remain the acceptance gate.

### B. Coastal charts, route planning and fishing library — WP-04/04b

Execute the OBX chart-pack spec against original NOAA ENC cells and complete update chains. Produce a provenance-preserving extraction/index, MapLibre tiles/style, verified manifest, offline installer, rollback, coverage/edition/scale/datum UI and inspectable aids/dangers/depths. No inferred chart facts, no bulk OSM tiles, no certification claim. An incomplete pack leaves the existing honest blank-sheet state. Validate source licenses/attribution for this personal build and document any limitation; do not substitute a convenience GIS layer as an official chart.

Finish layer toggles; course-up/north-up/recenter; measurement, range rings and coordinate-entry preview; route insertion/reorder/reverse/undo/duplicate/folders/tags; immutable revisions and advisory leg status; selected GPX imports/exports with field-loss reports. Add route-corridor *screening* only where coverage/datum/quality permit it, labeling unchecked legs. Preserve raw track fixes separately from display simplification. Add local backup/restore, user-owned media with private originals and sanitized shared copies, offline trip replay and searchable catches/marks. Background tracking is separately permissioned and measured; never claim it from foreground-only recording.

Automated gates: chart update-chain gap, hash corruption, install interruption/rollback, no-pack and region-edge states, datum mismatch, route geometry edge cases, 100-point limit, GPX malformed/oversized/duplicate cases, migration/restore, catch-time immutability, EXIF removal and large-track rendering fixtures. Device gate: cold airplane-mode chart/object/search/catch/route trip on both phones, with real pack integrity and outdoor readability.

### C. Weather, tides and alerts — WP-06

Implement source adapters for applicable NWS marine products/alerts and NOAA CO-OPS water-level/tide/current products, then a regional timeline, station picker, cached trip window and optional chart overlays. Every value carries provider, product, issue/valid/observed/retrieved clocks, coverage, units, direction convention and datum/station/bin as applicable. Do not equate a high tide with slack current or no alert response with all-clear. A cached value ages independently of connectivity; canceled/expired alerts are explicit. A proposed departure window is advice only and cannot start propulsion. Radar/lightning are disabled until a real provider/latency contract is selected.

Automated gates: provider fixtures with missing fields, DST/time zones, station distance, datum mismatch, offline cache, stale and cancellation sequences, response-size/rate limits, no-data UI and no motor-intent dependency. Device gate: regional live/cached examples compared with original source products on both phones.

### D. Local voice and hands-free — WP-07

Extend the existing typed-command grammar into a native on-device speech adapter, explicit push-to-talk/listening lifecycle, parse-preview/one-tap confirm for catches/notes/spots, optional local TTS and a headset fallback. The exact native recognizer/model, offline language availability and audio interruption behavior are device-discovery results. If on-device speech cannot be guaranteed, leave microphone capture unavailable and keep the typed/touch workflow; do not silently upload audio. Ordinary text, TTS echo, quoted speech, negation and stale confirmation cannot execute an action. Motion voice intents are coded behind the same native authority/capability gate as touch, and cannot activate before WP-05 qualification. A stop utterance is not an independent emergency stop.

Automated gates: parser corpus with ambiguity/corrections/noise, request-time capture, confirmation expiry and argument hash, voice disable/deletion, no-network voice-path test, TTS echo guard and interruption state tests. Device gate: offline recognizer, wind/engine/headset, speaker/TTS, call/lock and microphone-permission tests on both phones.

### E. Phone/boat power and optional numeric instruments — WP-09

Complete phone level/charge/low-power/thermal adapter and a measured drain-window runtime *range* with invalidation when workload, charging or temperature changes. Conservation throttles optional rendering/media/network work before essential status/recovery. Model trolling/house/start banks independently with chemistry/capacity/source/freshness and explicit `unavailable` when no transmitting monitor exists. Implement a read-only Signal K adapter against typed fixtures; never claim actual boat telemetry from the current power+GT56 installation. No charger/BMS/relay writes.

Automated gates: OS `-1`/unknown, zero/near-zero drain, charge transition, thermal and stale values, unit conversion, source changes, chemistry mismatch and reserve-alert hysteresis. Device gate: S22/iPhone eight-hour measured drain/thermal session; optional boat feeds only after a real installed source is identified and calibrated.

### F. Private sync and live friends — WP-08

Implement a TypeScript HTTP/WebSocket API with versioned schemas, migrations, PostgreSQL/PostGIS durable entities, private object storage for opt-in media and authenticated optional accounts. A local two-client developer fixture may precede the production identity/provider choice; it is never labeled a production security pass. The mobile outbox uses idempotent operations, tombstones, conflict review and bounded retries. Invitations, memberships, publisher grants, exact/approximate/delayed precision, category-specific shares and session expiry are separate explicit consent decisions. Joining never publishes. Approximation/delay occurs before upload, and EXIF/related fields cannot reveal hidden coordinates. Recipient authorization is rechecked on delivery; revoke stops future delivery but cannot recall screenshots/exports. Current positions are ephemeral, age-labeled and not replayed as a trail after reconnect.

Implement live boat markers, selected mark/catch/immutable-route shares, check-ins and rendezvous proposals with pending/delivered/acknowledged states. No friend or backend role can control the motor. Use two test clients and synthetic publishers before real invitees. Automated gates: cross-user IDOR, expired/leaked invite, viewer publishing, new-member historical access, revoke with open socket, offline pause/reconnect, idempotent outbox, location precision leakage, TTL deletion and load/backpressure. Device gate: two consenting phones and real location freshness/expiry/revocation; internet is required for separated boats.

### G. Garmin and sonar capability ladder — WP-11/12

Make D0 direct Wi-Fi discovery the first Garmin hardware experiment: a user-initiated, local, read-only phone probe with separate status for network association, plotter reachability, decoded data and decoded live sonar. Build the diagnostic and fixture contracts without inventing an endpoint; exact-device connection remains unqualified until the UHD2 and phone are together. Complete D1 file workflow in PlotDeck as an **optional fallback**: selected saved mark/revision/track GPX, reviewed merge/import, duplicate and metadata-loss report, a plotter backup checklist and independent capability badges. Build synthetic exact-shape fixtures and a comparison tool for waypoint names/order/coordinates. The owner need not export or download Garmin files to try D0; a share-sheet opening is not an import result.

Define read-only D2 source registry/Signal K adapter with no fabricated NMEA 2000 feed. Implement D3 recorded-sonar *bundle schema*, bounded importer, channel/time/position index, chart+waterfall viewer and annotation model against labeled synthetic fixtures; evaluate PINGVerter only on a user-owned recording before declaring any GT56 channel decoded. D4 live sonar uses a disabled adapter boundary with frame-time, latency/backpressure and dropped-frame contracts; a real stream endpoint must be discovered and measured before enabling it. D5 plotter-hosted app/control remains unsupported absent an exact-model interface. Phone/plotter Wi-Fi alone does not enable D2–D5.

Automated gates: malformed/oversized GPX and sonar bundles, field-loss visibility, coordinate/order comparisons, source/time alignment, zero/partial channels, memory bounds and capability separation. Device gate: backup followed by one uniquely named waypoint, three-point route and short track round-trip on the UHD2; a real GT56 recording and accessible stream are separate evidence gates.

### H. Motor transport, native authority and supervised routes — WP-02/03/05/10

Implement Android Kotlin connection diagnostics for the exact bonded motor: SDP/service inspection, cancellable RFCOMM connect/read, stream framing across arbitrary chunking, connection epochs, teardown and typed observations. The initial diagnostic mode does not transmit movement. Implement a semantic command arbiter and versioned capability profile with request IDs, freshness, queue bounds, authority epochs, native-owned hold/release deadlines, disconnect/fault states and separate accepted/written/acknowledged/observed results. Encode only fields established by evidence; reject unknown transactions, never expose raw `sendBytes` to JS. Preserve a read-only replay of the eight audited identities. Add Swift capability inspection for Core Bluetooth/External Accessory, with an explicit unsupported result if classic SPP access is unavailable. An iPhone UI still works without iPhone motor control. A local Pi gateway is a separately scoped fallback, not an assumed dependency or purchase.

Build the route engine now against recorded/synthetic positions: fixed revision, reviewed joining leg, geodesic cross-track/arrival, accuracy/freshness rules, bounded segment policy, pause/skip/completion, journal and deterministic simulation. Put live execution behind explicit, independently tested motor capabilities (`observeProp`, `safeOff`, release, takeover, sensing, interruption outcome and independent expiry). Editing, sharing, weather and voice never arm the route. If tomorrow's live session cannot establish safe-off or loss-of-phone behavior, the engine remains advisory/simulator-only despite being implemented.

Automated gates: wrong-device and stale connection, split/coalesced frames, malformed length, sequence/duplicate uncertainty, queue congestion, app/JS stall, release timeout, remote takeover, reconnect, stale/jumping GNSS, adjacent-waypoint ambiguity, route revision conflict, no auto-resume and no raw JS/cloud command path. **Physical gate:** only with the operator, appropriate conditions and an independent remote: first non-actuating connection evidence; then separately authorized bounded actions and observed off/takeover/fault behavior. No dry-run or blind prop-toggle stop. A successful socket write is not a physical stop proof.

## 4. Integrated acceptance and order of work

The implementation order is: (1) CI/status truth and UX state fixtures; (2) OBX charts plus offline route/fishing completion; (3) weather and typed data adapters; (4) native voice/power; (5) Rust crew and two-client simulation; (6) Garmin bundle/file tooling and native motor/iPhone adapters; (7) advisory route engine; (8) EAS builds and integrated reliability. These streams may overlap, but each PR must have a narrow feature boundary and its own test report. Do not hold charting, weather or crew work for a motor result.

Before calling a software stream *implemented*, its code path, failure state, tests, migration/rollback (where relevant), screen-reader labels and report must exist. Before calling it *device-tested*, install the actual EAS/native build and record the phone/model/OS/build hash, setup, input, expected/observed result, screenshots/logs and PASS/FAIL/INCONCLUSIVE. Before calling motor or sonar *qualified*, record the exact motor/plotter firmware, physical observation and unresolved capability limits. A private trial requires a real chart pack, offline restore test, two-person consented sharing, EAS Android/iOS build results, honest capability badges, eight-hour power/thermal result and all enabled-feature UX gates; it does **not** require unsupported iPhone motor control or live sonar.

Tomorrow's hardware session is a validation gate, not a substitute for code. Prepare: S22 developer build and non-actuating motor diagnostic checklist; iPhone signing/build and transport capability checklist; UHD2 direct Wi-Fi association and read-only discovery checklist. A user-data backup/GPX fixture or GT56 recording is optional only if the owner elects those paths. Run these as independent sessions. Do not alter plotter wiring or firmware merely to pass a test. Failed/unsupported results create bounded follow-up work or a disabled capability—not a fabricated pass.

## 5. Reporting and repository handoff

For every work stream, add a dated `docs/test-results/` report with source/build/profile hash, exact commands, automated outcomes, native build/device results, known defects, `NOT RUN` and `NOT DONE` sections. Update the README status table after each merge; do not let a historical report's “not pushed” label override GitHub state. PR #2 was closed unmerged; its content landed through PR #5. Do not merge any PR solely because this document is committed. This document authorizes no paid service, new hardware purchase, motor actuation, firmware update or unsupervised on-water test.


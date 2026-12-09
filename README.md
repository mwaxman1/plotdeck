# PlotDeck

A phone app for small-boat fishing: an offline chartplotter, a fishing log, and a Bluetooth
link to a Minn Kota i-Pilot trolling motor, built for the generation of Bluetooth i-Pilot
motors (roughly 2017-2023) whose original app has been superseded.

**State: private preview, one developer, Android-first.** An Android release build runs on a
Samsung Galaxy S22, where route editing, the fishing library, live weather and tide fetches and a
read-only motor session have been exercised. Installing a chart pack on the phone, outdoor
readability and an on-the-water session have not been run yet. The motor link is read-only: the
app opens a session with a real motor and receives its telemetry stream, and sends no control
commands. Nothing here is a substitute for a certified marine chartplotter.

## At a glance

![Architecture](docs/architecture.svg)

**What it is** — a private-preview Expo / React Native app (Android and iOS code;
Android APK built) for offline charts, routes, trips, catches and GPX exchange,
plus read-only Bluetooth diagnostics for a Minn Kota i-Pilot, with a session
handshake on non-simulated builds. Motor control is the goal; the send contract
is unproven.

**Who it's for** — the owner-developer testing their own hardware, who wants a
modern phone UI for a Bluetooth i-Pilot. Not a certified chartplotter replacement.

**How to run it** — from the repo root:

```
npm ci                        # workspace install
npm rebuild better-sqlite3    # native install script is blocked by npm allowScripts
npm run typecheck             # tsc --noEmit, strict
npm test                      # vitest, apps/mobile/test
npm run mobile:start          # Expo dev server
```

Device builds, Python tests and the sync service (needs Postgres) are under
*Run it*.

**Deliberately not built** —

- Motor command transport — gated on a verified send/state/safe-off contract;
  every command resolves `rejected: transport-unqualified`.
- Live sonar / side-scan — disabled fail-closed adapter; no GT56 channel is decoded.
- Weather overlays and departure window; Garmin live data and sonar tiers
  (D0 tiers 3–4 structurally unreachable).
- Signal K / NMEA 2000 live feeds — local parsers only.
- Production identity for sync — crew sharing is a dev-auth fixture
  (`APP_ENV=development` only).
- **NOT RUN** — two-phone crew tests, on-phone chart-pack install,
  live-vs-source weather comparison, 8 h drain.

### Verified locally (2026-12-06)

Fresh clone of this repository's single-commit `main` (2026-12-06 snapshot), Node v22.23.4:

- `npm ci` then `npm rebuild better-sqlite3`; `npm run typecheck` (mobile + sync)
  → exit 0.
- `npx vitest run --testTimeout=60000` in `apps/mobile` → `Test Files 70 passed (70)`,
  `Tests 993 passed | 8 skipped (1001)`. The skips are the capture-replay checks
  (raw captures are withheld, see *Architecture*). With vitest's default 5 s timeout
  on a heavily loaded machine, some real-SQLite tests timed out; they pass with the
  longer timeout.
- `python3 -m unittest discover -s tests -p 'test_*.py'` → 59 run, OK (3 skipped).
- NOT run: `npm run test:sync` (needs Postgres), device/motor tests.

## What it does today

- **Charts.** NOAA electronic navigational charts (S-57 ENC) for a region are converted
  offline into a vector-tile "chart pack" and rendered with MapLibre. Base layers are a blank
  plotting sheet (default), USGS imagery or the NOAA chart display, each labelled not for
  navigation.
  One search box covers places, positions and your own data; long-press drops a pin with
  mark, route and measure actions; Recenter follows the boat until you pan; draft route
  points drag on the map; areas of the online layers can be saved for use with no signal.
- **Fishing log.** Marks, multi-waypoint routes with saved revisions and undo/redo, trips,
  catches with photos, GPS tracks, search, offline trip replay, GPX import/export, and a
  single-file backup/restore. All on-device in SQLite.
- **Planning.** NWS forecasts and alerts, Coastal Waters Forecast text and NOAA CO-OPS
  tide/current predictions, each section labelled with its source and age.
- **Motor diagnostics (Android).** Connects to the motor over Bluetooth Classic, performs the
  opening handshake, and decodes the frames the motor streams back.

## Architecture

```
apps/mobile/                 Expo 57 / React Native 0.86 / TypeScript (strict), expo-router
  src/chart, src/map         chart-pack installer and reader, MapLibre layers, search
  src/db                     SQLite schema + migrations (expo-sqlite on device)
  src/motor                  frame codec, handshake state machine, command arbiter (policy only)
  modules/plotdeck-motor-diagnostics   Kotlin (Android RFCOMM socket) + Swift (iOS capability check)
packages/sync-contract       wire types and validators shared by the app and the service
services/sync                Node 22 + PostgreSQL/PostGIS + WebSocket: private sync, crew-share fixture
tools/chartpack/             Python + GDAL (pyogrio): S-57 ENC -> vector tiles, style, glyphs,
                             .plotpack archive, verifier
tools/ipilot_decode.py       btsnoop -> HCI -> L2CAP -> RFCOMM -> app-frame decoder
tools/motor_command.py       button-frame encoder, checked byte-for-byte against recorded captures
evidence/                    labelled tap log of the capture sessions (captures withheld, see below)
docs/                        build spec, protocol notes, safety rules, dated test results
```

**How the app talks to the motor.** The i-Pilot uses Bluetooth Classic (BR/EDR), not BLE: a
serial-port (RFCOMM) channel advertised under a vendor service UUID. Android exposes RFCOMM
sockets, so the Kotlin module opens the channel, sends a 4-byte opening frame and hands raw
bytes to the TypeScript decoder. Each frame is a small typed record (`50 <type> <len> 00 ...`)
inside RFCOMM UIH framing with a CRC-8 frame check. Button presses from the vendor app are
single frames carrying a rolling sequence number and a one-byte button code. iOS does not
allow third-party apps to open a classic serial-port link to a non-MFi accessory, so on
iPhone the app reports the motor link as unsupported rather than pretending.

**How the motor protocol was established.** There is no public documentation. The author
recorded Android HCI snoop logs while operating his own motor with the vendor app, one
control at a time, then decoded the captures with `tools/ipilot_decode.py` and
cross-checked every frame against Wireshark's TShark dissector. The button map reproduced 8/8
in a labelled run and 8/8 in an independent shuffled run, with a null tap as the negative
control. See `docs/protocol.md` for the frame formats and `docs/test-results/` for the dated runs.

The raw captures are not in this repository: they contain the Bluetooth addresses and device
names of the author's phone and motor. The protocol description stands on its own, and the
decoder, encoder and verifier are covered by unit tests that build synthetic captures in the
same format. The checks that replay the original captures (`tools/verify_replay_table.py`,
`tools/motor_command.py --self-test` and three unit tests) print SKIP and pass when the files
are absent. `evidence/README.md` has the details.

## What is hard about it

- **Reading a protocol with no spec.** Every claim in `docs/protocol.md` is tied to recorded
  bytes, and three earlier conclusions were withdrawn when they failed byte-exact reproduction
  (`docs/test-results/` keeps the correction trail).
- **Safety of a write path to a propeller.** The captures show steering is a single frame with
  no release frame, so "hold to steer, release to stop" cannot be implemented from the phone
  side; only the motor's own hold timeout, not yet measured, ends the input. That is why control is gated behind
  `src/motor/arbiter.ts`, which currently rejects every command as `transport-unqualified`,
  and why the safety rules in `docs/safety.md` come before any control feature.
- **Charts you can trust offline.** The chart pipeline pins its GDAL version, records the
  source cell and record id on every rendered feature, and the app verifies a pack's hashes
  and datum before activating it, with rollback on a failed install.
- **Not inventing data.** Unknown depth, position, battery or prop state is shown as unknown,
  never as a default. Tests check those paths against real SQLite files.

## Run it

Node 22. Tests need only Node; device builds also need JDK 17 and the Android SDK.

```
npm ci
npm rebuild better-sqlite3                                # native install script is blocked by npm allowScripts
npm run typecheck                                         # tsc --noEmit, strict
npm test                                                  # vitest, ~1,000 tests, real SQLite files
python3 -m unittest discover -s tests -p 'test_*.py'      # protocol decoder and verifier
python3 tools/motor_command.py --self-test                # encoder vs captures (skips without them)
```

Android release APK, signed locally (no EAS account needed):

```
cd apps/mobile
npm run prebuild:sim                 # generates android/ (not committed)
cd android && APP_ENV=preview-sim ./gradlew assembleRelease
```

`APP_ENV=preview-sim` shows a persistent SIMULATED banner and offers no motor link.
Chart tiles are not committed; build a pack with `tools/chartpack/pipeline.py --region obx-ne-nc`
(see `tools/chartpack/requirements.txt`).

The sync service needs a disposable PostgreSQL/PostGIS database:

```
DATABASE_URL=<postgres url> APP_ENV=development npm run migrate-up -w @plotdeck/sync
npm test -w @plotdeck/sync
```

## What does not work yet

- **No motor control.** The app sends no button or steering commands. The prop on/off state is
  not yet decoded from telemetry, and no stop frame has been identified.
- **The handshake's second frame is not computed in this repository.** The motor's
  challenge-response uses a constant from the vendor app, which is not distributed here. The
  read path does not need it: the motor streams telemetry after the opening frame alone.
- **No iPhone motor link** (platform restriction, see above). The iOS build is not qualified.
- **Garmin plotter link and live sonar are not built.** Recorded-sonar replay and GPX exchange are.
- **Crew sharing uses development authentication only.**
- **Chart packs exist for one region** (Outer Banks / north-east North Carolina).
- Device testing has been on one Android phone. Weather, voice and power features are
  fixture-tested; their on-phone behaviour is not fully qualified.

Per-feature status with dates and evidence: `docs/test-results/`. Build plan: `docs/build/`.

## Trademarks

Minn Kota, i-Pilot, i-Pilot Link, Spot-Lock, Humminbird and One-Boat Network are trademarks
of Johnson Outdoors Inc. PlotDeck is an independent project, not affiliated with, endorsed by
or sponsored by Johnson Outdoors. The names are used only to describe compatibility with
hardware the user owns. No vendor firmware, application code or documentation is included.

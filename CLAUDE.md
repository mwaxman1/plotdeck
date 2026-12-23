# PlotDeck — working notes for agents

Phone-first coastal fishing companion (Expo / React Native / TypeScript) with a
reverse-engineered Minn Kota i-Pilot protocol audit. Spec: `docs/build/` (read 01, 02
and 05 before building; 03 before any motor work). Status table: `README.md`.

## Commands

- `npm ci`, `npm run typecheck`, `npm test` from the repo root (vitest in `apps/mobile/test`).
- `python3 -m unittest discover -s tests -p 'test_*.py'` for the protocol tools.
- Sync service (`services/sync`, TypeScript on Node 22.18+, no build step): `DATABASE_URL=<disposable PostGIS> APP_ENV=development npm run migrate-up -w @plotdeck/sync && npm test -w @plotdeck/sync`. Wire shapes and validators live only in `packages/sync-contract`; the phone (`src/sync/crew.ts`) and the service both import it, so change them there.
- Device build: see README "Build and test" (`APP_ENV=preview-sim ./gradlew assembleRelease`).

## Hard rules

- **No motor actuation.** WP-02 now has a read-only native diagnostic source that can
  inspect bonded devices and open an incoming RFCOMM stream after an explicit tap;
  native builds and physical behavior are NOT RUN. Its only output is the WP-05c
  session handshake (two fixed frames, one each per connection epoch), offered on
  `app/boat/motor-diagnostics.tsx` after a confirmed tap and never in `preview-sim`
  (`BuildModePresentation.handshakeProbe`, decision D1). It has no command sender,
  pairing or motor authority; the Motor panel (`app/boat/motor.tsx`) transmits nothing.
  `test/motor.test.ts`, `test/motor-diagnostics.test.ts` and
  `test/motor-handshake.test.ts` guard those boundaries. WP-05 movement remains
  gated on a verified send/state/safe-off contract and supervised physical tests.
  Never run `tools/ipilot_drive.py`. Never modify `evidence/`.
- **Nothing invented.** No fabricated depths, positions, weather, battery or counts; unknown
  values show `—`/`unknown`. The default map is the blank plotting sheet (no tiles, glyphs or
  sprites). Owner ruling 2026-11-27: the only other base layers are the labelled real public sources
  in `src/map/baseLayers.ts` (USGS imagery, NOAA chart display), chosen by the user, with a
  `not for navigation` strip; `src/chart/` stays offline and online sources live in `src/map/`.
- **Honest reports.** Each work package writes `docs/test-results/wp<NN>-*.md` with actual
  commands, APK hash and device, and marks everything not executed as NOT RUN. A simulator
  or emulator pass is never an S22/iPhone pass.
- Location permission is requested only from a user tap; foreground only.
- Tests run against real SQLite files (better-sqlite3). Every guard gets a test that fails
  when the guard is removed; check it by mutation.

## Layout

- `apps/mobile/app/` Expo Router screens: five tabs in `(tabs)/`, detail screens at the
  root stack (`route/[id]`, `trip/[id]`, `catch/[id]`, `mark/…`, `import`, `boat/…`).
  Files inside `(tabs)/` become tabs; `test/routes.test.ts` pins exactly five.
- `apps/mobile/src/db/` migrations (schema invariants live in SQL triggers/indexes),
  `library.ts` repositories, `expoSqlite.ts` / `betterSqlite.ts` adapters.
  `repositories.ts` holds settings, boat profile and session state.
- `src/status/capability.ts`: the six 09 §1 capability words and the Garmin/motor
  capability tables. Screens render capability rows only through it.
- `src/geo.ts` (WGS84 Vincenty, coordinate parsing), `src/routeDraft.ts`, `src/gpx.ts`,
  `src/chartData.ts`, `src/state/` (AppState, Position), `src/status/statusModel.ts`,
  `src/bootflow.ts` (restart review), `src/motor/motorState.ts` (read-only data), `src/motor/frames.ts` + `observations.ts` (decode-only framing, epoch/device-checked session observer), `src/motor/iphoneCapability.ts` (typed iPhone inspector results; classic SPP never `available`),
  `src/ui/Blocks.tsx` (shared controls, 48 dp minimum), `src/theme/palette.ts`.
- `src/map/` online map types (`baseLayers.ts`), the one map search (`mapSearch.ts`, Photon places),
  saved offline areas (`offlineAreas.ts` pure planning, `expoOffline.ts` MapLibre OfflineManager glue), the place card's decisions (`placeCard.ts`) and
  the boat-data overlay slot (`overlays.ts`, empty until a depth source is qualified);
  `src/motor/mapActions.ts` is the gate check for the map's motor row (data + two pure functions, no sender); on the
  chart a motor action is only ever a `DisabledRow` with its reason (canon R9), never a button. Review: `docs/ux/12-MAP-DESIGN-REVIEW-2026-12-09.md`.
- `src/chart/` chart-pack manifest/installer/feature index; `src/weather/` NWS + CO-OPS
  adapters (`alerts.ts`: alert lifecycle, dropped alerts carried until expiry); `src/power.ts` phone
  power states, drain-window runtime range, reserve hysteresis, boat banks (always unavailable); `src/voice/` typed intents + confirmation; `src/garmin/` GPX exchange and
  round-trip comparator; `src/routeGuidance.ts` advisory-only guidance.
  `src/media.ts` catch photos: `stripExif` (the only share sanitizer), EXIF taken-at/thumbnail,
  orphan sweep; originals stay in `<document>/media` and leave only inside a user-initiated backup.
  `src/backup.ts` backup ZIP export and fail-closed restore (verify → staged DB → one-transaction swap/merge);
  `src/expoBackup.ts` is its file/share glue.
- `modules/plotdeck-motor-diagnostics/` Kotlin/Swift diagnostics; the only writer is the WP-05c handshake.
- `tools/chartpack/` NOAA ENC pipeline; its tests need `tools/chartpack/requirements.txt`
  in a venv (CI job `chartpack` does this). Remaining work order: `docs/build/12-slice-plan-2026-09-28.md`.

## Gotchas found on the emulator

- expo-sqlite 57 (Android): open the database **once per JS runtime** (`openLocalDb`
  caches it). A second wrapper for the same file shares the native connection, and
  garbage-collecting it closes the connection under the live one → `prepareSync …
  NullPointerException` minutes later.
- MapLibre RN 11: any `line-dasharray` made the whole line layer disappear. A
  `GeoJSONSource` `onPress` bubbles to the `Map` `onPress` (ignore events carrying
  `features`). `queryRenderedFeatures` returns a feature once per tile; de-duplicate.
- Expo Router: `router.navigate` from a stack screen to a tab pushes a second copy of the
  tabs; use `router.dismissTo`. Screens that edit persisted drafts re-read them on focus.
- `ScrollView` needs `keyboardShouldPersistTaps="handled"` or the first tap only closes
  the keyboard.
- In phone landscape the banner and status region leave little height, so the chart puts
  its controls in a side column beside the map (`useWindowDimensions` in `(tabs)/chart.tsx`).


## Design system

> Design system: follow the rules in the `design` repo (`mwaxman1/design`). Use its tokens and canonical patterns, and don't invent UI a pattern already covers.

# Alerts, offline-stale and phone battery states (plan slice 12) — 2026-09-28

Branch `slice12-alerts` from `main` 27d4183. No motor code is touched. Nothing here is
measured on a phone: every result below is from fixtures on the dev box.

## Features

| Feature | Where | Tests (`test/alerts-power.test.ts` unless named) | Status |
|---|---|---|---|
| Alert lifecycle: every returned alert has a state, `active`, `canceled`, `expired` or `no longer returned`. A `Cancel` message and any alert it references (NWS `references`, by `identifier` or `@id`) are canceled. An alert past its `expires` is expired | `src/weather/alerts.ts` `alertSummary`; `src/weather/nws.ts` parses `references` | › Cancel marks the referenced alert canceled; › past expires shows expired; `weather.test.ts` › expired and cancelled separated from active | IMPLEMENTED / FIXTURE-TESTED |
| No silent disappearance: an alert that a refresh no longer returns is carried as `no longer returned` until its expiry, then shown `expired`, and dropped from the list 6 h after expiry (or 6 h after the drop when NWS gave no expiry). A stale response still lists its alerts with their states | `carryDroppedAlerts`, wired into `mergeSnapshot` (`src/weather/coastal.ts`) | › missing from next response stays visible; › shows expired, then leaves after the window; › no-expiry alert carried only for the window; › mergeSnapshot carries a dropped alert; › stale response keeps its alerts | IMPLEMENTED / FIXTURE-TESTED |
| "No alerts returned" renders `NO ALERTS RETURNED … This is not an all-clear.` A response with only ended alerts also says it is not an all-clear. A failed feed is `unknown`, an old response `stale` | `alertSummary`; `app/weather.tsx` | › empty response is NO ALERTS RETURNED; `weather.test.ts` › failed feed/stale, malformed payload | IMPLEMENTED / FIXTURE-TESTED |
| Alert provenance: each alert carries `provider: 'NWS'`, issued (`sent`) and `expires` clocks; the weather screen shows state · severity · headline · provider · issued · expires on each line, with the response provenance (retrieved, validity) below | `nws.ts` `CoastalAlert`; `app/weather.tsx` | › each alert carries provider, issue and expire clocks | IMPLEMENTED / FIXTURE-TESTED; screen NOT RUN |
| Phone battery: level, charge state (`unknown`/`unplugged`/`charging`/`full`/`not charging`), low-power mode. Expo's `-1`, NaN or out-of-range level is `—`/`unknown`, never 0. An unknown `BatteryState` number is `unknown` | `src/power.ts` `phonePower`, `batteryFraction`, `levelText`; `app/(tabs)/boat.tsx`; `src/status/statusModel.ts` | › -1/NaN/out-of-range is unknown; › maps charge states and low-power; `status.test.ts` (existing -1/NaN cases) | IMPLEMENTED / FIXTURE-TESTED |
| Thermal: no OS thermal API is wired in this build, so it is always `unknown` on screen. The drain window still treats a thermal change as an invalidation, ready for a real source | `ThermalState`; Boat "Thermal" row | › a thermal change restarts the window | IMPLEMENTED (logic); no thermal source |
| Status rail: phone power shows `CHG`, `SAVER` (low-power mode) and `LOW` (reserve alert) after the level | `statusModel.ts`, `app/_layout.tsx` | › status rail phone power | IMPLEMENTED / FIXTURE-TESTED |
| Drain-window runtime RANGE: from the level drop over the current unbroken window, with the OS level quantum (1 % Android, 5 % iOS) as the uncertainty on the drop, so the result is low–high, never a point. The window restarts on a charge-state change, thermal change, workload change (position on/off), a level rise, a sampling gap over 10 min (app suspended) or an unknown level. No estimate when: no readings, latest reading older than 10 min (stale), OS level unknown, on external power (charging/full/not charging/unknown charge), window under 15 min, or drop under two quanta (zero/near-zero drain: no infinite or huge runtime) | `runtimeRange`; Boat samples once a minute and on change | › range brackets the point estimate; › zero and near-zero drain; › OS-unknown level; › window too short; › charging and plugged-in-draining; › charge transition restarts; › level rise; › thermal; › workload; › sampling gap; › stale | IMPLEMENTED / FIXTURE-TESTED; device drain NOT RUN |
| Reserve alert with hysteresis: on at ≤ 20 %, clears only at ≥ 25 %; an unknown level neither raises nor clears it | `reserveAlert`, `RESERVE_ON/OFF`; state held in the always-mounted status rail | › does not flap at the threshold; › unknown level | IMPLEMENTED / FIXTURE-TESTED |
| Boat banks: trolling, house and start are `unavailable`, each with what an install would need (a transmitting monitor on that bank plus an adapter here). The type has no value field | `BOAT_BANKS`; Boat screen | › banks are unavailable and say what an install needs | IMPLEMENTED / FIXTURE-TESTED |
| Tabs | unchanged; `test/routes.test.ts` five-tab pin passes | — | — |

Known ceiling: the drain samples are kept only while the Boat tab is mounted (tabs stay
mounted after the first visit). The range starts measuring when Boat is first opened.

## Commands and results

Dev box (Linux, Node v22.23.3). Root `node_modules` is a symlink farm onto the main
checkout's install, plus `expo-image-picker` 57.0.20 installed separately, because the main
checkout's install predates slice 9.

- `npm run typecheck` → exit 0.
- `npm test` → 34 files, 420 tests: 419 pass, 1 fails —
  `chartpack.test.ts › installs every member byte-for-byte, then activates` times out at
  5 s. It failed the same way on the untouched baseline (27d4183) before any change here,
  and passes with `npx vitest run test/chartpack.test.ts --testTimeout=60000` (40/40). It
  builds archives with Python and is slow under this box's load (load average ~5). No chart
  code changed.
- `npx vitest run test/routes.test.ts` → five-tab pin passes.
- Mutation check (script applies each mutation, runs `alerts-power`, `weather` and `status`
  tests, restores the file): 30 mutations, 30 killed. The guards removed or broken:
  cancel-by-reference; the Cancel message's own state; expiry; dropped state; carrying
  dropped alerts; the carry window; keeping the first drop clock; NO ALERTS RETURNED text;
  stale keeps entries; zero-active "not an all-clear"; `mergeSnapshot` wiring; alert
  provider; battery `-1`; unknown charge fallback; stale samples; unknown level; external
  power; level rise; charge transition; thermal change; workload change; sampling gap;
  minimum window; near-zero drain; range low bound; hysteresis; reserve on unknown level;
  bank honesty; status `CHG`. The external-power guard **survived** at first, because the
  charging fixture had a rising level that the level-rise guard also caught. A
  plugged-in-but-draining (`not charging`) case now kills it.

## NOT RUN

- **8-hour drain/thermal session on the S22 and iPhone** (device gate for this slice):
  real level steps, charge transitions, low-power mode, the runtime range against the
  actual time to reserve, and the reserve alert at 20 %/25 %.
- Thermal state: no source in this build (no OS thermal API wired); shown `unknown`.
- Boat, weather and status screens on any phone or emulator; the Android/iOS `expo export`
  bundles were not run locally (memory limit on this box); CI runs them.
- Live NWS cancel/expire sequences: fixtures only, built from the NWS alert schema
  (`messageType`, `references`, `sent`, `expires`), not captured from a real cancellation.
- iPhone: nothing run.
- CI: pushed; result recorded on the PR.

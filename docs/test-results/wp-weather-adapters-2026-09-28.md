# WP-06 weather adapters (plan slice 11) — 2026-09-28

Branch `slice11-weather` from `main` 4c537fe. Extends the 2026-09-27 first slice
(`wp06-coastal-first-slice-2026-09-27.md`).

## Scope

- `src/weather/coastal.ts` split into `nws.ts` (grid, alerts, Coastal Waters Forecast),
  `coops.ts` (station metadata, tide hi/lo, current predictions) and `types.ts` (shared
  `Provenance`/`Section` envelope, zone-strict time parsing, bounded fetch). `coastal.ts`
  now only orchestrates the providers, merges cached sections and derives next slack.
- Every section carries provider, product, source URL, issued/valid-from/valid-until/
  observed/retrieved clocks, coverage, units, direction convention and datum/station/bin.
  Missing fields render `—` with a reason (`provenanceLines`).
- Marine zone forecast: NWS `/zones/forecast/{zone}/forecast` answers HTTP 404
  "Marine Forecast Not Supported" (probed 2026-09-28), so the adapter reads the latest
  Coastal Waters Forecast (CWF) product for the point's office and extracts the point's
  zone segment (AMZ231 for the pilot point). Its UGC expiry (`DDHHMM` UTC) is the validity end.
- Station picker (Weather screen → "Find nearby CO-OPS stations"): downloads the real
  CO-OPS tide-prediction and current-prediction station lists, ranks them by WGS84
  (`geo.inverse`) distance from the last position fix, or from the pilot point when there
  is no fix, and shows the 8 nearest of each. The choice persists in the settings table
  (`weather:stations:v1`). The default tide station is 8652587. No current station is
  selected by default, so the currents section shows an explicit unavailable state.
- Currents: CO-OPS `currents_predictions`, `interval=MAX_SLACK`, for the selected station and
  bin. Flood/ebb/slack come from the source's `Type` field. A missing `Type` shows as
  "Phase not stated"; it is never inferred from speed or from tides. Direction is the
  source's mean flood/ebb direction (degrees true, toward). Bin and depth come from the
  response. A response for a different bin is rejected.
- Time: NWS times must carry `Z` or `±hh:mm`; zoneless times are rejected. CO-OPS is
  requested with `time_zone=gmt` and parsed as UTC. Display uses local time plus the zone
  abbreviation, so the two 01:30s on the fall-back night are distinguishable.
- Stale/offline: `freshness()` depends only on the clock. Each grid value is shown only
  inside its own `start/duration` interval. Expired CWF text is withheld with a notice.
  An alert response older than 30 min (app policy) reads "stale; status unknown". A failed
  refresh keeps the earlier cached section with its original retrieval time
  (`mergeSnapshot`). One provider failing never blanks another.
- Size caps: 1.5 MB for data responses. Station metadata allows 5 MB (the national
  current-prediction list measured 3.75 MB, the tide list 2.04 MB on 2026-09-28).
- The cache key moved to `weather:obx-ne-nc:v2`. The old v1 snapshot is ignored and not
  migrated, so the first launch shows "no cached conditions" until the next refresh.

## Fixtures

These are real provider responses retrieved 2026-09-28 ~14:55 UTC into
`apps/mobile/test/fixtures/weather/`. None were hand-written. The station lists and the
grid were trimmed to OBX records or first values. Missing-field and error cases are built
inline in the tests from these shapes.

| File | Source | sha256 (prefix) |
|---|---|---|
| nws-point-obx.json | `api.weather.gov/points/35.795,-75.5483` | b2c72e93 |
| nws-grid-mhx-94-112.json | `/gridpoints/MHX/94,112` (first 6 values per field) | e94abaaa |
| cwf-list-mhx.json | `/products/types/CWF/locations/MHX` (first 3) | c87987b5 |
| cwf-mhx.json | CWF product issued 2026-09-28T14:01Z | 028f646a |
| nws-alerts-obx-empty.json | `/alerts/active?point=…` (0 features) | 7153073d |
| stations-tidepredictions-obx.json | CO-OPS mdapi `type=tidepredictions`, ±0.3° of pilot point | ed7be1da |
| stations-currentpredictions-obx.json | CO-OPS mdapi `type=currentpredictions`, ±0.3° | 1ed0af23 |
| tides-8652226-mllw.json | datagetter predictions hilo MLLW | dc177173 |
| tides-8652226-navd-error.json | same with `datum=NAVD` → provider error | a9f73286 |
| currents-act6271-bin1.json | datagetter currents_predictions MAX_SLACK bin 1 | c843a4ce |

## Commands and results (Linux, Node 22.23.3)

- `npm ci`: PASS. better-sqlite3's install script was blocked by npm's allowScripts policy,
  so the addon was built with `npx node-gyp rebuild --release` inside `node_modules/better-sqlite3`.
- `npm run typecheck`: exit 0.
- `npm test`: 28 files, 312/312 PASS. `test/weather.test.ts` has 29 tests, up from 5.
  The five-tab pin (`routes.test.ts`) still passes.
- `npx expo export --platform android` (apps/mobile): exit 0, Hermes bundle built.
- Mutation check (uncommitted script: one source edit at a time, run `test/weather.test.ts`, revert): 18/18 killed.
  - no-alert text changed to "All clear"
  - alert-response stale check removed
  - cancelled alerts counted as active
  - malformed alert payload treated as an empty list
  - grid interval end ignored
  - `freshness` always returns current
  - zoneless timestamps accepted
  - body size cap removed
  - declared-length cap removed
  - slack inferred from zero speed
  - datum mismatch guard removed
  - station mismatch guard removed
  - bin mismatch guard removed
  - current station without a bin accepted
  - merge keeps the failed section instead of the cached one
  - high tide used as slack
  - untrusted grid origin accepted
  - cache version check removed

Two mutations initially survived (untrusted grid origin, cache version). The test inputs
were too weak; they were tightened and both mutations are now killed.

## Test → guard map

| Requirement | Test (`test/weather.test.ts`) |
|---|---|
| Provider fixtures with missing fields | "missing fields: no uom → units unknown…", "drops stations missing id, position or bin", "a missing Type is unknown…" |
| DST boundary | "spring forward…", "fall back: the repeated 01:30 is labelled distinctly" |
| UTC/local round trip | "round trips UTC → local offset string → UTC" |
| Station distance | "parses real station metadata and orders by WGS84 distance" (checked against a flat-earth estimate) |
| Datum mismatch | "datum mismatch: provider datum error surfaces; cached tides for another datum/station are withheld" |
| Response-size cap | "rejects an oversized body and an oversized declared length" |
| Stale ages independent of connectivity | "expiry is a function of the clock only", "a failed refresh keeps the cached section…", "cached snapshot ages in SQLite with no network involved" |
| No alert ≠ all-clear | "no alert returned is never all-clear" block (4 tests) |
| High tide ≠ slack | "high tide is never slack: without current predictions there is no slack time" |
| Provenance on every value | "lists every clock and reference; missing ones read —" |
| Selection persists | "station selection persists and rejects malformed entries" |

## NOT RUN

- Live-on-device comparison of displayed values against the source products on S22 and
  iPhone (checklist item 6): NOT RUN. This remains the device gate.
- Weather screen and station picker on emulator, S22 or iPhone: NOT RUN. Only the
  typecheck and the Android bundle export exercised `app/weather.tsx`.
- Hermes `Intl.DateTimeFormat` time-zone abbreviations on a device: NOT RUN. The DST tests
  ran under Node's ICU only.
- Downloading the 3.75 MB station list over a phone connection, including its latency and
  memory use: NOT RUN.
- iOS export and the CI run: they run when the PR opens. See the PR checks.

## Not built

Chart overlays, departure-window advice, water-level observations, and radar/lightning
(disabled; no provider contract). The station picker ranks from the position fix or the
pilot point, not from an active route's geometry.

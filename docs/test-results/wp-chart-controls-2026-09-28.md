# Chart controls (plan slice 6) — 2026-09-28

Branch `slice6-chartctl` from `main` 223c5fe (includes slice 5 chart-pack delivery).

## Scope

- **Layer toggles** (`src/chartControls.ts` `layerGroups`/`styleWithToggles`, chart toolbar "Chart layers").
  Six groups map to the active pack's own `style.json` layer ids (`b<band>-<name>` from
  `tools/chartpack/tiles.py`): depth areas & contours (`depth`, `unsurveyed`, `depcnt`,
  `depcnt-label`), soundings (`soundg-z*`), aids (`lights`, `buoys`, `beacons`), hazards
  (`dangers`, `danger-area`, `cables`), land & coastline (`land`, `shore`), and the app's
  coverage outline (available only when `coverage.geojson` has a `role: region` feature).
  Hiding sets `layout.visibility: none` on those layers; no layer is ever added. A group
  with no matching layer shows `UNAVAILABLE` with the reason "… are not in this chart pack."
  With no pack, the panel says there are no chart layers. Regulated areas and place names
  are always shown. Hidden groups persist in the settings row (`chart.hiddenLayers`);
  unknown group ids from the DB are dropped.
- **North-up / course-up / recenter.** `courseUp(sample, now)` uses only the course carried
  by the latest fix, and only when that fix is ≤ 5 s old and reports speed ≥ 0.5 m/s. It is
  never derived from successive fixes. Otherwise the button is disabled and the chart says
  "North-up · course-up unavailable: <reason>". If course-up is on and the course goes
  stale, the chart rotates back to north. Recenter goes to own ship, else the last
  inspected point, else the route-draft start, and each fallback is labelled "— no position fix".
- **Measure.** Tap-to-tap chain, WGS84 Vincenty legs (`geo.inverse`), live per-leg distance
  in nm · statute mi plus true bearing, and a running total. Remove-last, clear and done
  controls. Route-point taps are suppressed while measuring.
- **Range rings.** `geo.direct` (new, Vincenty direct) draws a geodesic circle every 5°.
  Default radii are 0.25 / 0.5 / 1 nm, editable (1–6 radii, each >0 and ≤50 nm) and
  persisted in `chart.ringRadiiNm`. The center is own ship or a point the user taps. The
  rings have their own line layer and a legend line in the chart notice: "distance only,
  not a safety or protected-area boundary". Rings are labelled only with their distance.
- **Coordinate-entry preview** (toolbar "Enter a position"). DDM/DMS/decimal input is
  parsed with `parseLatLon`. A valid parse shows the DDM text, whether the point is
  inside pack coverage, and range/bearing from own ship, and puts a preview marker on
  the chart. "Show on chart" flies the camera there. An invalid parse shows the parser
  error. The only save path is `saveEnteredMark`, which refuses an invalid parse or a
  blank name. `app/mark/new.tsx` now uses the same function.
- Portrait: the bottom panel is capped at 45 % of the height and scrolls, so the tool
  panels never collapse the map. Landscape keeps the existing side column.

## Commands and results

| Command | Result |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm test` | 29 files, 344/344 pass (17 new: 16 in `chartControls.test.ts`, 1 in `repositories.test.ts`) |
| `npx vitest run test/routes.test.ts` | 3/3; five-tab pin holds (no file added under `(tabs)/`) |
| `python3 -m unittest discover -s tests -p 'test_*.py'` | 52/52 OK (protocol tools, unchanged) |

The test "every group is available in the locally generated OBX pack" ran against the
gitignored `chartpacks/obx-ne-nc/style.json` + `coverage.geojson` in this worktree and passed.
It is skipped in CI, where the pack is absent.

## Tests added (`apps/mobile/test/chartControls.test.ts`, `repositories.test.ts`)

- `geo.direct` reproduces Vincenty's published Flinders Peak → Buninyong direct example
  (lat/lon to 1e-7°) and round-trips with the inverse.
- Measure: legs and total equal the Vincenty inverse (54 972.271 m, 306°52′05.37″);
  nm · mi formatting; a single tap has no legs.
- Range rings: every vertex is at radius × 1852 m by the inverse (1 mm); rings close; labels
  are only `"<r> nm"`; radius parsing rejects empty/non-numeric/0/negative/>50/>6.
- Course-up: fresh + moving + course → bearing. No fix, stale fix, null course, slow or
  unknown speed → disabled, each with a reason.
- Recenter priority and honest labels.
- Toggle → layer mapping. Absent groups are unavailable, have no layers and give a reason.
  Hiding changes only `visibility`, keeps other layout keys and never adds layers.
  Nothing hidden returns the same style object. Coverage is available only with a region.
- Coordinate preview on a real SQLite library saves no marks. An invalid parse or blank
  name cannot save, and a valid save stores `source: entered`.
- Settings: chart toggles and radii persist across close/reopen of a real SQLite file. An
  older row gets the defaults, unknown group ids are dropped, and bad radii fall back.
- De-duplication of rendered features is the existing `uniquePicks` test in `chartData.test.ts`.
  The map still ignores `onPress` events that carry `features`.

## Mutation checks (each guard removed → tests fail, then restored)

19/19 killed:

- course-up: freshness check, null-course check, speed check
- layer groups: availability forced true, coverage region ignored, the hide predicate, the
  unchanged-style short-circuit
- `saveEnteredMark`: the invalid-parse guard and the blank-name guard, each removed separately
- recenter: own-ship priority
- measure: total summation
- rings: the ring radius (1850 m per nm instead of 1852) and ring closure
- `geo.direct`: dropping the Δσ iteration
- settings: ring radius > 0, ring radius ≤ 50, ring count ≤ 6, group-id filtering
- `uniquePicks` de-duplication

## NOT RUN

- Any native build or on-device run. No emulator was started for this slice (host memory
  constraint). MapLibre rendering of `visibility: none` toggles, style reload on toggle,
  the course-up camera rotation, ring/measure overlays and the preview marker have NOT RUN
  on Android or iOS.
- Outdoor readability and touch on S22 and iPhone (checklist gate, owner-run).
- Course-up with a real moving GNSS fix (needs a phone underway).
- Chart-pack pipeline tests (`tools/chartpack`, venv). Unchanged by this slice; the CI `chartpack` job covers them.

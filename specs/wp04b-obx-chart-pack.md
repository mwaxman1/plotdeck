# WP-04b — OBX/NE-NC chart pack pipeline (offline, provenance-preserving)

**Region (Mike-approved 2026-09-25): Outer Banks / NE North Carolina.**
Pilot corridor: Oregon Inlet → Cape Hatteras (inshore + nearshore), plus the
Albemarle/Pamlico sounds west of the barrier islands.

Implement the chart-pack half of WP-04 per `docs/build/05` (WP-04 section) and
`docs/build/04` §1 (Regional pipeline, steps 1–7). This spec is a real,
scope-bounded change to an Expo/React Native/TypeScript-strict repo. Follow
every ground rule in the repo CLAUDE.md. Do NOT commit or push. Stay strictly
inside the file set below — if a change beyond that scope is needed, STOP and
report it instead of making it.

## Ground rules (hard, from CLAUDE.md and docs/build/04)

1. **No actuation, no Bluetooth.** Nothing in this spec touches motor surfaces.
2. **Nothing invented.** Depth, datum, coverage, edition, update number, scale —
   every value comes from a source file you actually read. Unknown → `—`/`unknown`
   with an explicit reason. No fabricated tiles, no fabricated features, no
   demo data outside an explicitly labeled simulation mode.
3. **Do not substitute ENC Direct to GIS and call it a chart.** Start from
   original ENC cells + their update chain; retain source feature
   identifiers/attributes, compilation scale, datum and lineage. NOAA explicitly
   says the derived GIS product is not certified for navigation, and our custom
   portrayal must not inherit a certification claim either.
4. **No OSM tile-server bulk downloads.** Portrayal comes from the pipeline below.
5. Every guard/migration gets a test that fails when the guard is removed
   (mutation-check it).
6. Honest reports: append a `docs/test-results/wp04b-chart-pack.md` with actual
   commands, file hashes, and NOT RUN / NOT DONE sections. A tile-download
   success alone is NOT a pass.

## Pipeline to build (tooling lives in `tools/chartpack/`, all Python 3.11+, pinned requirements)

1. **Region + corridor definition** (`tools/chartpack/region.py`):
   hardcoded, cited region/corridor polygons (WGS84) for OBX/NE-NC as above,
   with the source of each vertex documented in comments. Export the polygon
   list used to select ENC cells and to build the coverage polygon.
2. **ENC cell catalog + update chain** (`tools/chartpack/catalog.py`):
   query NOAA's ENC product catalog (https://www.charts.noaa.gov/ — the
   official ENC distribution pages/API), select cells intersecting the region,
   fetch each cell's update-chain metadata (edition, update numbers), archive
   the source edition + SHA256 of every downloaded file under
   `evidence/chartpack/`. REJECT (do not apply) missing/out-of-sequence updates
   — record the rejection.
3. **S-57 extraction** (`tools/chartpack/extract.py`): use a pinned desktop
   geospatial toolchain with S-57 support (GDAL/ogr with the S57 driver, pinned
   version; if the system ogr lacks S57, use `gdal` pip wheel). Extract geometry
   + marine attributes for at minimum: depth areas, depth contours, soundings,
   land areas, shoreline, wrecks/obstructions/dangers, aids to navigation
   (buoys/beacons/lights), restricted/regulatory areas, cable/pipeline areas,
   magvar, and metadata (M_COVR coverage, M_QUAL quality). Intermediate schema
   keeps raw object class + attribute list per feature — do not flatten
   depth/datum/quality into unlabeled numbers. Write the intermediate store as
   GeoJSONSeq/JSON + SQLite feature index with provenance columns (source cell,
   RCID, edition/update).
4. **Vector tiles + style** (`tools/chartpack/tiles.py` + `assets/chart/style/`):
   generate MapLibre vector tiles (tippecanoe if available; otherwise a pinned
   Python tile writer is acceptable for the pilot) from the intermediate store,
   plus an indexed feature/attribute store for inspection and route screening.
   Carry provenance through every derived object. Explicit portrayal style rules
   by scale band and object class: aids, dangers, shallow areas, wrecks, labels,
   depth-unit labels. Avoid thinning away safety-relevant objects without a
   documented rule; if you thin, the rule is in code + documented in the style
   README. Depth soundings labeled in the pack's declared depth units.
5. **Packaging** (`tools/chartpack/pack.py`): emit `ChartManifest` exactly per
   docs/build/04: ID/version, bounds/coverage polygons, source-cell
   editions/update numbers, generated time, source retrieval time,
   schema/style versions, horizontal/vertical reference (datum), supported
   scales, per-file hashes/sizes, attribution, portrayal limitations,
   verification result. Output layout: `chartpacks/<region-id>/` containing
   tiles/, style.json, sprites/, fonts/, feature-index.sqlite, coverage.geojson,
   manifest.json, hashes.json. Keep the first pack under 5 GiB with ≥1 GiB
   headroom (log actual size).
6. **Install/lifecycle in-app** (`apps/mobile/src/chart/`): pack installer that
   verifies hashes, then atomically marks the pack ACTIVE; staging state exists
   first; retain last-known-good; a corrupt/partial pack stays UNREADY and the
   app still boots with the existing blank-sheet notice. Download-state machine
   queued/downloading/paused/verifying/ready/failed/obsolete (state stored
   locally, transitions tested). Never update an active trip's source pack
   underneath an underway review without operator choice — if a trip is active,
   activation of a new pack requires an explicit user confirm.
7. **Portrayal + inspection in-app** (`apps/mobile/src/chart/`, screens in
   `apps/mobile/app/(tabs)/chart.tsx` + `apps/mobile/app/chart/`): render the
   pack on the existing MapLibre sheet (replacing the blank background for the
   active pack only — keep the no-pack fallback path working). Object inspection:
   tap → list overlapping features → detail panel with class, attributes,
   depth + units, datum, compilation scale, source cell + provenance. Coverage
   edge handling: outside coverage, show the pack-coverage polygon and say so.
   Datum/scale display: show horizontal datum, vertical reference (chart datum),
   and scale band. Search over the feature index (name/class/attribute value).
   Route corridor check: for a drafted/saved route, report legs crossing
   depth areas shallower than a user-specified clearance ONLY when the depth
   and datum references are compatible — otherwise report `cannot assess` with
   the reason. Dense bathymetry is NOT proof of obstacle-free water; keep that
   caveat visible in the clearance UI. No automatic route generation.
8. **Offline verification suite** (`apps/mobile/test/chartpack.test.ts` +
   `tools/chartpack/verify.py`): cold-restart airplane-mode inspection (no
   network), fonts/symbols present, region edges, search, route corridor check,
   user marks still visible, corrupt/partial pack rejected, last-known-good
   retained after a failed verify.

## ChartManifest + pack for the pilot: actually build the real OBX pack

Run the pipeline end-to-end against the real NOAA ENC cells for the region and
produce the actual pack under `chartpacks/obx-ne-nc/` (gitignore the tiles if
large, but commit manifest.json, hashes.json, coverage.geojson, and the
feature-index build script + a 1-cell smoke sample of the intermediate schema).
If the S-57 toolchain cannot be installed in this environment, STOP after
catalog+update-chain steps, commit that partial work + the spec report, and
report the exact blocker — do not fabricate tiles.

## App integration constraints

- The chart tab keeps the existing honest-notice pattern: when no pack is
  ACTIVE it says so. When a pack is active, show its coverage, edition dates,
  datum and the portrayal-limitations line from the manifest. Label the pack
  `planning pack — not for navigation` in the UI (consistent with scope
  discipline in README).
- MapLibre RN 11 gotchas in CLAUDE.md apply (no line-dasharray; source onPress
  bubbling; queryRenderedFeatures de-dup).
- expo-sqlite: open the DB once per JS runtime (use existing `openLocalDb`).
- New DB tables/migrations go through the existing migration runner with SQL
  invariants (triggers/indexes) in SQL, not JS.

## File set (touch nothing else)

- `tools/chartpack/**` (new), `tools/chartpack/requirements.txt` (pinned)
- `chartpacks/obx-ne-nc/{manifest.json,hashes.json,coverage.geojson}` +
  optionally gitignored tiles/feature-index
- `apps/mobile/src/chart/**` (new), edits to
  `apps/mobile/app/(tabs)/chart.tsx`, `apps/mobile/app/chart/**` (new screens)
- `apps/mobile/src/db/` migrations for pack/coverage/search tables
- `apps/mobile/test/chartpack.test.ts` (+ fixtures)
- `docs/test-results/wp04b-chart-pack.md` (honest report)
- `README.md` work-package status row for WP-04 (chart pack line only)
- `.gitignore` entries for tiles/index artifacts

## Verification checklist (each numbered item: run it, record actual output)

1. `python3 tools/chartpack/catalog.py --region obx-ne-nc --list` prints the
   intersecting ENC cells with edition/update numbers from the live NOAA catalog.
2. `python3 tools/chartpack/pipeline.py --region obx-ne-nc` completes with
   per-stage logs; pack dir contains manifest with per-file sha256.
3. Corruption test: flip one byte in a tile copy → `verify` reports failure and
   the app state machine goes `failed`, previous pack retained (unit test proves
   the guard, mutation-check the guard).
4. Out-of-sequence update test: synthetic chain with a missing update →
   catalog step REJECTS with a recorded reason.
5. Airplane-mode app run: cold restart with pack active, inspect a sounding,
   an aid, a wreck/danger and a depth area; search by name; route-corridor
   clearance check on a synthetic route crossing a shallow area; coverage-edge
   behavior at region boundary.
6. `npm run typecheck` and `npm test` pass; new tests cover manifest schema,
   state machine transitions, hash verification, and index search.
7. `npx expo export --platform android` bundles without error and the chart
   tab no-pack fallback still renders.
8. Report file exists with NOT RUN / NOT DONE sections filled honestly.
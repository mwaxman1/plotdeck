# Map UX slice 2: drag route points, offline areas, overlay slot, large-font fixes (2026-12-09)

Owner request (2026-12-09, phone not available): do all the remaining UX work that does not need
the S22. Builds on slice 1 (`wp-map-ux-slice1-2026-11-27.md`). No motor path was added or changed.

## What was built

| Item | Where | State |
|---|---|---|
| Draft route points become numbered draggable handles (MapLibre `ViewAnnotation`, long-press then drag) up to 50 points; a drag is one undoable draft edit; the draft bar says how | `app/(tabs)/chart.tsx`, `relocatePoint` in `src/routeDraft.ts` | IMPLEMENTED / UNIT-TESTED |
| Save this area for offline: Layers → `Save this area for offline` (online map types only) opens Offline areas with the visible box; pick 2, 3 or 4 zoom levels more detail; tile count shown, plans over 6,000 tiles refused; download, live progress and real bytes, resume, delete with confirmation | `src/map/offlineAreas.ts`, `src/map/expoOffline.ts`, `app/chart/offline.tsx` | IMPLEMENTED / UNIT-TESTED (planning); native glue NOT RUN |
| Offline pack style uses the live map's exact tile URLs, so saved tiles serve the live map | `offlineStyle` | UNIT-TESTED |
| Boat-data overlay slot: `Depth along track` and `Sonar imagery` listed under Layers → BOAT DATA as UNAVAILABLE with reasons; a depth GeoJSON source and banded circle layer are wired to an empty source until a qualified depth source exists | `src/map/overlays.ts`, `app/(tabs)/chart.tsx` | IMPLEMENTED / UNIT-TESTED |
| Large font: the context bar's tallest size is 45% of the window at <1.3x, 36% at 1.3-1.75x, 28% at 1.75x+ (S22 measured map share 0.195 at 2.0x with 45%) | `barMaxHeight` in `src/chart/chartUi.ts` | IMPLEMENTED / UNIT-TESTED |
| Legend and weather sheets open with `statusBarTranslucent` + `navigationBarTranslucent`, matching the edge-to-edge window, for the S22 observation of the sheet drawn 75dp high for one frame with reduced motion. The cause was never established; this is the most likely one, not a proven fix | `src/chart/ui/ChartChrome.tsx` | IMPLEMENTED / SOURCE-TESTED |

## Commands run (cloud container)

- `npm ci`, `npm run typecheck`: PASS
- `npx vitest run` in `apps/mobile`: 1009 passed, 8 skipped (1017); new `test/mapSlice2.test.ts`, 15 tests
- Mutation checks on `test/mapSlice2.test.ts`, each reverted after, each caught (1 failure each): tile cap
  removed, sheet planning allowed, maxzoom cap removed, sheet metadata accepted, bounds order unchecked,
  invalid drag position accepted, no-move drag recorded, negative depth drawn, overlay available with no
  source, large-font bar share restored to 45%, delete without confirmation

## NOT RUN

- Android build; dragging on the S22 (does the long-press start a drag, does a tap on a handle also add a
  point, handle bitmap rendering); offline download (does MapLibre native expand `{bbox-epsg-3857}` for the
  NOAA WMS in an offline pack), real sizes, cold start with no signal reading saved tiles.
- Map share at 2.0x font with the new bar cap; the legend first frame with reduced motion.
- Depth overlay with real data: no qualified depth source exists (Garmin UHD2 work).

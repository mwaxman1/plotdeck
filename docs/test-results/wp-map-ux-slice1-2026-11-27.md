# Map UX slice 1: map types, search, place card (2026-11-27)

Owner request (2026-11-27): a world-class map that uses or feels like Google Maps, but lets the owner
plot routes and drive the trolling motor. Owner choice on the engine (decision card, 2026-11-27):
**MapLibre + free public layers**, not the Google Maps or Mapbox SDKs.

## What was built

| Item | Where | State |
|---|---|---|
| Map types: Plotting sheet (default, fetches nothing), Satellite (USGS National Map orthoimagery), NOAA chart (NOAA Chart Display Service WMS, layers 0-7, EPSG:3857), Satellite + chart (chart at 75% over imagery) | `src/map/baseLayers.ts`, Layers panel in `app/(tabs)/chart.tsx` | IMPLEMENTED / UNIT-TESTED |
| Choice persisted in settings (`chart.baseLayer`; unknown values fall back to the sheet) | `src/settings.ts` | IMPLEMENTED / SQLITE-TESTED |
| Strip above the map names the online layer and says `not for navigation` | `src/chart/chartUi.ts` `packStrip` | IMPLEMENTED / UNIT-TESTED |
| Floating search box over the map (hidden in the 2-tool underway density) | `src/chart/ui/ChartChrome.tsx` `SearchPill` | IMPLEMENTED / SOURCE-TESTED |
| One search: typed position, marks, routes, catches, chart-pack objects, online places (Photon over OpenStreetMap, debounced 600 ms, bias point rounded to 0.1°) | `src/map/mapSearch.ts`, `app/chart/search.tsx` | IMPLEMENTED / UNIT-TESTED |
| Long-press drops a pin; a search result drops a pin and flies there. Place card: Add mark here, Start route here, Measure from here, Range rings here | `app/(tabs)/chart.tsx` `PlaceCard` | IMPLEMENTED / SOURCE-TESTED |
| Motor on the place card: `Drive motor here`, `Spot-Lock here`, shown disabled with each closed gate's reason; no sender exists | `src/motor/mapActions.ts` | IMPLEMENTED / UNIT-TESTED |

Search no longer needs a chart pack; chart objects are searched only when one is active.
`src/chart/` stays offline (its network guard in `test/chartpack.test.ts` is unchanged); every online
source lives in `src/map/`.

## Commands run (cloud container)

- `npm ci`, `npm run typecheck` (mobile + sync): PASS
- `npx vitest run` in `apps/mobile`: 1000/1000 PASS (new: `test/mapLayers.test.ts`, 15 tests)
- Mutation checks on `test/mapLayers.test.ts`, each reverted after: gate always open (2 fail), empty gate list
  passes (1 fail), bias point not rounded (1 fail), rasters appended over the pack (1 fail), out-of-range
  latitude accepted (1 fail), default layer not the sheet (1 fail)

## Endpoint checks (2026-11-27, fetched from outside the container)

- NOAA `.../MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/MapServer?f=json`: live; layers 0-7 are
  the default-on display groups (8-12 off by default); WMS 1.3.0 GetCapabilities lists `EPSG:3857`.
- USGS `USGSImageryOnly/MapServer?f=json`: live; 256 px cached tiles in 3857, levels 0-23; copyright
  `USDA, USGS The National Map: Orthoimagery`. The `/tile/{z}/{y}/{x}` pattern itself was not fetched.
- Photon `/api/`: NOT RUN (the fetcher was refused by robots.txt); the parser is tested against the
  documented GeoJSON shape only.

## NOT RUN

- Any tile, WMS image or place search from the app; the container has no route to those hosts.
- Android build and S22 render of every map type, search box layout against the tool column at 1.0x-2.0x
  font scale, long-press pin, flight to a search result, offline behaviour with cached tiles.
- Motor: nothing was sent and nothing can be; WP-06b/WP-06c gates unchanged.

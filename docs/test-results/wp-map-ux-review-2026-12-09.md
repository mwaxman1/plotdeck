# Map design review fixes (2026-12-09)

Owner request (2026-12-09): review the design and UX so far, then plan and execute next steps.
Findings and ranking: `docs/ux/12-MAP-DESIGN-REVIEW-2026-12-09.md`. Builds on slices 1 and 2.
No motor path was added or changed: `src/motor/mapActions.ts` gained one pure function that words
the disabled row's reason; it has no imports and no sender.

## What was changed

| Finding | Change | Where | State |
|---|---|---|---|
| F1 | Search box in PLANNING only, in place of the column's Search tool; scale bar positioned below the box | `app/(tabs)/chart.tsx`, `toolColumn` in `src/chart/chartUi.ts`, `SEARCH_BOX_CLEARANCE` in `src/chart/ui/ChartChrome.tsx` | IMPLEMENTED / UNIT + SOURCE-TESTED |
| F2 | Motor actions on the place card are one `DisabledRow` with the next closed gate as its reason; no pressable element carries a motor label | `mapMotorBlockedReason` in `src/motor/mapActions.ts`, `PlaceCard` in `chart.tsx` | IMPLEMENTED / UNIT + SOURCE-TESTED |
| F3 | `panel` halos under every own-data line and under the no-go and catch rings; draft casing 7 | `haloWidth`, `DRAFT_CASING` in `src/chartControls.ts`; layers in `chart.tsx` | IMPLEMENTED / UNIT + SOURCE-TESTED |
| F4 | Follow own ship after Recenter on a current fix; a pan stops it, a pinch near the centre does not; never a stale fix | `followTarget`, `followSurvives` in `src/chartControls.ts`; `chart.tsx` | IMPLEMENTED / UNIT + SOURCE-TESTED |
| F5 | Place card: Close as a tool at the top, actions two to a row, "Add mark here" saves on the tap (a place result keeps its name) | `PlaceCard`, `saveMarkAt` in `chart.tsx`; `pairs` in `src/map/placeCard.ts` | IMPLEMENTED / UNIT + SOURCE-TESTED |
| F6 | One card for a pin, a search result and a single tapped mark or catch, with Open first; no "Add mark here" on a saved mark; search results carry the item's id | `soleOwnPick`, `pinTarget` in `src/map/placeCard.ts`; `app/chart/search.tsx` | IMPLEMENTED / UNIT + SOURCE-TESTED |
| F7 | Map types as a two-by-two grid with one description line; Offline areas reachable from every map type | `LayersPanel` in `chart.tsx` | IMPLEMENTED / SOURCE-TESTED |
| F8 | Legend lists the pin | `legendItems` in `src/chart/chartUi.ts` | IMPLEMENTED / UNIT-TESTED |
| F9 | "Choose a map type" on an empty first run of the plotting sheet | `firstRunMapHint` in `src/map/placeCard.ts` | IMPLEMENTED / UNIT-TESTED |

## Commands run (cloud container)

- `npm run typecheck` (repo root): PASS
- `npx vitest run` in `apps/mobile`: 72 files, 1026 passed, 8 skipped (1034). New `test/mapReview.test.ts`
  (15 tests); edits to `chartScreen`, `chartUi`, `mapLayers`, `mapSlice2` and `icons` tests.
- Mutation checks, 26, each applied alone, run against the five map test files and reverted; each
  made at least one test fail: follow a stale fix; follow while off; follow survives any gesture;
  stale Recenter turns follow on; pan does not stop follow; halo no wider than its line; draft
  casing back to 5; route halo layer removed; catch under-ring in the ring's own colour; no recorded
  gates treated as a pass; blocked reason always null; motor row replaced by a button; single pick
  ignores chart objects under the tap; single pick accepts any kind; single pick accepts an overlap;
  empty id treated as a target; column repeats Search beside the box; legend drops the pin; legend
  not told about the pin; first-run hint ignores the map type; first-run hint ignores plotted data;
  scale bar left under the box; search box in every density mode; search result drops the item id;
  "Add mark here" offered on a saved mark; Close removed from the top of the card.

## NOT RUN

- Any Android or iOS build; any render on the S22 or an emulator. Every visual claim in the review
  is a reading of source.
- Whether MapLibre applies `scaleBarPosition` on Android as documented; compass position against
  the tool column.
- Halo legibility on live imagery; follow under way (gesture reporting for a pinch, the 48 dp slop,
  the hold during the Recenter fly-to); the hollow pin ring over a saved mark.
- Everything listed NOT RUN in the slice 1 and slice 2 reports is still NOT RUN.

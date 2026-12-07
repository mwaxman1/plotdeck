# Slice 3 — UX state fixtures

September 28, 2026. Branch `slice3-ux` from `main` `c0fe751`. Plan: [12 slice 3](../build/12-slice-plan-2026-09-28.md). No APK was built and no device or emulator was used; there is no APK hash for this slice.

## Built

- `apps/mobile/src/ui/uxState.ts`: `UxState`, a union of the five states `loading`, `unavailable`, `stale`, `failed` and `simulated`. No state has a slot for a placeholder number. `uxStateText` gives the honest label: `waiting`/`loading…`, `—` or the reason, `STALE <age> · <value>` (the age comes from `formatAge`), `FAILED: <class>`, `SIMULATED · <value>`. `uxStateColor` maps each state to a palette token: error for failed, warning for stale and simulated, secondary for the rest.
- `Row` (`value`) and `Notice` (`text`) in `src/ui/Blocks.tsx` now accept a `UxState` as well as a string. Existing string callers render exactly as before. `Notice` picks an icon for each state, and a `failed` state that carries `retry` also renders a `Retry` button.
- `src/status/statusModel.ts` adds a `failed` position status (`FAILED: <class>`) and `POSITION_EXPIRED_MS` (10 min). Beyond that age, or when the age is not a finite number, the chip shows `unknown`. Before this change a NaN age rendered as `NaNs`. `StatusRegion` shows `unknown` and `FAILED…` positions in the warning color.
- `apps/mobile/test/fixtures/ux-states.ts` is a synthetic catalog with one fixture per state and the label each block must show. The only position in it is 0.5/0.5. `findRealCoordinates` rejects any `{lat, lon}`, or any string `parseLatLon` accepts, that falls inside the OBX box (34.5–36.7 N, 75.2–76.8 W).

## Blocks × states

| Block | loading | unavailable | stale | failed | simulated |
|---|---|---|---|---|---|
| `Row` | added | added | added | added | added |
| `Notice` | added | added | added | added (+ Retry) | added |
| `StatusRegion` | existed (`waiting`) | existed (`—`) | existed (`STALE`); `unknown` after expiry added | added (`FAILED: …`) | existed (`SIMULATED`) |

The other blocks in `Blocks.tsx` are not in the matrix. `Screen`, `Panel`, `Heading`, `Body`, `SecondaryText`, `AppButton`, `ToolButton`, `Field`, `ListRow`, `OptionButton`, `DisabledRow` and `EmptyState` only lay out text that the caller supplies, and none of them displays a measured value. `CapabilityStatusRow` uses the six capability words from slice 2.

## Checks

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | 26 files, 248 tests passed (baseline 25 / 220). `routes.test.ts` (five tabs) passes |
| `python3 -m unittest discover -s tests -p 'test_*.py'` | 52 tests OK (not touched; regression only) |

`test/ux-states.test.tsx` renders each block × state (15 cases) through a shallow walker. `react-native`, `@expo/vector-icons` and the safe-area context are mocked, and `useState` keeps its initial value. For each case the test asserts the expected label and that no bare `0`, `0.0` or `-1` is present. `vitest.config.ts` now includes `*.test.tsx`.

### Mutation checks (guard removed → test fails, then restored)

| Mutation | Result |
|---|---|
| `findRealCoordinates`: `{lat, lon}` check removed | 1 failed |
| `findRealCoordinates`: string check removed | 1 failed |
| OBX position (35.25, −75.53) planted in the catalog | 1 failed |
| position expiry guard removed | 1 failed |
| `Notice` Retry removed | 1 failed |
| `failed` → error color removed | 1 failed |
| `unavailable` default `—` → `0` | 1 failed |
| `SIMULATED` word removed | 3 failed |
| `StatusRegion` `unknown` / `FAILED` warning removed | 1 failed each |

## NOT RUN

- A real React Native render of any block (Android/iOS, emulator, S22, iPhone). The tests use a shallow walker with mocked host components. They do not cover layout, font scaling or how the Retry button looks.
- No screen passes a `UxState` yet. Wiring weather, chart-pack and sync screens to it belongs to later slices (5, 11, 15).
- `src/state/Position.tsx` still reports a `watchPositionAsync` error as `denied`. The new `failed` status is not produced yet, because changing `PositionState` affects the chart and trips screens.

# D4 live-sonar boundary — 2026-09-29

Branch: `slice-d4-sonar-boundary`.

## Features

| Files | Tests | Status |
| --- | --- | --- |
| `apps/mobile/src/sonar/live.ts` | `sonar-live.test.ts`: open, close, delivery subscription and backpressure signal all return `disabled` with the same human-readable reason; source guard rejects network primitives and host:port literals | **PASS — disabled by design** |
| `apps/mobile/src/sonar/live.ts` | `sonar-live.test.ts`: arrival clock, distinct out-of-order/stale rejection, bounded drop-oldest queue, queue depth and wait, per-drop reasons/counts, degradation after the fourth drop | **PASS — pure contract only** |
| `apps/mobile/app/boat/sonar-live.tsx`, `app/(tabs)/boat.tsx`, `app/_layout.tsx` | `sonar-live.test.ts`: read-only screen and route; `routes.test.ts`: five tabs remain pinned | **PASS — read-only display** |
| Existing `src/status/capability.ts` row | `sonar-live.test.ts`, `capability.test.ts`: observation is separate from maturity; `Live sonar / side-scan` remains `NOT BUILT`; six-word vocabulary passes | **PASS — live capability NOT BUILT** |

No D3 bundle, importer, waterfall or annotation file was changed. No motor, transport or `evidence/` file was changed.

## Commands and observed results

| Command (repo root) | Real result |
| --- | --- |
| `npm run typecheck` | **exit 0** — `tsc --noEmit`, no diagnostics |
| `npm test` (first full run) | **exit 0** — 46 files, **606 tests passed**, 0 failed |
| `npm test` (run concurrently with typecheck) | **exit 1** — 605 passed, 1 existing `chartpack.test.ts` archive-install test timed out at 5 seconds |
| `npm test` (final, run alone) | **exit 0** — 46 files, **606 tests passed**, 0 failed |

Baseline was 597 passing tests; this slice adds 9, for **606**.

## Guard mutation checks

Temporary mutations were applied one at a time, tested with `npx vitest run … -t …` from `apps/mobile`, and restored. Each relevant test exited **1 with an assertion failure**. Mutations covered all four adapter entry points returning success; insertion of `fetch(`; equal arrival acceptance; stale-limit acceptance; queue-cap overflow; latency-limit discard; dropped counter removal; degradation threshold changed from 3 to 4; queue policy and drop reason changes; capability promotion; a seventh capability word; and a sixth tab route. The restored source then passed both root gates above.

## NOT RUN

- Live stream: **NOT RUN**. No live stream exists in this slice.
- Endpoint discovery or measurement: **NOT RUN**. No endpoint, address or connection was added.
- Real GT56 channel or decoding: **NOT RUN**. No real GT56 channel exists or was decoded here.
- S22, iPhone, plotter and native build: **NOT RUN**.

The live-sonar adapter boundary is **disabled by design**. Its numeric limits are supplied only to pure tests; they are not measured frame rates or latency claims.

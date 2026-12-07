# WP-11 follow-up — GPX round-trip comparator and PR checks

September 25, 2026. This pass adds a file-to-file comparator to make the next UHD2 test reproducible. It does not prove the plotter imported or exported either file. The operator must separately record the actual transfer path and visible plotter result.

## Built

- `compareGarminRoundTrip` compares waypoint/route/track counts, names, route point order, coordinates (bounded 0–10 m caller tolerance, default 2 m) and track timestamps. Invalid/skipped items fail equivalence. Metadata-loss notices remain visible.
- GitHub Actions PR/push check runs clean install, TypeScript, mobile tests, protocol-tool tests and both JavaScript bundle exports. It does not substitute for native EAS builds.

## Local checks

| Check | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm test` | PASS — 165 tests in 19 files |
| Python protocol suite | PASS — 52 tests, 1 skipped. Printed `FAIL` examples are intentional rejection fixtures. |
| Expo iOS JavaScript export | PASS |
| Expo Android JavaScript export | PASS after running it separately; the first attempt collided with concurrent iOS export to the same `dist` directory and exited `EPERM`. |
| GitHub Actions hosted run | NOT RUN at authoring time |
| Native Android/iOS build/install | NOT RUN |
| UHD2 file round-trip | NOT RUN |

The comparator is a review aid, not a certified chart/route validator. Point-order changes are reported even when every coordinate still exists. No motor access, plotter write or sonar interface was added.


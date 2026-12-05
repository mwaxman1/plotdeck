# WP-UX first implementation pass — Chart, routes, trips and status

September 25, 2026. Local source snapshot only; not committed, deployed or tested on a phone. This report records what was actually checked. It does not replace the WP-01 or WP-04 reports for their earlier builds.

## Built

- Compact, tappable status rail with build mode, position freshness and explicit `NO CONTROL`; a dismissible sheet preserves all six source/status values and explains unknowns. The existing SIMULATED banner remains.
- Chart's no-chart-data warning is compact but inspectable. The details explicitly state that the plotting sheet contains no coastline, depths, hazards or aids and is not a navigation chart. Drafting has a clear advisory state and a prominent review action.
- Route editor has an immediately legible draft/revision state, distance and waypoint summary, a separated edit toolbar, easier-to-scan numbered waypoint rows, and a Save action fixed below the scrolling form. Every edit still persists as a draft; Save still validates and commits immutable revisions.
- Active trip emphasizes elapsed effort and Mark catch. Catch is still captured at tap time, with a confirmation that states the captured position or lack of one; details remain optional.
- Filled primary buttons and panels were added to shared UI components. Day/night action text contrast has an automated check.

## Checks

| Check | Result |
| --- | --- |
| TypeScript typecheck | PASS |
| Unit/regression tests | PASS — 137 tests in 16 files |
| Android JavaScript bundle export | PASS (`EXPO_NO_TELEMETRY=1`) |
| iOS JavaScript bundle export | PASS (`EXPO_NO_TELEMETRY=1`) |
| Android native build or install | NOT RUN |
| iOS native build or install | NOT RUN |
| Rendered emulator screenshot review | NOT RUN for this pass |
| Real Samsung S22 / iPhone screenshot and task review | NOT RUN |
| TalkBack, VoiceOver, 200% text, rotation, keyboard, glare and wet/glove checks | NOT RUN |
| Live motor command or device connection | NOT RUN — no motor transport in this build |

The successful exports verify JavaScript bundling, not native linking or on-device behavior. The source is a downloaded snapshot without an authenticated Git checkout; these edits are not in GitHub.

## Open UX risks and next gate

1. Measure the actual Chart viewport on both phones; the compact rail, sheet warning and bottom draft panel must not crowd out the map. Confirm the status rail wraps without obscuring labels at large text.
2. Inspect the route footer with the keyboard open, landscape orientation and long waypoint names; verify all waypoint actions remain reachable and Save is not duplicated or covered.
3. Walk through a three-point route and a positionless catch on real S22 and iPhone. Verify focus order, feedback and restart persistence.
4. Capture day/night screenshots of empty, permission-denied, stale-fix, draft, active-trip, capture-success and status-detail states. Log and fix clipping, contrast and reachability findings.
5. Continue the visual-system pass on Library, Crew, Boat, import/export and error states. A chart pack and native device integrations remain separate unfinished work packages.

This is a functional first pass, not a polished or trial-ready release. No chart coverage, live Garmin data, voice, crew sharing or motor control was added.

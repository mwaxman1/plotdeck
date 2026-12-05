# WP-10 advisory route screen — 2026-09-27

## Implemented

- Saved multi-waypoint route revisions can open a foreground-only guidance screen.
- Starting freezes the route revision and joins from a fresh, accuracy-qualified phone fix.
- The screen shows target, distance, bearing, cross-track status and a bounded event journal.
- Stale/missing position pauses guidance. Resume and skip require explicit user actions. Leaving the screen ends the in-memory session; there is no background or automatic resume.
- This screen has no motor dependency, command transport or route-authority escalation.

## Automated checks

- Local `npm run typecheck`: PASS after adding the screen.
- Local `npm test`: 176/176 PASS on the pre-chart-pack feature snapshot. Existing `routeGuidance.test.ts` exercises the pure route-state engine.
- Integrated GitHub CI and installable Android/iOS builds: NOT RUN for this screen at the time of writing; record their specific source SHA separately.

## Not tested / not done

- S22 and iPhone installation, foreground/background interruption, GNSS multipath and outdoor readability: NOT RUN.
- Live motor execution: NOT BUILT and deliberately not implied by advisory status.
- Persistent guidance journal and recovery after app restart: NOT BUILT. A restart discards the session by design.


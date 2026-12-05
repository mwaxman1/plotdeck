# WP-10 first pass — advisory multi-waypoint engine

September 26, 2026. This is a pure TypeScript planning/observation component, **not** a live route controller.

## Implemented

- An immutable snapshot of a saved route revision and explicit joining leg from a qualified position fix.
- Distinct planned, running, paused and completed phases. Start and resume require explicit calls; stale, inaccurate, invalid or out-of-order positions pause guidance, without auto-resume.
- Geodesic distance/bearing using the app's WGS84 inverse, advisory cross-track/along-track projection, off-track flag, and two distinct in-order arrival fixes before advancing one waypoint.
- Explicit paused-state skip with a reason and a bounded transition journal. No motor, Bluetooth, cloud, voice or actuator import or command output.

## Verification

`npm run typecheck` — PASS. `npm test` — PASS, 176 tests across 21 files at this handoff, including six new guidance tests for revision/fix requirements, sequential arrivals, stale/out-of-order pause, cross-track, skip/resume and invalid input. No native or physical test was run for this component.

## NOT DONE / NOT RUN

- Route screen integration, saved-session persistence, real GPS replay and chart overlays.
- Native-owned motor authority, heading/speed sensing, safe-off and independent failure behavior. Those require a verified command/session contract and physical tests; the advisory engine cannot enable them.
- Long-leg/polar precision qualification, outdoor UX and device battery impact.

The output is a navigation aid only. It neither proves chart safety nor commands the motor.


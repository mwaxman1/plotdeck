# WP-11 partial implementation — Garmin GPX file exchange

September 25, 2026. Local source snapshot only. Not pushed to GitHub, installed on a phone, or connected to the plotter.

## Built

- Boat → Garmin shows independent status for local GPX, exact-plotter round trip, live instruments, recorded sonar, live imagery and plotter control.
- A saved mark, saved route revision, or trip track can be exported alone as a GPX 1.1 file through the system share sheet. Route drafts are excluded; the app identifies the exported revision and field loss. It reports only that a file was created and a share sheet opened, never that Garmin imported it.
- The existing reviewed importer now accepts a valid, timestamped one-segment GPX track as a separate finished trip, alongside waypoints and routes. It rejects malformed, out-of-order, multi-segment or over-50,000-point tracks whole and reports why. Exact duplicate tracks already on the phone are skipped. The import remains one transaction.
- Imported trips are visibly marked `Imported GPX track`; catches, effort metadata and point accuracy are not fabricated.

## Verification

| Check | Result |
| --- | --- |
| TypeScript typecheck | PASS |
| Unit/regression tests | PASS — 144 tests in 17 files at this package's first report, including oversized-track rejection and transaction rollback (suite later reached 160 with WP-07 tests) |
| Android and iOS JavaScript bundle exports | PASS |
| Native Android/iOS build and install | NOT RUN |
| Exact ECHOMAP UHD2 92sv waypoint, three-point route and track round trip | NOT RUN — plotter and phones unavailable here |
| ActiveCaptain/card handoff, duplicate/merge behavior on plotter | NOT RUN |
| GT56 recording decoder or live sonar | NOT BUILT |
| GitHub publication | NOT DONE — connected GitHub app cannot see `mwaxman1/plotdeck`; local Git has no usable credentials |
| Guard mutation checks for the new importer | NOT RUN |

The GPX parser tests include a Garmin-style namespaced waypoint fixture. That is not an exact-device export or import test. The successful mobile exports verify JavaScript bundling, not native linking or on-device behavior.

## Required physical gate

Back up the plotter’s existing user data. Transfer one uniquely named waypoint, one three-point saved route and one short track; verify names, point order and coordinates on the UHD2. Export each back and compare with PlotDeck. Test the share-sheet path separately on S22 and iPhone, and use a supported card/file route if direct handoff is unavailable. Do not replace the plotter library or interpret GPX as a motor command.

Recorded-sonar replay requires a user-owned UHD2/GT56 recording. Live sonar/side-scan requires a demonstrated accessible stream; it remains an unproven separate experiment. The current installation has no NMEA 2000 backbone or phone feed, so no live instrument claim is made.

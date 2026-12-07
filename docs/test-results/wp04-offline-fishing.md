# WP-04 (first slice) — offline plotting sheet, routes, trips and catches

Actual results only. Anything not executed is marked NOT RUN; anything not built is NOT DONE.

Status: **built, verified on an Android 14 emulator at S22 geometry, COMMITTED, NOT DEPLOYED.**
Reviewed in [PR #1](https://github.com/mwaxman1/plotdeck/pull/1).
No S22 or iPhone run. No motor transport exists; no command can reach a motor.

## What this slice adds

- **Motor panel fixture replay (read-only).** The eight audited button identities and the
  tap-for-tap outcome of the WP-00 map run (with its silent null control tap) and shuffled
  verify run, copied from `protocol-profile.json` / `verification-report.json`. A test fails
  if the app copy drifts from those files or if frame bytes/payloads appear in the app.
- **Plotting sheet (Chart tab).** MapLibre React Native 11.4.0 with a blank offline style:
  no tiles, glyphs or sprites are fetched. A persistent notice says there is no chart pack,
  coastline, depths, hazards or aids. Draws saved routes, the route being drafted, marks
  (no-go styled apart), located catches, the active trip's track and own ship (hollow ring).
  Tap a feature to inspect it (overlapping items are listed, not silently picked);
  long-press adds a hand-placed mark; scale bar and compass shown; north-up only.
- **Own-ship position.** Foreground-only `expo-location`. Permission is requested only when
  the user taps "Turn on position". Fixes are validated (range, finite, reordered samples
  dropped). The POS status chip shows real fix age, `STALE` after 30 s, `waiting`, `denied`.
- **Routes.** 1–100 ordered points; add by typed coordinates (DDM/DMS/decimal with live
  preview and explicit errors), own-ship position, or taps on the sheet; rename, move
  up/down, remove, reverse, undo/redo; per-leg geodesic distance and true bearing (WGS84
  Vincenty). Every edit persists as a draft; saving writes an immutable revision (DB
  triggers reject UPDATE/DELETE). Invalid routes (empty, >100, invalid or coincident
  points, unnamed) stay drafts with the reasons shown. All legs are labelled advisory /
  manual transit.
- **Trips and catches.** One active trip (unique index). Effort timer counts zero-catch
  time; catch-per-hour shown only for trips of 15 minutes or more. "Mark catch" stores the
  tap time and the fix at that moment (or no position); a trigger makes capture
  time/position immutable while details (species, count, length, kept/released, bait,
  technique, notes) stay editable. Mark spot; track recording of every fix while the app
  is open.
- **Library.** Offline search over routes, marks, catches and trips (LIKE wildcards
  escaped); recoverable deletion with a Deleted list and restore.
- **GPX.** Export marks, latest route revisions and trip tracks through the share sheet.
  Import waypoints and routes with a preview: duplicates (same name and coordinates) are
  skipped and counted; invalid waypoints skipped; routes with any invalid point or more
  than 100 points skipped whole (never truncated); tracks counted but not imported; dropped
  GPX fields listed. DOCTYPE/entity declarations, invalid XML and files over 20 MiB are
  rejected. The import is one transaction.
- **Restart review** now also shows the active trip and the position setting.

## Build identity

| Item | Value |
| --- | --- |
| APK | `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` (local, not committed) |
| SHA-256 | `46a9df3362ccb8ab3daa979ec7c44eb89c59e56abf4a9126482a1f186900443a` |
| Size | 155,058,432 bytes |
| Profile | `preview-sim`, local Gradle (`APP_ENV=preview-sim ./gradlew assembleRelease`), no EAS |
| App id / version | `app.plotdeck.mobile` 0.1.0, minSdk 24, targetSdk 36 |
| New native deps | `@maplibre/maplibre-react-native` 11.4.0, `expo-location` 57.0.20, `expo-file-system` 57.0.7, `expo-sharing` 57.0.22; JS: `fast-xml-parser` 5.11.1 |

`aapt dump permissions`: `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION` (new, foreground),
`ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE` (added by MapLibre), plus the WP-01 set. **No**
Bluetooth, microphone, background-location or foreground-service permission.

## Gates

- `npm run typecheck`: exit 0. `npm test`: **133 tests in 16 files**, exit 0 (63 before).
- New logic was proven able to fail by mutation: geodesy (flattening, antipodal fallback,
  minutes ≥ 60, hemisphere sign), route edits (redo after edit, numbering, coincident check,
  100-point cap, move), schema invariants (revision triggers, one-active-trip index, capture
  trigger on every capture column, LIKE escaping, draft cleared on commit), GPX (DOCTYPE
  guard, 100-point cap, reshaping a broken route, silent field loss, non-atomic import),
  motor replay (reordered tap). One mutation survived and is explained: removing `PRAGMA foreign_keys = ON` from
  the test adapter changes nothing because better-sqlite3 enables foreign keys by default;
  the pragma matters for expo-sqlite on the device, where it is set.
- `npx expo export --platform android`: exit 0 (`entry-*.hbc` 3.7 MB).
- `git diff --check`: clean. Python protocol suite: 52 tests OK. Evidence files untouched.

## Independent verification

A separate verifier agent, given only the commit range and 14 falsifiable criteria (no
reasoning trail), returned PASS on `5007438`. It re-ran every commit's typecheck/tests,
repeated the schema and GPX mutations, and checked the geodesy against its own Vincenty and
an ODE integration (agreement under 1 mm). Its three non-blocking findings were handled:
the capture-trigger test now probes all six columns (four previously undetected removals
now fail); the GPX character-vs-byte bound is documented (bytes are checked on the file
first); the stale-editor path was real and is defect 11 below. A second independent
verifier then returned PASS on the follow-up commit (`9b014f4`: all six capture-column
mutations detected, re-read on focus and `dismissTo` confirmed in code). It found one more
edge case, fixed in the next commit: the chart kept an equal-looking in-memory draft from
a different route, so redo could write route A's points into route B (established from the
code: two empty drafts both serialize to `[]`). The draft is now only kept for the same
route (a pure `resync()` shared by the editor and the chart, unit-tested and mutation-checked);
on the rebuilt APK, Redo in a fresh route after undoing in another adds nothing.

## Emulator runs (Android 14 x86_64, `wm size 1080x2340`, density 480 = 360×780 dp)

Driven with `adb` + `uiautomator dump`; screenshots were captured and looked at.

| Step | Observed |
| --- | --- |
| `pm clear`, airplane mode on, cold start | Chart tab, banner, two status rows, POS `—`, "Position off — no location permission requested", **no permission prompt**, no FATAL |
| Library → New route → three typed DDM points → Save revision | "Saved revision 1"; leg 1 = 1.44 nm 051°T (hand check: 0.9′ N, 1.5′·cos 41.5° ≈ 1.12 nm E) |
| Force-stop, relaunch | Review screen first (now listing active trip and position); after Continue, Library shows `Route 1 · 3 points · revision 1` |
| `emu geo fix`, tap "Turn on position" | OS dialog appears only now; after "While using the app": POS `0s`, `41°30.720′N 070°37.500′W ±5 m`, route and own ship drawn |
| Start trip, Mark catch | Catch stored with tap time, position, ±5 m, fix age 0 s; track points counted (19 after ~20 s) |
| Catch details | Species/count/length/released saved; capture block shown read-only |
| End trip | Listed under past trips with duration and count |
| Tap a waypoint / a mark on the sheet | Inspection card; mark: `0.26 nm 023°T from own ship` (hand check agrees) |
| Long-press the sheet | "Add a mark here?" with coordinates and "no measured accuracy"; mark screen shows source "placed by hand" |
| Motor panel | 8 identities; map run 9 taps incl. `null control tap · no identity · PASS`; verify run 8 taps, all PASS |
| Airplane-mode cold start with data | Sheet, route, mark and own ship render; library intact |
| Import `garmin-test.gpx` (synthetic fixture) via system picker | Preview: 2 new waypoints, 1 route, "Skipped waypoint FIXTURE Bad", "1 track … not imported", "Fields not kept: sym"; import done; re-import: 2 duplicate waypoints + 1 duplicate route skipped |
| Export GPX | Android share sheet with `plotdeck-2026-09-25.gpx` (dismissed, nothing sent) |
| Offline search | `route 2` matches only Route 2 |
| Night palette, moving fixes during a trip | Track drawn as a line into own ship |
| Font scale 1.4 | Status reflows to four rows, nothing truncated; route editor rows fit at 360 dp, controls ≥ 48 dp |
| Landscape | Map on the left, controls in a scrolling side column |

## Defects found on the device and fixed in this slice

1. Feature taps never selected anything: the source's press event bubbles to the map's
   `onPress`, which cleared the selection. Reproduced with logging; the map handler now
   ignores bubbled events (they carry `features`).
2. Any `line-dasharray` made the whole line layer disappear, so drafts and tracks were
   invisible. Reproduced by toggling only that property; lines now differ by width/color.
3. Rendered-feature queries returned the same waypoint twice (once per tile); picks are
   de-duplicated.
4. First tap on a button while the keyboard was up only dismissed the keyboard;
   `keyboardShouldPersistTaps="handled"` on the shared screen.
5. The two new review rows pushed "Continue locally" below the fold (a WP-01D regression);
   the button now sits under the facts panel (`[48,1710][1032,1854]`, safe bottom 2268).
6. The map collapsed to zero height in phone landscape; controls move beside it.
7. The MapLibre scale bar was hidden under a floating notice; notice and controls are now
   stacked around the map instead of floating over it.
8. A draft identical to the latest revision counted as unsaved work (saving would write a
   duplicate revision); `saveDraft` now drops it (unit test added).
9. Catch-per-hour from a two-minute trip read `45.6/h`; rates now need 15 minutes of effort.
10. "GPX exported" appeared after a cancelled share; it now says the file was created.
11. (Raised by the independent verifier, then reproduced here.) "Add on chart" used
    `router.navigate`, which pushed a second copy of the tabs over the editor. Back then
    reached a stale editor showing 2 points while the stored draft had 4, and editing
    there would have overwritten the chart-added points. It now uses `router.dismissTo`,
    and both the editor and the chart re-read the stored draft on every focus. Re-run:
    Back goes chart → exit, and a point removed in the editor is gone when drafting
    resumes on the chart.
12. **Crash (found while re-testing on the emulator):** `NativeDatabase.prepareSync has been
    rejected → NullPointerException` killed the app minutes after it had exited to the
    launcher and been relaunched in the same process. Cause, established by instrumenting
    the open: the app provider opened `plotdeck.db` again whenever React re-ran its memo or
    the activity was recreated in a live process (3–4 opens per process observed). On
    expo-sqlite 57 for Android those wrappers share one cached native connection, and
    garbage-collecting a stale one runs `sharedObjectDidRelease()`, which closes it under the
    live one (read in the installed `SQLiteModule.kt`/`NativeDatabase.kt`; same analysis as
    boardsesh/boardsesh#5410, while expo/expo#50432 reaches the same error via host
    teardown). Reproduced on the unfixed build (crash within about a minute of
    exit/relaunch cycles plus tab switching). Fix: one module-scope wrapper per JS runtime.
    Re-run of the same procedure (4 activity recreations, 4 exit/relaunch cycles, 29 rounds
    of tab switching over 6 minutes): 1 native open, no crash. A test fails if the adapter
    opens a second wrapper.

## NOT RUN

- **S22**: not attached during this session (`adb devices` listed only the emulator). All
  S22 install, GPS, landscape and airplane-mode checks NOT RUN.
- **iPhone / iOS build**: NOT RUN (no device or signing path). MapLibre and location config
  are cross-platform but unverified on iOS.
- **Real GNSS**: positions came from `emu geo fix`; accuracy/age behaviour on real hardware
  NOT RUN. Eight-hour track load and 100,000-point rendering NOT RUN.
- **Garmin round trip (WP-11)**: the GPX fixture is synthetic; no plotter involved.

## NOT DONE (remaining WP-04 scope)

- **Chart pack pipeline, manifest, offline pack lifecycle, chart object inspection,
  coverage/scale/datum display (MAP-01/03/04/07/08).** Needs a named coastal region; per
  `docs/build/04` no location is assumed. The sheet deliberately shows no base chart.
- Layer toggles (MAP-02), course-up (MAP-05), measure tool and range rings (MAP-06).
- Insert between points, route duplicate/folders/tags, track-to-route draft (RTE-01/05).
- Track import from GPX; photos/audio on catches (FSH-03); local backup/restore (FSH-06).
- Background track recording (deliberately foreground-only; no background permission).

## Known limits

- MapLibre's built-in scale bar uses the device locale's units (ft/mi here), not the
  nautical-mile setting, and its dark text is hard to read on the night palette.
- The chart shows only the active trip's track.
- Tracks store every fix (~1 Hz) and draw them unsimplified.
- If the OS cannot report a picked file's size (`File.size` is 0), the byte check passes
  and only the 20 Mi-character bound in `parseGpx` applies, after the file is read.

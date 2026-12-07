# UX-0 Stage 3 — device qualification

**Date:** 2026-11-26
**Branch:** `claude/ux-stage3` (base `claude/ux-stage2`)
**Spec:** `docs/ux/02-FEATURE-SET.md` §5 Stage 3; hard question H in `docs/ux/09-GATE.md`
**Result:** Session A partly run on the S22 on 2026-11-26 (A1, A2, A8 partial, A10, A12, A13): two
pass, three fail, one partial. Everything else is **NOT RUN**: no plotter, boat or outdoor session took
place. No emulator was used. Results below are for the build recorded under "Session A run record" only.

## Why there is no code in this stage

Stage 3 is specified as "No new interface". What remains for each of its features is evidence from a
device. A simulator or emulator pass is never an S22 pass (`CLAUDE.md`), so this stage cannot be
finished on a build host. This branch adds this file and no application code.

## Before any session

Record these at the top of the results table for each session. A session without them does not count.

| Field | How |
|---|---|
| Commit | `git rev-parse HEAD` on the branch that was built |
| APK | `sha256sum app-release.apk` and its size in bytes |
| Installed bytes | pull the installed APK back and hash it, as in `wp13-s22-real-device-2026-09-29.md`: `adb -s <serial> shell pm path app.plotdeck.mobile`, then `adb pull` that path and `sha256sum`. It must match the APK line |
| Device | `adb -s <serial> shell getprop ro.product.model` and `ro.build.version.release` (the S22 last recorded is `SM-S901U`, Android 16) |
| Build mode | `preview-sim` or `preview-live`, read off the banner on screen |

Build, from `README.md` "Build and test":

```
cd apps/mobile
npm run prebuild:sim                 # or the preview-live equivalent
echo "sdk.dir=$ANDROID_HOME" > android/local.properties
cd android && APP_ENV=preview-sim ./gradlew assembleRelease
adb -s <serial> install -r app/build/outputs/apk/release/app-release.apk
```

Screenshots: `adb -s <serial> exec-out screencap -p > <file>.png`. Hierarchy dumps (for H7 target
sizes and H11 strings): `adb -s <serial> shell uiautomator dump /sdcard/d.xml && adb -s <serial> pull /sdcard/d.xml`.
File screenshots under `docs/test-results/ux0-stage3/<session-date>/` with the state ID in the name.

## Session A — bench, at a desk (S22 over USB)

Everything here needs only the phone and a computer.

| # | Feature | Procedure | Pass condition | Result |
|---|---|---|---|---|
| A1 | F-FND-04 build-mode labels at 1.4× | `adb shell settings put system font_scale 1.4`; relaunch; screenshot Chart, Boat, Motor panel, Motor link diagnostics | `SIMULATED` banner whole and unclipped on every screen; status rail slots 1–3 on the first row (H3) | **PASS** for the pass condition. Banner wraps to two lines, unclipped; rail on one row. Defect: pack strip text ellipsised and the Chart layers button half hidden behind the strip |
| A2 | F-FND-04 at 200% | `font_scale 2.0` (the Android 14+ maximum); same screens | banner whole; every control reachable by scrolling; no overlap (H4) | **FAIL.** Banner whole (pass). Status rail wraps to two rows (`SIMULATED POS –` / `NO CONTROL`); tab labels truncate (`Cha…`, `Libr…`) and run into the system nav bar; Chart layers almost hidden |
| A3 | F-MAP-02 pack install | build a pack on the computer with `python3 tools/chartpack/pipeline.py --region obx-ne-nc`; `adb push` the `.plotpack` to `/sdcard/Download/`; Chart packs → install from the file picker; verify; activate; install a second version; roll back | each step's row on the Chart packs screen shows the pack, editions, datum and size from the manifest; roll back restores the earlier version and its `Activated` time; Chart draws the pack | NOT RUN |
| A4 | F-MAP-02 bad pack | push a copy of the `.plotpack` with one byte changed; install it | install refused with the verify reason; the active pack is unchanged | NOT RUN |
| A5 | F-MAP-05 search timing | with the pack from A3 active, search for a named light and a wreck in it; time from the last keystroke to results with a screen recording (`adb shell screenrecord`) | results listed with their source; record the measured time (no pass threshold is set in the spec, so the number is the result) | NOT RUN |
| A6 | F-RTE-05 GPX import | `adb push` three files to `/sdcard/Download/`: a valid GPX with waypoints, a route and a track; a Garmin-style file with namespaced extensions; one with an over-limit track. Import each from the file picker | the review lists exactly what is kept and dropped (dropped Garmin fields named); the over-limit track is refused whole, not truncated; nothing is written before the user confirms | NOT RUN |
| A7 | F-FSH-03 camera and gallery | during a trip, add a catch; `Take photo` (grant camera from the system prompt on the tap); then `Choose photo` from the gallery | photo attached to the catch's original time and place; the original lands in `<document>/media`; nothing leaves the device | NOT RUN |
| A8 | F-FND-05 dusk | Boat settings → Palette `Night`; room lights off; screenshot every Session A screen | every state word legible; greyscale copy shows no state carried only by colour (H5) | **PARTIAL, not a pass.** Night captured on Chart, Trips, Crew, Boat, Motor panel, Boat settings at font 1.0; all render dark, banner stays amber. No contrast measured, no greyscale check, no dusk lighting; Night at 1.4×/200% NOT RUN |
| A9 | Stage 0–2 rendered states | for each screen changed in Stages 0–2, the states listed as NOT RUN in their reports (`ux0-stage0-…`, `ux0-stage1-…`, `ux0-stage2-…`): portrait, landscape, 1.4×, 200%, day and night | H1–H5 and H11 for each state | NOT RUN |
| A10 | Chart viewport share | Chart, collapsed, portrait; hierarchy dump | map height divided by the height left after chrome and tab bar is at least 0.5 (H12). Record the number | **FAIL: 0.395.** Map 684 px (y 465–1149). 2340 − status bar 81 − chrome 384 (banner 144, rail 144, pack strip 96) − tab bar 144 = 1731; 684/1731 = 0.395. Also excluding the 144 px system nav bar: 684/1587 = 0.431. Both under 0.5 |
| A11 | TalkBack order | TalkBack on; walk Chart, Trip, Catch capture, Boat, Crew | order banner → status rail → back row → title → content → primary action → tabs; every control labelled (H6) | NOT RUN |
| A12 | Target sizes | hierarchy dumps of the same screens | every touchable ≥ 48dp both ways and 8dp apart; 64dp for one-action capture (H7) | **FAIL.** Under 48dp: Chart pack strip, 360×32 dp (its 48dp hit-slop does not show in a hierarchy dump, so it is unmeasured). Spacing: Chart layers overlaps the pack strip; Search chart overlaps Coastal conditions by 10 dp; on Trips, Local commands is 6.3 dp above the tab bar. Trips, Boat, Crew: no target under 48dp |
| A13 | Reduced motion | `adb shell settings put global animator_duration_scale 0`, and `transition_animation_scale 0` | no sliding sheets, no animated camera (H13) | **PASS.** Legend opens and closes in one frame each (screen recording and frame strips). Defect: the legend Close button sits partly under the system nav bar |
| A14 | Interruption | on each state with unsaved input: background and foreground, rotate, `adb shell am kill app.plotdeck.mobile` | input preserved; nothing resumed (H14) | NOT RUN |

Reset after the session: `font_scale 1.0`, animation scales `1`.

## Session A run record (2026-11-26)

| Field | Value |
|---|---|
| Commit | `3c8e5fc` (the `claude/ux-stage2` tip; contained in `main` at `67eeb39`, whose only later app change is `src/sync/crew.ts`, not screen layout) |
| APK | `preview-sim` release, 160,023,826 B, sha256 `3be68534655eb18835b281d62e7d0e1ba2803bb8c39ec59819a99aa8d700ccd9`. `npm run typecheck` exit 0; Gradle BUILD SUCCESSFUL |
| Installed bytes | pulled back after `adb install -r`: same sha256. Same signing certificate as the previous install. No uninstall, no data cleared |
| Previous install | 0.1.0, last updated 2026-10-05, base.apk sha256 `5e5d3527…3b3a` |
| Device | S22 `SM-S901U`, serial `<S22-serial>`, Android 16, 480 dpi, 1080×2340, over USB |
| Build mode | `SIMULATED` banner on screen |
| Built and run on | the owner's computer, in a separate worktree; screenshots, hierarchy dumps, recordings and the full command log are kept there in `~/plotdeck-stage3-2026-11-26/` (`REPORT.md`), not committed |
| Restored afterwards | `font_scale` 1.0; the three animation scales 1 (`animator_duration_scale` was unset before, now 1, same effect); palette Day. Screen timeout and stay-awake untouched |

Motor link diagnostics was not opened, no handshake was sent and `evidence/` was not touched.

### Defects found (for a fix stage; none fixed here)

1. Chart viewport share 0.395 against the 0.5 floor (H12). The chrome above the map is 384 px: banner, rail and pack strip at 144, 144 and 96.
2. At 200% the status rail wraps to two rows and tab labels truncate into the system nav bar (H4).
3. Chart layers is covered by the pack strip at 1.0×, half hidden at 1.4× and almost hidden at 200%.
4. Search chart overlaps Coastal conditions by 10 dp on Chart; Local commands is 6.3 dp above the tab bar on Trips (H7 spacing).
5. The legend Close button sits partly under the system nav bar.

### Fixes for these defects (branch `claude/ux-s22-layout`, PR #67)

| Defect | Change | Guard |
|---|---|---|
| 1 viewport 0.395 | Position and trip bars open short: head, position line, primary action (and the disabled-reason line, the trip feedback and `Turn on position` when they apply). Orientation, ring and hint lines sit behind a new `Show more` tool in the bar head. A pan folds the bar back | `startsCollapsed` in `src/chart/chartUi.ts`; `test/chartUi.test.ts`, `test/chartScreen.test.ts` |
| 2 200% tabs | Tab bar grows by the label's extra line height plus the bottom inset above 1× (`tabBarHeight`); a label that does not fit its tab shrinks to fit, to no less than 0.6 of its scaled size, instead of `Cha…`. Font scale is still never capped | `test/theme.test.ts` |
| 2 200% rail | Not changed. H4 asks for no overlap and no clipping, not one row; the two-row rail at 200% is the reflow R23 asks for. Recorded, not fixed | — |
| 3 Chart layers under the strip | The tool column now starts 24dp below the map top (clear of the strip's 16dp hit-slop) and stops 8dp above the bar; it scrolls only when its tools do not fit (`columnFits`). The pack strip is `minHeight` 32 and wraps to two lines instead of an ellipsis | `test/chartUi.test.ts`, `test/chartScreen.test.ts` |
| 4 Search over Coastal conditions | Same column bound: the column can no longer spill onto the bar | as 3 |
| 4 Trips `Local commands` 6.3dp above the tab bar | Not changed. It is a scrolled list item at the edge of the scroll view, not a fixed control beside a tab | — |
| 5 Legend `Close` under the nav bar | Legend and weather sheets pad their bottom by the safe-area inset | `test/chartScreen.test.ts` |

Every new guard was mutation-checked: removed once, its test failed, restored. `npm run typecheck` PASS.

### S22 re-check of the fixes (2026-11-27)

| Field | Value |
|---|---|
| Commit | `35a7acb` (`claude/ux-s22-layout`) |
| APK | `preview-sim` release, 160,030,062 B, sha256 `20723fdcee1b76593984707c131f1c264b1b2b70991f5741a23020358ba042c7`; typecheck and Gradle passed; same signing certificate |
| Installed bytes | pulled back after `adb install -r`: same sha256. No uninstall, no data cleared |
| Device | S22 `SM-S901U`, `<S22-serial>`, Android 16, over USB. Files and command log on the owner's computer in `~/plotdeck-stage3-recheck-2026-11-27/` (`REPORT.md`), not committed |
| Restored | `font_scale` 1.0, animation scales 1; palette left at Day (not changed in this run) |

| Check | Result |
|---|---|
| A10 viewport share, 1.0×, position bar short | **PASS: 0.548.** Map 948 px (y 465–1413); 2340 − 81 − 384 − 144 = 1731; 948/1731 = 0.548 (0.597 also excluding the nav bar). Was 0.395 |
| A12 Chart targets, 1.0× | **PASS.** Only the pack strip is under 48dp (32dp tall); its extended hit area works: a tap 13dp below it opened Chart packs. Column and bar tools 8dp apart, no overlaps. Other screens NOT RUN |
| A13 reduced motion | **PASS for Close and for closing:** Close's bottom edge at 2148 px, above the nav bar at 2196; closing is one frame. **Observation on opening:** in one of two recordings the sheet is drawn 75dp too high for one frame, over the tab bar, then drops into place. Cause not established (the bottom-inset padding arriving a frame late is a guess). Not fixed |
| Show more | **PASS** at 1.0×, 1.4×, 2.0×: expands and collapses; at 1.0× the map goes 948 → 684 → 948 px |
| Tab labels at 2.0× | **PASS.** Whole (`Library` shrinks to fit), at y 2103–2187, above the nav bar at 2196 |
| Tool column at 1.0×, 1.4×, 2.0× | **PASS.** Column top vs strip hit-area bottom: 555 vs 513, 585 vs 561, 730 vs 706 px; inside the map; scrolls when the tools do not fit |
| A1, 1.4× | **PASS.** Banner whole, rail one row, pack strip wraps to two lines without cutting |
| A2, 2.0× | Banner PASS. Rail wraps to two rows (`SIMULATED POS –` / `NO CONTROL`), recorded as reflow, not a failure (see above). Map share at 2.0× is 0.195: the 03 §4 budget is not met at 200%, and the spec sets no separate 200% budget. **New defect:** on the Motor panel the label `Motor authority` broke mid-word beside its value |

Follow-up on the same branch, after the re-check: `Row` now stacks label over value from font scale 1.5× (`rowStacks` in `src/ui/rowLayout.ts`, mutation-checked), for the mid-word break.

### Second S22 re-check (2026-11-27)

| Field | Value |
|---|---|
| Commit | `b60b768` (`claude/ux-s22-layout`) |
| APK | `preview-sim` release, sha256 `c804019dd339363d06b7a2a31704c7c5fcaf47bdf3d17572fdf87c8131080d09`; installed with `adb install -r`, no uninstall, no data cleared |
| Device | S22 `SM-S901U`, `<S22-serial>`, Android 16, over USB |
| Restored | `font_scale` 1.0 |

| Check | Result |
|---|---|
| Label-value rows at 2.0× (Motor panel, Boat) | **PASS.** Labels stack over values; no word is broken |
| Motor panel at 1.4× | **PASS** |
| A10 viewport share, 1.0× | **PASS: 0.548**, unchanged |
| Motor panel `Controls not available` list at 2.0× | **FAIL.** Each label shares its line with the `NOT AVAILABLE` chip and breaks mid-word (`Pair with mot/or`, `Ste/er left / ste/er right`, `Spe/ed up / spe/ed d/own`, `Stop mot/or`) |

Fix after this re-check: `DisabledRow` puts the chip on its own line under the label from font scale 1.5× (`chipStacks` in `src/ui/rowLayout.ts`; `test/theme.test.ts`, mutation-checked twice: threshold forced off, and chip forced back beside the label; both failed the test). `npm test` 985/985 and `npm run typecheck` PASS. Only the Motor panel's static list changes; the panel still transmits nothing.

### Third S22 re-check: chip fix (2026-11-27)

| Field | Value |
|---|---|
| Commit | `ca8d45d` (`claude/ux-s22-layout`) |
| APK | `preview-sim` release (`APP_ENV=preview-sim ./gradlew assembleRelease`), sha256 `4743b8e337c45c20e618859bc4f6bc59326ae59abedb5c6995cae8532447fd79` |
| Installed bytes | pulled back after `adb install -r`: same sha256. No uninstall, no data cleared; Motor link diagnostics not opened |
| Device | S22 `SM-S901U`, `<S22-serial>`, Android 16. Screenshots on the owner's computer in `~/plotdeck-stage3-recheck-2026-11-27/` (`fs2.0-controls-0..4.png`, `fs1.0-controls.png`), not committed |
| Restored | `font_scale` 1.0 (confirmed with `settings get`) |

| Check | Result |
|---|---|
| Motor panel `Controls not available` list at 2.0× | **PASS.** All five chips sit on their own line under their labels; labels wrap only between words (`Steer left / steer` / `right`, `Speed up / speed` / `down`) |
| Same list at 1.0× | **PASS.** Every chip sits beside its label; `Speed up / speed down` wraps to two lines with the chip beside it |


## Session B — cold airplane-mode trip (on the water or on foot)

| # | Feature | Procedure | Pass condition | Result |
|---|---|---|---|---|
| B1 | offline trip | pack active; `adb shell cmd connectivity airplane-mode enable` (GPS still on); force-stop and cold-start the app; start a trip, mark two spots, log a catch with a photo, follow a route, end the trip | every step completes with no network; weather and crew rows say they are not current, with their age; nothing claims a live connection | NOT RUN |
| B2 | restart mid-trip | during B1, kill the app with a trip open; reopen | Restart review shows the open trip; nothing resumed silently | NOT RUN |
| B3 | F-FND-05 daylight | outdoors in direct sun, palette `Day`, brightness at its normal automatic level; screenshot Chart, Trip, Catch capture, status sheet | every state word legible to the operator; note glare problems by screen | NOT RUN |
| B4 | F-VOC-01 to 03 in wind | outdoors, with wind noise noted (estimated, not measured unless a meter is used); say each local command; confirm within the countdown | each command previewed before it acts; spoken confirmation heard; no command acted on without confirmation; record misses and false hits | NOT RUN |

## Session C — eight-hour drain (F-PWR-01)

| # | Procedure | Pass condition | Result |
|---|---|---|---|
| C1 | charge to 100%; unplug; `adb shell dumpsys batterystats --reset` (over Wi-Fi adb, or reconnect only at the end); start a trip with the chart foregrounded and the screen on at the normal brightness; leave it eight hours or until the reserve alert, whichever is first | the runtime range shown at each hour contains the time that was actually left; `PHONE LOW` appears at the reserve and conserve behaviour (F-PWR-02) starts; record `dumpsys battery` at the start and end and the range shown each hour | NOT RUN |

Known limit, from `02-FEATURE-SET.md`: power samples were taken only while the Boat tab was mounted
before Stage 1 added the app-level sampler. C1 is the first check of that sampler on a phone.

## Session D — Garmin UHD2 plotter (F-DEV-02, F-DEV-03 second stage)

| # | Procedure | Pass condition | Result |
|---|---|---|---|
| D1 | join the plotter's own Wi-Fi; Boat → Garmin → `Start discovery` | each tier row records what was observed this run, kept apart from the feature's maturity; nothing outside the plotter's network is contacted | NOT RUN |
| D2 | export a waypoint, a route and a track as GPX from PlotDeck; load them on the plotter by card or by its import; re-export from the plotter; `Import the plotter's re-export (round trip)` | the comparator reports each item as unchanged or lists exactly what changed (names, precision, dropped fields) | NOT RUN |

## Not applicable this iteration

| Feature | Why |
|---|---|
| F-MTR-04 iPhone capability inspection | The owner has no iPhone (`README.md` WP-13 row; decision D13, recommendation B). Stays FIXTURE-ONLY. Becomes a Stage 3 item only if D13 changes to option A |

## Commands and results on this host

| Command | Result |
|---|---|
| `git diff --stat origin/main` | the two Stage 3 and 4 reports only; no application code changed |
| `npm run typecheck`, `npm test` | not run on this host for this branch: no code changed. Typecheck ran on the owner's computer before the S22 build (exit 0) |

## NOT RUN

Session A rows A3 to A7, A9, A11 and A14, and Night at 1.4× and 200%. Every row in Sessions B, C and D:
no outdoor screenshot, timing, drain curve, plotter observation or spoken command was taken.

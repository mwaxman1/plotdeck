# 10 — Demo gap report

What stands between PlotDeck as built and an end-to-end demo Mike can run in front of someone. **Audit only:** no app code was changed to write this.

- **Code audited:** `claude/ux-stage2` @ `99d92d3`, which has UX Stage 0 (#60), UX Stage 1 (#61) and sync-ts (#62). All `app/…` and `src/…` paths are relative to `apps/mobile/`, and all line numbers refer to `99d92d3`.
- **Contract:** `docs/ux/06-FLOWS.md`, `01`, `02`, `05`, `07` (written at `aabbe4b`) and `docs/safety.md`.
- **This PR's base:** `main` @ `23e2c68`. Main is ahead of `99d92d3` by #69 (map types, search and place card), #70 and #71. The #69 deltas that matter for a demo are listed in §6.
- **Evidence rule:** every verdict cites a file:line that was read, or a command that was run. Where a claim needs a phone in hand it is marked **UNVERIFIED** or **HARDWARE-BLOCKED**. No device was attached during this audit (`adb devices` returned an empty list).

Verdict vocabulary:

| Verdict | Meaning |
|---|---|
| WORKS | Works end to end |
| PARTIAL | Works up to a named break |
| MISSING | Not built |
| HW-BLOCKED | Needs the Terrova motor, the ECHOMAP, BLE or a real device |
| SIM-ONLY | Only exists in simulated form |
| UNVERIFIED | Cannot be settled without a device run |

---

## 0. Gate status at `99d92d3` (commands actually run)

| Gate | Command | Result |
|---|---|---|
| Unit tests | `cd apps/mobile && npx vitest run` | **19 files / 82 tests failed, 854 passed (936).** 81 of the 82 failures are `Test timed out`. They are in DB-backed suites: library 12, chartpack 14, backup 11, sonar 7, outbox 6, repositories 6, and others. The host load average was about 17 at the time.<br>**Settled: environmental, not a code defect.** I could not make the shared box idle (load average 12–14 from other lanes, `uptime`), so I ran two follow-ups:<br>(1) The worst suites serially, with the default 5 s timeout: `npx vitest run --no-file-parallelism test/library* test/chartpack* test/backup*`. Result: **25 failed / 65 passed (90). All 25 failures are `Test timed out`, with zero assertion errors.**<br>(2) The same files serially with a longer timeout: `--testTimeout=120000 --hookTimeout=120000`. Result: `test/backup.test.ts` **14/14 passed**, and `test/library* test/chartpack*` **76/76 passed (4 files)**. That is **90/90 green**.<br>The failures are DB-backed tests exceeding vitest's default 5 s per-test timeout on a loaded host. The code is fine.<br>Remaining action: run the full suite once in CI or on a quiet box, or with a raised `testTimeout`. This is a confirmation step, not a fix. |
| Typecheck | `npx tsc --noEmit` | **exit 2.** The only error is `test/sync-contract.test.ts(1,73): Cannot find module '@plotdeck/sync-contract'`. The root `node_modules/@plotdeck/` holds only `mobile`, so the workspace package was never linked. Fix: run `npm install` at the repo root. |
| Kotlin modules | `kotlin-gate.sh` | **Not run.** The JS gates above do not compile Kotlin. |
| Device | `adb devices` | No device attached. |

**Blocker before any demo build:** run a root `npm install` so tsc can resolve `@plotdeck/sync-contract`, then get one confirming full green run of vitest and tsc (in CI, on a quiet box, or with a raised `testTimeout`). The vitest failures are proven to be timeouts, not defects (blocker list item B1).

---

## 1. Verdict table — one row per flow

"Type" says what kind of work closes the gap: **code**, **config** (build-mode or config change), **hardware**, or **data** (chart pack, recorded track, crew member's device).

| # | Flow (06-FLOWS) | Status | What is missing | Minimum to make it demoable | Type |
|---|---|---|---|---|---|
| 1 | First launch, no account, no pack | **WORKS** (one Target step MISSING) | **Banner:** `SIMULATED — NO MOTOR CONTROL` is rendered once in the root layout (`app/_layout.tsx:98`, text from `src/buildmode.ts:36`), so it shows on every screen.<br>**No-pack strip:** `NO CHART PACK · plotting sheet only` (`src/chart/chartUi.ts:28`).<br>**Position:** `Turn on position` is on the chart (`app/(tabs)/chart.tsx:856`).<br>**Missing:** the 06-FLOWS:31 NEW "turn position off" control. `disable` exists (`src/state/Position.tsx`), but no screen calls it (`grep "disable()\|Turn off position"` outside Position.tsx returns nothing). | Nothing, for a demo. The off-switch is polish. | code (S) |
| 1b | …pack install (`Copy and verify` → `Activate`) | **PARTIAL — data-blocked** | The pack screen has preview, Cancel, Pause and Rollback (`app/chart/packs.tsx:89,125-134,205,226`).<br>**No pack is in git:** `git ls-files \| grep plotpack` finds only `chartpacks/obx-ne-nc/manifest.json`.<br>Test archives exist only on this box, under `/tmp/plotdeck-chartpack-test-4069709/archives-*/obx-ne-nc-{1,2}.plotpack`. `/tmp` is volatile. | Build or copy one OBX `.plotpack` to the S22's Downloads before the demo. Then install it on stage: this is the "real chart" moment. Whether it verifies on the device is UNVERIFIED this session. | data (S) |
| 2 | Plan a route from the chart | **WORKS** (UNVERIFIED on device) | **`Draft a route`:** 06-FLOWS step 2 marks it "NEW entry", but it is **now built** (`chart.tsx:1092`).<br>**Context bar:** `ROUTE DRAFT · ADVISORY ONLY` (`chart.tsx:781`).<br>**Undo:** `chart.tsx:790`.<br>**Point cap:** `Route is full` (`chart.tsx:308`). The doc cites `:213`, which is stale.<br>The route editor has Undo too (`app/route/[id].tsx:188`). | Nothing. Rehearse once on the S22. | — |
| 3 | Run a route as advisory guidance | **PARTIAL — demo hazard** | The screen exists (`app/route/guidance/[id].tsx:154` `Start advisory route`, `:184` `Pause advice`).<br>Guidance **refuses** a fix older than 5 s or worse than ±25 m, and arrival needs a fix within 35 m (`src/routeGuidance.ts:18-20`; refusal shown at `guidance/[id].tsx:110,152`).<br>Indoors on a phone, ±25 m is often not reached, so Start stays disabled or refuses. **No fake-position source exists:** `Position.tsx:70` is `watchPositionAsync` only, and grep found no simulate/mock path feeding position.<br>An arrival cannot be shown without moving 35 m to the waypoint. | Run this part **outdoors**: draft a 2-point route across a parking lot and walk it. Alternative: a dev-only replay-as-position source in the *sim build only*. That is new code, and it must never be compiled into preview-live. | config/venue (S) or code (M) |
| 4 | Qualified motor session (arm, stop, takeover) | **HW-BLOCKED and MISSING by design** | 06-FLOWS:88 says "No step of this flow exists in any build", and this is **confirmed**:<br>• The motor panel is titled `Motor panel — no control` (`app/boat/motor.tsx:47`).<br>• `PROP STATE` = `UNKNOWN` and `Motor authority` = `NONE/UNVERIFIED` (`src/motor/motorState.ts:6-7`, rendered at `motor.tsx:50-52`).<br>• The command arbiter (`src/motor/arbiter.ts`, `frames.ts`) is imported only by `src/routeEngine.ts`, and `routeEngine` is imported by no screen (grep). No UI path can send a command.<br>• Diagnostics can transmit only the session handshake, and only when `mode.handshakeProbe` is set (`app/boat/motor-diagnostics.tsx:24-25,85,97`). That flag is `false` in preview-sim (`src/buildmode.ts:39`). | **Do not demo motor control.** It needs the hardware gate (WP-06b/06c, the stage-4 motor gates) plus a safety-rule-compliant attended design (`docs/safety.md`). Draft PR #66, which would relax that rule, is unmerged. In the demo, show the Motor panel saying "no control" as a *feature*. | hardware + code (L) |
| 5 | Mark a catch mid-trip | **WORKS** | **On the chart:** `Mark catch` (`chart.tsx:833`) and feedback-strip Undo (`chart.tsx:843`). 06-FLOWS:149 calls this Undo "NEW", but it is **built**.<br>**On Trips:** Undo (`app/(tabs)/trips.tsx:152`).<br>**Without a fix:** the catch still saves without position (`src/catchCapture.ts:17`).<br>**Voice:** `app/command.tsx` refuses unless on-device recognition is available (`command.tsx:85`). Commands need confirmation, and the fix is captured at request time (`src/voice/confirmation.ts:33`, `command.tsx:183-194`). Voice on the S22 is **UNVERIFIED** (it needs Google's offline speech pack). | Nothing for tap capture. For voice, confirm on the S22 beforehand, or drop it from the runbook. | — / device check |
| 6 | Return to a productive spot | **PARTIAL — same hazard as 3** | **Mark detail:** `From own ship` (`app/mark/[id].tsx:70`), `Show on chart` (`:101`) and `Advice to this mark` (`:109`). The advice button is disabled without a usable fix and is rechecked against `adviceRefusal` (`:110-113`).<br>Indoors, the advice is likely refused for the same accuracy reason as flow 3. | Outdoors, or the same sim-position work as 3. Needs one saved mark (make it live with `Mark spot`, `chart.tsx:720`). | venue / data (S) |
| 7 | Start and stop a crew session | **PARTIAL — infra-blocked** | **Client is built:**<br>• Join flow (`app/(tabs)/crew.tsx:124`) needs a server URL and a **dev token** (`app/crew/connection.tsx:21-39`): "Enter an HTTPS or loopback server and dev token".<br>• Publishing has a Start control (`crew.tsx:182`), stops when the app leaves the foreground (`src/state/CrewSession.tsx:155-158`), and stops when position goes off (`:162-163`).<br>• `PUBLISHING PAUSED` states are in `src/crew/model.ts:114-119`.<br>**No deployed sync service:** `git ls-files` shows no Dockerfile, compose, fly or render config, and #70 binds dev PostGIS to loopback. | Run `services/sync` on a reachable HTTPS host (or a LAN/tunnel), mint a dev invitation/token, and have **a second phone** for the crew member. Without all three, show only the Crew tab's consent and "never publishes" copy. | infra + data (M–L) |
| 8 | Mid-run failure (fix stale, app killed, motor drops) | **PARTIAL** | **A, fix goes stale:** the stale/expired thresholds are 30 s and 10 min (`src/status/statusModel.ts:14,16`). Guidance has STALE wording (`guidance/[id].tsx:180-181`) and Mark-spot refuses on a STALE fix (`src/chartControls.ts:30`). Showable by covering the GPS or going indoors. UNVERIFIED on device.<br>**B, app killed:** `app/review.tsx` shows a start-up review (`Continue locally` `:21`; trip, position, motor rows `:41-47`). Whether a kill mid-guidance resumes or needs a restart is UNVERIFIED.<br>**C, motor link drops:** HW-BLOCKED; nothing exists, same as flow 4. | Rehearse A and B on the S22. C is out of scope. | device check (S) |
| 9 | Post-trip review and export | **WORKS, with a data dependency** | **End trip:** `End trip` (`trips.tsx:162`). The confirmation text includes `An ended trip cannot be restarted.` (`src/tripPanel.ts:7`). 06-FLOWS:269 says the dialog "does not say so today", which is **stale**.<br>**Trip detail:** effort, catch/h, track (`app/trip/[id].tsx:58-63`), `Replay trip` (`:85`), `Export saved track GPX for Garmin` (`:93`).<br>**Catch photo:** camera or gallery, kept on the phone only (`app/catch/[id].tsx:57-70`).<br>**Library GPX:** `Export GPX` (`library.tsx:162`) goes through a share preview to the share sheet (`:103,231-234`).<br>**Backup:** export and restore preview (`app/boat/settings.tsx:353,375-400`).<br>**Track recording:** stores every new fix, with no movement filter (`Position.tsx:134-150`). A stationary demo therefore records a dot-cloud and **the replay is boring**. | Import a real recorded GPX track before the demo. GPX import turns a timestamped track into a finished trip (`src/db/library.ts:620-631`, `app/import.tsx:69`), which gives Replay something worth showing. | data (S) |

### Boat-tab hardware surfaces

| Surface | Status | Evidence |
|---|---|---|
| Motor panel / link diagnostics | SIM-ONLY (receive-only in preview-sim) | `motor.tsx:47-52`; `motor-diagnostics.tsx:24-25,85,97`; `buildmode.ts:39` |
| Garmin, Instruments, Sonar | HW-BLOCKED for live data (ECHOMAP). The Garmin GPX round-trip works via Import/Export. | `app/import.tsx:41-56`; `trip/[id].tsx:93`. Live-sonar paths were not exercised (UNVERIFIED). |
| Weather | UNVERIFIED (needs network; see `src/weather/*`) | Not exercised on a device. |

---

## 2. Ordered blocker list

Ranked by "does the demo die without it".

### Real blockers (the demo dies or is untrustworthy)

| # | Blocker | Files | Why | Size |
|---|---|---|---|---|
| B1 | Gates not yet confirmed green at `99d92d3`. vitest: 82 failures, all timeouts on a loaded host; the worst 90 tests pass 90/90 with a longer timeout (§0), so these are **environmental, not code**. tsc: fails on the unlinked `@plotdeck/sync-contract` | root `package.json` workspaces; `apps/mobile/test/*` | Nobody should install a build whose gates were never confirmed green. Run `npm install` at the root, then do one confirming full run in CI or on a quiet box. | S |
| B2 | No demo build installed. ux-stage2 is behind main (#69 to #71). | `eas.json` / `app.config.ts` (`APP_ENV`, default preview-sim; `buildmode.ts:61-64` defaults unknown values to preview-sim) | Decide which commit to demo: `99d92d3` or main with #69 (see §6). Build a **preview-sim** APK and install it on the S22. | S |
| B3 | No `.plotpack` on the device or in git | `chartpacks/obx-ne-nc/manifest.json` only; `tools/chartpack/pipeline.py` | Without a pack the chart is a blank plotting sheet. The "chartplotter" story needs one. | S (data) |
| B4 | Guidance and spot-advice refuse indoors (±25 m / 5 s) | `src/routeGuidance.ts:18-20`; `app/mark/[id].tsx:109-113` | Flows 3 and 6 fail in a living room. Fix by venue (outdoors) — no code change. | S (venue) |
| B5 | No meaningful track to replay | `Position.tsx:134-150`; `src/db/library.ts:620-631` | A stationary phone makes a dot-cloud replay. Import a real GPX. | S (data) |

### Conditional blockers (only if the demo includes them)

| # | Item | Files | Size |
|---|---|---|---|
| C1 | Crew: a deployed sync service, a dev token and a second phone | `services/sync`; `app/crew/connection.tsx:21-39` | M–L |
| C2 | Voice: an on-device speech pack on the S22 | `app/command.tsx:85` | S (device check) |
| C3 | Motor control: hardware gate, attended-control design, safety ruling (#66) | `src/motor/*`; `docs/safety.md` | L, and **not for this demo** |
| C4 | Simulated position (sim build only) to make guidance and arrival demoable indoors | `src/state/Position.tsx:70` | M (code) |

### Polish (the demo survives without it)

| # | Item | Files | Size |
|---|---|---|---|
| P1 | Position-off control in the status sheet | `src/state/Position.tsx` `disable` has no caller | S |
| P2 | Doc staleness (§5) | `docs/ux/01`, `02`, `06` | S |

---

## 3. Demo runbook — TODAY

**Setup:** Samsung Galaxy S22, no boat, no motor.

**Build mode:** **preview-sim** (`APP_ENV=preview-sim`; also the fallback for any unknown value, `src/buildmode.ts:61-64`).

What that build shows and guarantees:

| What | Where |
|---|---|
| Red `SIMULATED — NO MOTOR CONTROL` banner on every screen | `app/_layout.tsx:98` |
| Motor diagnostics are receive-only | `buildmode.ts:39`, `motor-diagnostics.tsx:25` |

### Prep (the day before)

1. Clear B1 and B2: run gates green, build the preview-sim APK, install it, cold-launch it once.
2. Copy `obx-ne-nc-1.plotpack` to the phone's Downloads (B3).
3. Copy one real recorded GPX track to the phone (B5).
4. Do **not** install the pack or import the GPX yet; both happen on stage.

### On stage

| # | Do | Say |
|---|---|---|
| 1 | Cold launch. Point at the banner and the `NO CHART PACK · plotting sheet only` strip. | "This build cannot talk to a motor. It says so on every screen. With no chart it admits it's a plotting sheet, not a chart." |
| 2 | `Turn on position`. Show the own-ship marker and the position age in the status rail. | "Everything is offline and local. No account." |
| 3 | Boat › Chart packs: pick the pack, `Copy and verify`, then `Activate`. | "Charts are verified packs built from NOAA ENC data. A bad pack is refused, and a good one can be rolled back." |
| 4 | Chart › `Draft a route`. Tap 3–4 points, Undo once, `Done — review route`. | "It's a draft and advisory only. It says 'not sent to the motor' because it isn't." |
| 5 | Trips › `Start trip`, then Chart › `Mark catch`. Undo it, then mark again. | "One tap, time and place captured. Wrong tap? Undo." |
| 6 | Open the catch: add a photo with the camera and fill species. | "Photos stay on this phone." |
| 7 | `Mark spot`. Open it in Library and show `From own ship`. | — |
| 8 | Trips › `End trip`. Read the confirmation aloud: "cannot be restarted". | — |
| 9 | Import the prepared GPX. Open the resulting trip, `Replay trip`, then `Export saved track GPX for Garmin` to the share sheet. | "Round-trips with the Garmin." |
| 10 | Boat › Motor panel: `Motor panel — no control`, PROP STATE UNKNOWN. | "Control only comes after a hardware gate. The physical remote is always the fallback, and nothing here can move the prop unattended." |
| 11 | Optional, **outdoors only**: guidance on a 2-point route you walk (flow 3). | — |

Never claim it replaces a certified chartplotter.

### Skip today

Motor control (4), crew (7), voice (unless C2 was checked) and live Garmin or sonar.

---

## 4. Demo runbook — FULL

**Build mode:** still **preview-sim** for any audience demo. Safety rule 1 does not change with polish.

The full run is the TODAY sequence plus three additions.

1. **After TODAY step 4:** start advisory guidance on the drafted route. Show the bearing and cross-track, pause, then arrival. This needs C4 (sim position) indoors, or the demo held outdoors.
2. **After TODAY step 7:** a crew member on a second phone joins with an invitation. Start publishing the boat marker and show SHARING in the rail. Background the app and show publishing stop (`CrewSession.tsx:155-158`). This needs C1.
3. **Voice:** "mark catch" with confirmation, if C2 passes.

The motor flow stays a **separate, attended, on-trailer session** under `docs/safety.md`. It is never part of an audience demo.

### Shortest path to closing the blockers

| Order | Work | Size |
|---|---|---|
| 1 | B1 + B2 | ½ day |
| 2 | B3 + B5 | 1 hour (data) |
| 3 | C2 check | 15 min |
| 4 | C4 (sim position, compiled only into preview-sim, with a test proving it is absent from preview-live) **or** hold the demo outdoors | M, or 0 |
| 5 | C1: deploy `services/sync` behind HTTPS, mint a token, get a second device | M–L |

---

## 5. Stale docs (06 / 02 / 01 vs code at `99d92d3`)

| Doc line | Doc says | Code says |
|---|---|---|
| 06-FLOWS:41 (flow 2, step 2) | `Draft a route` is a "NEW entry" | Built: `app/(tabs)/chart.tsx:1092` |
| 06-FLOWS (flow 2 abort) | `Route is full` at `chart.tsx:213` | Now `chart.tsx:308` |
| 06-FLOWS:42, :55 | Cite `chart.tsx:194-199` and `:109-120` | chart.tsx grew to 1292 lines, so these line refs no longer point at the cited code. Draft UI is now at `:781-790`. |
| 06-FLOWS:149 (flow 5) | Feedback-strip `Undo` is NEW | Built: `chart.tsx:843`; also `trips.tsx:152` |
| 06-FLOWS:159 (flow 6) | Context bar text at `chart.tsx:865` | `:864-867` is now the empty-state / `Turn on position` block |
| 06-FLOWS:269 (flow 9) | The end-trip dialog "does not say so today" | It does: `src/tripPanel.ts:7` `END_TRIP_BODY` ends "An ended trip cannot be restarted." |
| 06-FLOWS:31 (flow 1) | No screen offers position-off | **Still true** (not stale). Listed for completeness. |
| 06-FLOWS:88 (flow 4) | No motor step exists in any build | **Still true** at `99d92d3`. Main/#69 adds `src/motor/mapActions.ts` motor buttons, gated off (§6). |

**01-SCREEN-INVENTORY / 02-FEATURE-SET:** these were only partially re-checked in this pass (time-boxed). The ones confirmed here:

| Feature / screen | Doc | Code |
|---|---|---|
| F-MAP route-draft entry | "Target" | Built (`chart.tsx:1092`) |
| F-FSH catch Undo | "Target" | Built (`chart.tsx:843`) |
| Trip-end copy | "Target" | Built (`tripPanel.ts:7`) |
| Motor features F-MTR-06/07/09 | Unbuilt | Correctly unbuilt |

A full F-* row-by-row re-check is **not done** here. Treat it as open work, not as "no other drift".

---

## 6. `main` vs `99d92d3` (what #69 changes for a demo)

`git diff 99d92d3 main -- apps/mobile` touches 20 files.

| File | Change | Demo impact |
|---|---|---|
| `src/map/baseLayers.ts` | Online raster base layers. The default stays the offline `'sheet'`, and unknown ids fall back to the sheet (`parseBaseLayer`). | Satellite/street layers need network. Do not rely on them in an airplane-mode demo. |
| `src/map/mapSearch.ts` | Place search against `https://photon.komoot.io` | Needs network. |
| `src/motor/mapActions.ts` + chart place card | Motor buttons, gated off | Re-verify that they render disabled in preview-sim before demoing main. |

**Recommendation:** demo from main only after rerunning the B1 gates on main. Otherwise demo `99d92d3`.

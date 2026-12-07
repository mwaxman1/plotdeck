# 06 — Flows

Answers hard question **G**. Nine flows. Each is a numbered sequence with the cumulative tap count, what
the app shows at that step, and where it refuses to continue. Taps are counted from the starting point
named in the flow; system dialogs (permission prompts, the file picker, the share sheet) count as one
tap each. "Today" is commit `aabbe4b`; "Target" is this spec. Paths starting `app/`, `src/` are relative
to `apps/mobile/`. State words and the motor session labels are from `00-CANON.md` §5.

## Flow: First launch with no account and no chart pack

Start: the app icon, a fresh install, no network. Features F-FND-01, F-FND-03, F-FND-04, F-MAP-01.

| # | User does | Taps | App shows | Refuses when |
|---|---|---|---|---|
| 1 | opens the app | 0 | the native launch screen, then Chart. No sign-in, no tour, no permission prompt (`src/bootflow.ts:8-10`; `src/state/Position.tsx:45-48`) | never |
| 2 | looks | 0 | banner `SIMULATED — NO MOTOR CONTROL` on a simulated build; status rail `SIMULATED · POS — · NO CONTROL`; pack strip `NO CHART PACK · plotting sheet only`; the plotting sheet; context bar `Nothing to plot yet…` with `Turn on position` | — |
| 3 | taps `Turn on position` | 1 | the OS location prompt, asked for the first time and only now | — |
| 4 | allows | 2 | rail `POS waiting`, then an age; own-ship ring; coordinates with accuracy in the context bar; primary becomes `Mark spot` | if denied: rail `denied`, the context bar gives the recovery sentence, and everything else keeps working |
| 5 | taps the pack strip | 3 | Chart packs: no pack is active; `Install .plotpack file` | — |
| 6 | picks a pack file | 5 | preview: source cells, editions, size, coverage, build verification; `Copy and verify` | a file that is not a `.plotpack`; an archive whose members do not match its manifest (`app/chart/packs.tsx:54,63`) |
| 7 | taps `Copy and verify`, waits | 6 | progress in files; then `Pack verified. Activate it to use it on the chart.` | any hash mismatch: `Pack rejected…`; nothing is activated |
| 8 | taps `Activate`, then back | 8 | Chart with the pack, the coverage outline, the pack strip naming pack and edition dates | — |

The chart is usable at step 1 with zero taps. Steps 3–8 are optional and independent.

Not specified because it does not exist: a way to obtain a pack file from inside the app. Packs are built by `tools/chartpack` and copied to the phone (`app/chart/packs.tsx:165`). How the file reaches the phone is listed in `08-DECISIONS.md` under what this spec cannot decide.

### Abort and undo

- Leaving at any step loses nothing: there is nothing to lose before step 4.
- Position: turn it off again in the status sheet's position row (NEW control calling the existing `disable`, `src/state/Position.tsx:99`). Today no screen offers that; revoking in OS settings is the only way.
- Pack install: `Pause` during copy; `Cancel` at the preview removes the copied archive (`app/chart/packs.tsx:109-113`). An activated pack is undone with `Roll back to <version>` when an earlier one exists.

## Flow: Plan a route from the chart

Start: the Chart tab, position on or off. Features F-RTE-01, F-RTE-02, F-MAP-07, F-MAP-08.

| # | User does | Taps | App shows | Refuses when |
|---|---|---|---|---|
| 1 | taps tools in the tool column | 1 | the tools list in the context bar | — |
| 2 | taps `Draft a route` (NEW entry) | 2 | context bar `ROUTE DRAFT · ADVISORY ONLY`, a default name, `0 points`, `Tap to add a point.` Other tools are disabled while drafting (`app/(tabs)/chart.tsx:410-413`) | — |
| 3 | taps the map three times | 5 | each point drawn in the draft colour with the line growing; point count and geodesic total distance update; every tap is already saved as a draft (`chart.tsx:194-199`) | the 101st point: `Route is full` (`chart.tsx:213`) |
| 4 | taps `Undo` if a tap was wrong | — | the last point removed; `Redo` enabled | nothing to undo: the tool is disabled |
| 5 | taps `Done — review route` | 6 | Route editor: `NEW ROUTE · DRAFT`, planned distance, three numbered points with leg distance and bearing, the footer `Draft saved locally · not sent to the motor` | — |
| 6 | renames the route (optional) | — | the name; draft state unchanged | an empty name: `The route needs a name.` and `Save revision` disabled |
| 7 | taps `Save revision` | 7 | `Saved revision <n>. Earlier revisions are kept unchanged.` Eyebrow `ROUTE · REVISION <n>` | validation issues listed above the footer: `Not saved — still a draft` |
| 8 | taps `Screen corridor against the chart pack` (optional) | 8 | per-leg result words; with no pack every leg `unchecked — no verified chart basis` | fewer than two points |

Seven taps for a saved three-point route. Today the same result takes eight, because drafting starts from the Library (`New route`, then `Add points on chart`; `app/(tabs)/library.tsx:192-201`, `app/route/[id].tsx:176-184`).

At no step does a route gain any authority over the motor. The words `ADVISORY ONLY` or `Advisory route only · no motor control` are on screen at steps 2 through 7.

### Abort and undo

- Leaving Chart mid-draft keeps the draft; returning re-reads the stored draft so stale edits cannot be applied to another route (`chart.tsx:109-120`).
- `Undo` and `Redo` step through every edit in the session.
- `Discard draft changes` returns to the last saved revision, or clears a never-saved route, after a confirmation.
- A saved revision is never altered; a wrong save is corrected by saving another revision.
- `Delete route` moves it to Library › Deleted, from where it can be restored.

## Flow: Run a route as advisory guidance

Start: the Library tab. Feature F-RTE-03. The motor is not involved at any step.

| # | User does | Taps | App shows | Refuses when |
|---|---|---|---|---|
| 1 | taps a route | 1 | Route editor at its latest revision | — |
| 2 | taps `Open advisory multi-waypoint guidance` | 2 | Route advice: the advisory notice; the review — name, saved revision, waypoint count, the joining leg from own-ship to point 1 with distance and bearing, fix age and accuracy; `Starting locks this revision and the joining leg…` | no saved revision; fewer than two points (`app/route/[id].tsx:295`). An unsaved draft is excluded and the screen says which revision is used (`:300`) |
| 3 | taps `Start advisory route` | 3 | eyebrow `ADVISORY ONLY`; state `RUNNING`; target `<n>/<m> · <name>`; distance at display size; bearing; cross-track; the map strip with the active leg | no fix; a fix older than 5 s or with accuracy worse than 25 m (`src/routeGuidance.ts:18-19`); a fix with no reported accuracy |
| 4 | steers the boat by hand | 3 | figures update on each new fix; `OFF TRACK` when cross-track exceeds 100 m (`src/routeGuidance.ts:21`) | — |
| 5 | arrives | 3 | after two distinct fresh fixes inside 35 m, the target advances and an `arrived` event is listed. Nothing is commanded | a single fix inside the radius does not count |
| 6 | the fix goes stale | 3 | state `PAUSED`, reason `Position unavailable or stale`; figures labelled `STALE <age>` | resuming by itself: never |
| 7 | taps `Resume advice with current fix` | 4 | `RUNNING` again from the present position | no current fix: the button stays disabled |
| 8 | taps `Skip current waypoint` while paused (optional) | — | a confirmation that only the advisory target changes | on the last waypoint the control is absent |
| 9 | reaches the last point | — | state `COMPLETED`; the event list | — |

Three taps from the Library to running advice.

### Abort and undo

- `Pause advice` at any time; `End advisory session` discards the session and its events.
- Back while running asks `End advisory session?` — leaving the screen ends it (`app/route/guidance/[id].tsx:21`), and after a restart nothing resumes.
- A skip cannot be undone inside the session; ending and starting again begins from point 1 with a new joining leg.
- Editing the route during a session changes nothing in the session: it holds the revision it started with.

## Flow: A qualified motor-control session including arm, stop and takeover

**Status: BLOCKED ON HARDWARE. No step of this flow exists in any build, and none may be built to look operative before its gate.** Features F-MTR-06, F-MTR-07, F-MTR-09. This flow specifies what the interface must show once `docs/build/13` §4 stages WP-06b, WP-06c and WP-06d are recorded as passed. It does not specify the protocol or the safety contract, which belong to `docs/build/03` and `docs/build/13`.

Two facts on record shape it:

- There is no separate off frame; stopping is the prop toggle, which is meaningful only when the prop is known to be on (`docs/test-results/wp06c-off-frame-hunt-2026-10-05.md`).
- No prop-state byte has been proven in the telemetry (`docs/test-results/wp06b-prop-state-2026-10-05.md`).

So the flow has a hard fork at step 4.

Start: the Boat tab, in a build that is not simulated, with the physical remote in the operator's hand.

| # | User does | Taps | App shows | Refuses when |
|---|---|---|---|---|
| 1 | taps the Motor row | 1 | Motor panel: session `NO LINK`; `PROP STATE: UNKNOWN`; authority `NONE/UNVERIFIED`; the ledger; `Link to motor` | a simulated build: the control is a disabled row reading `Simulated build — no motor link.` under the banner |
| 2 | taps `Link to motor`, chooses the bonded motor | 3 | a confirmation naming the exact device and that the manufacturer's app will lose its link | no bonded motor; more than one candidate and none chosen |
| 3 | confirms | 4 | `LINKING`, then `LINK UNVERIFIED`. Authority still `NONE/UNVERIFIED`. No control is enabled | another controller holds the link: `Link refused — another app controls this motor.` |
| 4 | waits | 4 | **Fork.** If the prop state becomes observed from decoded telemetry: `PROP: OFF · observed <age>` and session `DISARMED`. If it does not: the session stays `LINK UNVERIFIED` with `Arming is unavailable: the prop state cannot be observed. Use the remote.` and the flow ends here | prop state not observed — the whole remainder of the flow |
| 5 | taps `Arm manual control` | 5 | the arm review: the remote is the independent control; what STOP does and does not prove; that a steer press makes the motor turn until its own timeout; two separate taps are needed | stale telemetry; a position or phone-power fault named by the owning documents |
| 6 | taps `Arm` | 6 | session `ARMED · MANUAL`; authority `THIS PHONE · MANUAL`; the motor dock appears under the status rail on every screen: `STOP` first at 72dp, then state. On the Motor panel and on Chart the dock expands to steer left, steer right, speed down, speed up | — |
| 7 | presses a control | 7 | three distinct states for that press: `requested` → `written` → `observed`, the last only from decoded motor state. A written press with no observation stays `written — not observed` in `warning` | a second press while one non-repeatable press is unresolved; any press on stale telemetry |
| 8 | presses `STOP` | 1 from any screen | no confirmation. `STOP REQUESTED`, then either `PROP OFF · observed <age>` from decoded state, or — if no observation arrives in the window measured in WP-06c — `STOP NOT CONFIRMED — use the remote or power isolation` | prop state unknown at the moment of the press: no toggle is sent; the result is `STOP NOT CONFIRMED…` at once |
| 9 | uses the physical remote | 0 | `TAKEOVER — the remote has control`; authority `NONE/UNVERIFIED`; the dock collapses to state only; pending presses cancelled | re-arming by itself: never |
| 10 | taps `Disarm`, then `Unlink` | 2 | `DISARMED`, then `NO LINK`; every motor value returns to unknown | — |

Six taps from the Boat tab to an armed session. `STOP` is one tap from every screen while armed, never behind a scroll, a sheet, a swipe or a long-press.

Display rules that hold throughout:

- No state is ever shown as stopped from a successful write (`docs/build/13` §3). There is no green.
- `STOP NOT CONFIRMED` takes the whole status rail in `error`, persists across every screen and through any sheet, survives navigation, and blocks every motion control until the operator acknowledges having taken over by remote or isolation.
- Voice, crew, weather, imports, route edits and map gestures can open none of these steps (`docs/build/13` §5 item 4).
- Where these behaviours come from: `STOP` without a confirmation follows VOC-03 and `docs/build/02` §4 (a stop request needs no new arming); refusing new motion after an unconfirmed stop is the sentence `docs/build/13` §3 quotes from `docs/build/03` §5; no swipe or long-press follows `docs/build/07` §4; local consent before authority follows MTR-06; separate requested, written and observed states follow MTR-04. Three things are proposals of this set, for the owners of `docs/build/03` and `13` to accept or replace: two separate taps to arm, the authority wording `THIS PHONE · MANUAL`, and the takeover acknowledgement button.
- The window after which a stop counts as unconfirmed, the motor's own steer timeout, and whether the remote and the phone link exclude each other are all `UNKNOWN`. They are measurements owed by WP-06c and WP-06d; this flow has slots for them and asserts none.

### Abort and undo

- Before step 6 the user may leave at any point: `Unlink` returns to `NO LINK`.
- After step 6: `STOP`, `Disarm`, the physical remote, and power isolation, in that order of preference for the app and the reverse order of authority. The remote and isolation always outrank the phone.
- Nothing in this flow can be undone in the sense of reversing a motor action. A press is not retried after an uncertain outcome.
- A lost link is not an abort: see the mid-run failure flow.

## Flow: Mark a catch mid-trip

Start: the Chart tab with a trip active. Feature F-FSH-02, with F-FSH-03 and F-VOC-02 as options.

| # | User does | Taps | App shows | Refuses when |
|---|---|---|---|---|
| 1 | taps `Mark catch` in the context bar (64dp) | 1 | at once: a feedback strip, `Catch recorded at <time> · <position> ±<n> m · fix <age> old.` Time and position are taken at the tap, before anything else (`app/(tabs)/trips.tsx:86-88`). The result is also announced to a screen reader | never. With no fix it still saves: `…with no position (position is off).` A catch without a position is valid |
| 2 | keeps fishing | 1 | the strip stays until the next action; the catch count rises; a catch symbol appears at the position | — |
| 3 | taps `Add catch details` (optional, any time later) | 2 | Catch: the capture panel `Recorded at the tap (cannot be edited)` and the editable details | — |
| 4 | fills species and size, taps `Save details` | 3 + typing | `Saved on this phone. Time and position are unchanged.` | a count that is not a whole number; a length that is not positive |

One tap. Today the same capture from Chart takes two — a switch to Trips, then `Mark catch` (`trips.tsx:134`) — and one from the Trips tab.

By voice, target: the microphone tool in the context bar (1) → speak "mark catch" → the transcript and `Confirm catch` with its seconds remaining → confirm (2). The capture time is the moment of the request, not of the confirmation (`app/command.tsx:175`). Today it is four taps from Trips (`Local commands`, `Listen for a command`, `Preview command`, `Confirm`). Recognition never saves by itself in either version.

A stale fix: the catch saves, and both the strip and the Catch screen carry the fix age; over 30 s it is labelled `STALE`. The original capture is never replaced by a later position.

### Abort and undo

- There is nothing to abort: the tap is the whole action.
- A wrong tap is undone from the feedback strip: NEW `Undo` for as long as the strip is shown, which moves the catch to Library › Deleted. After that, `Delete catch` on the Catch screen does the same.
- Deleting a catch that has photos erases the photos at once, and the dialog says so before it happens (`app/catch/[id].tsx:186`).
- A pending voice command expires after 15 seconds or on any interruption and saves nothing.

## Flow: Return to a productive spot

Start: the Chart tab. Features F-FSH-07, F-FSH-05, F-RTE-03.

| # | User does | Taps | App shows | Refuses when |
|---|---|---|---|---|
| 1 | taps a mark or catch symbol on the map | 1 | context bar: kind and name, coordinates, and `<distance> <bearing> from own ship (fix <age> old)` (`app/(tabs)/chart.tsx:865`). Overlapping symbols give a list to choose from | no fix: coordinates only, and `no position fix` in place of distance |
| 2 | taps `Open` | 2 | Mark: position, accuracy, source, when it was fixed, distance and bearing from own-ship, kind, tags, notes | — |
| 3 | taps `Advice to this mark` | 3 | Route advice review for a two-point session: own-ship to the mark, with distance, bearing, fix age and accuracy | no current fix; a stale fix; a fix with no accuracy |
| 4 | taps `Start advisory route` | 4 | the running advice of the guidance flow, eyebrow `ADVISORY ONLY` | as in the guidance flow |

Four taps from the chart to advice. When the spot is not on screen: Library → `Marks` or `Catches` → the row (2 taps), then steps 3 and 4. Search, date range and tag filters narrow the list offline (`app/(tabs)/library.tsx:125-165`).

Today steps 1 and 2 work and step 3 does not exist: advice needs a saved route of at least two points (`app/route/guidance/[id].tsx:102`), so returning to a single spot means reading the distance and bearing and steering by them.

What this flow never does: move the boat. Holding position at a spot is the motor's own anchor function (F-MTR-08) and travelling to one under power is F-RTE-08; both are blocked on hardware.

### Abort and undo

- Closing the context bar list or pressing back at any step changes nothing.
- `End advisory session` discards the session; the mark is untouched.
- Nothing in this flow writes to the library.

## Flow: Start and stop a crew session

**Status: FIXTURE-ONLY.** The service is a development identity fixture (`app/(tabs)/crew.tsx:104`). The flow below is the target interaction on that fixture. Features F-CRE-01, F-CRE-02, F-CRE-03.

Start: the Crew tab, not in a session.

| # | User does | Taps | App shows | Refuses when |
|---|---|---|---|---|
| 1 | looks | 0 | `NOT IN A CREW SESSION`. `Joining never publishes anything.` | — |
| 2 | taps `Join with an invitation`, enters the invitation, confirms | 2 + typing | `RECEIVE-ONLY · NOT PUBLISHING`; expiry time; the audience line; every category `off`; precision not chosen | an expired, leaked or malformed invitation; an unreachable service: `NOT CONNECTED TO A CREW SERVICE` and the `Connection` row |
| 3 | watches | 2 | incoming boats, each with its sample age; a boat with no update for 5 minutes is dropped from the list. Nothing of the user's is leaving the phone | — |
| 4 | taps `Allow position` | 3 | the category reads `on`. Still not publishing: a category permission is not a broadcast | not a publisher: the row says who can grant it |
| 5 | chooses `approximate` | 4 | the precision explanation, and that a precise position can reveal a spot | — |
| 6 | taps `Start publishing boat marker` | 5 | share preview: who will see it, which fields, which precision, until when | no fix; a stale fix; a simulated build; consent incomplete — each named beside the disabled control |
| 7 | taps `Publish` | 6 | state line `PUBLISHING position · approximate`; `SHARING` in the status rail for as long as publishing lasts — today that is while the Crew screen is open (`crew.tsx:60`), and on every screen only if decision D17 takes option B | — |
| 8 | taps `Stop publishing boat marker` | 1 from Crew; 2 from another screen through the status sheet, a path that exists only under D17 option B | `RECEIVE-ONLY · NOT PUBLISHING`; `SHARING` leaves the rail | never |
| 9 | taps `Revoke my membership` (`crew.tsx:139`) | 2 | a confirmation; then `NOT IN A CREW SESSION`. `Revocation stops future delivery. It cannot recall screenshots, exports, or copies already seen.` | — |

Six taps from nothing to publishing, three of them explicit consents (category, precision, publish). One tap to stop.

How long publishing lasts is decision D17. Today it stops the moment the Crew screen loses focus (`crew.tsx:60`), which is safe and makes it useless on the chart. The target keeps it running across screens while the app is in the foreground, on the condition that `SHARING` is in the rail the whole time; it always stops on backgrounding, session expiry, revocation and a stale fix.

### Abort and undo

- Steps 2 through 6 can each be reversed alone: a category back to `off`, precision changed, the preview cancelled.
- Stopping takes effect on this phone at once. Offline, the app says it cannot tell members who already hold the last position; that position ages out on their side.
- Leaving cannot recall what was already seen. The screen says so before and after.
- After a restart the session is receive-only at most: publishing never resumes (rule R20).

## Flow: A mid-run failure (motor drops, fix goes stale, app killed)

Three failures. Each has a present-day form and, for the motor, a Stage 4 form that is BLOCKED ON HARDWARE. The interface's job in all three is the same: say what is now unknown, keep what was saved, resume nothing.

**A. The fix goes stale** — exists today.

| # | Event | App shows | Refuses |
|---|---|---|---|
| 1 | no new fix for 30 s | rail `POS STALE <age>` in `warning`; own-ship in its stale form; no camera movement | course-up; `Advice to this mark`; a route point from own-ship |
| 2 | advisory guidance is running | `PAUSED · Position unavailable or stale` (guidance uses a 5 s limit, `src/routeGuidance.ts:18`); figures labelled `STALE` | resuming by itself |
| 3 | a trip is active | recording simply has no fixes to add; replay will show the gap as a gap (`app/replay/[id].tsx:125`) | drawing across the gap |
| 4 | publishing | `PUBLISHING PAUSED · fix is STALE <age>` | sending a stale fix as current |
| 5 | 10 minutes pass | rail `POS unknown`; own-ship removed | — |
| 6 | a fix returns | everything shows the new age; guidance stays paused until `Resume advice with current fix` (1 tap) | — |

**B. The app is killed or the phone restarts** — exists today.

| # | Event | App shows | Refuses |
|---|---|---|---|
| 1 | relaunch | Restart review, `Local review — starting disarmed`: boat, units, motor authority `NONE/UNVERIFIED`, prop state `UNKNOWN`, the open trip, the position setting | going straight to the tabs (`src/bootflow.ts:18-20`) |
| 2 | a trip was open | the trip is still open; its effort time includes the closed period; no track exists for it (`app/review.tsx:43-45`) | inventing the missing track |
| 3 | guidance, publishing or listening was running | `Guidance, crew publishing and listening do not resume after a restart.` | resuming any of them |
| 4 | user taps `Continue locally` | Chart (1 tap) | — |

**C. The motor link drops** — Stage 4 only.

| # | Event | App shows | Refuses |
|---|---|---|---|
| 1 | link lost while `ARMED · MANUAL` or `FOLLOWING ROUTE` | the status rail in `error`: `MOTOR LINK LOST — state unknown — use the remote`; session `TAKEOVER REQUIRED`; `PROP STATE: UNKNOWN`; authority `NONE/UNVERIFIED`; the last observed values removed, not greyed | any claim about what the motor is doing; any reuse of the last known state (`docs/build/13` §2) |
| 2 | route following was active | the route session ends as `ABANDONED — link lost`; advice continues only as advisory if a fix is current | commanding anything |
| 3 | the link returns | `LINK UNVERIFIED`. Nothing re-arms | re-arming by itself; resuming the route |
| 4 | the manufacturer's app took the link | the same as step 1, with the cause named | — |
| 5 | the app was killed while armed | on relaunch the review screen adds `A motor session was open when PlotDeck stopped. Motor state is unknown — use the remote.` | — |

What the motor itself does when the phone disappears is `UNKNOWN`: `docs/build/13` §4 requires it to be measured in WP-06c. Until it is, the copy claims nothing beyond "state unknown".

### Abort and undo

- None of these can be aborted; they happen to the user. The design duty is recovery.
- Every recovery is a deliberate tap: `Resume advice with current fix`, `Continue locally`, re-linking and re-arming.
- Saved data is never rolled back by a failure: drafts are stored on every edit and catches at the tap.
- A dismissed warning about an unconfirmed stop or a lost link stays in the status sheet's motor row until a new session is verified.

## Flow: Post-trip review and export

Start: the Trips tab with a trip active. Features F-FSH-01, F-FSH-03, F-FSH-06, F-RTE-06, F-FSH-08, F-OPS-01.

| # | User does | Taps | App shows | Refuses when |
|---|---|---|---|---|
| 1 | taps `End trip` | 1 | `End this trip?` · `Effort timing and track recording stop now.` · `Catches and the track stay in the Library.` | — |
| 2 | confirms | 2 | the trip moves to Past trips with its date and effort line; density returns to `PLANNING` | — |
| 3 | taps the trip | 3 | Trip: started, ended, effort, caught, catch per hour, track fixes and distance, catches | — |
| 4 | taps a catch, adds details and a photo, saves | 5 + typing | Catch: details saved; the photo `kept on this phone only` | camera permission refused: says no photo was taken |
| 5 | back, taps `Replay trip` | 7 | Trip replay: eyebrow `REPLAY · recorded <date>`; the track; catches appearing at their capture times; gaps stated | a trip with no track: `No recorded track` |
| 6 | back, taps `Export saved track GPX for Garmin` | 9 | share preview: the file name, `<n>` track points, and `Catches, trip notes and unsaved edits are not in GPX.` | no track |
| 7 | taps `Share file` | 10 | the system share sheet; afterwards `GPX file created` — the app states only that the file was made, because the share sheet does not report whether it was sent (`app/(tabs)/library.tsx:115`) | sharing unavailable: the file's location is shown |
| 8 | Boat → `Boat settings` → `Export backup` | 13 | the backup's file name, size, schema and SHA-256; a reminder that it holds exact positions | an active trip blocks restore, not export |

Thirteen taps for the whole evening; the first two end the trip and nothing after them is required.

Sharing a catch with its photo (F-FSH-08, target, subject to decision D18): Catch → `Share…` → share preview listing the fields that leave, `Shared copy: location data removed from the photo.`, and a three-way choice for the position (included, approximate, withheld) → `Share`. The private original never leaves outside a backup.

### Abort and undo

- `Keep fishing` at step 1 changes nothing. No screen offers a way to reopen an ended trip (`app/trip/[id].tsx` has no such control), and the dialog does not say so today; the confirmation gains `An ended trip cannot be restarted.`
- Every edit in step 4 can be changed again; the capture time and position cannot be edited at all.
- Cancelling the share preview or the share sheet leaves a file in the cache and sends nothing.
- An export cannot be recalled once sent; the preview is the moment to stop.
- `Delete trip` moves a finished trip to Library › Deleted; its catches stay.

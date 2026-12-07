# 04 — Experience model

Answers hard question **B** and frames the flows in `06-FLOWS.md`. Vocabulary, density modes and rule
numbers are from `00-CANON.md`. Paths starting `app/`, `src/` are relative to `apps/mobile/`.

## 1. Who is holding the phone

What the repository states, and nothing more:

- **One owner, one boat.** This iteration is personal and noncommercial (`docs/build/01` §1). The equipment on record is a Samsung Galaxy S22, a Riptide Terrova with i-Pilot and its physical remote, and a Garmin ECHOMAP UHD2 92sv with a GT56 transducer and no NMEA 2000 backbone (`docs/build/01` §1).
- **One water.** The pilot region is the Outer Banks and north-east North Carolina: Oregon Inlet to Cape Hatteras plus the Albemarle and Pamlico sounds (`docs/build/01` §1). The conditions screen's forecast point is Oregon Inlet Marina (`app/weather.tsx:112`).
- **The operator is always aboard and has the remote.** `docs/safety.md` rule 1 forbids unattended actuation; `docs/build/13` §2 treats the physical remote as the presumed fallback. Every motor design in this set assumes a second, independent way to control the motor is within reach.
- **A small invited crew.** The usable-build definition asks for two-person live sharing (`docs/build/01` §5). Crew members are friends and family who receive; some publish.
- **Conditions of use** named by the quality gates: bright daylight and dusk, a dry hand and a wet or gloved hand, stationary and moving (`docs/build/07` §6 item 4).

What is `UNKNOWN`, and what would resolve it:

| Unknown | Why it matters | Resolved by |
|---|---|---|
| Where the phone sits on the boat (mount, hand, pocket) | reach, glare angle, whether phone heading can ever be used (`docs/build/13` §4) | the owner stating it; then one on-water session |
| Which hand operates it and whether gloves are worn | target size and placement in `FISHING` and `UNDERWAY` | the wet/glove proxy test of 07 §6 |
| The iPhone model | every iPhone layout number | `docs/build/01` §1 says the first model "remains to be recorded"; `README.md` says the owner has no iPhone (decision D13) |
| The boat's hull draft and air draft | corridor screening against the boat rather than a typed number | the owner entering them (decision D10) |
| Typical running speed and trolling speed | any automatic `UNDERWAY` rule | one recorded track from a real trip (decision D7) |

No persona, age, eyesight or habit is assumed beyond this.

## 2. The four contexts

A context is the situation the person is in. A density mode is how the interface responds. The mapping is fixed: planning and review use `PLANNING`; fishing uses `FISHING`; underway uses `UNDERWAY`.

| | Planning | Fishing | Underway | Review |
|---|---|---|---|---|
| Where | at home, at the dock, in the truck | at the spot: anchored, drifting or on the trolling motor | running between spots under the main engine | at home or at the dock afterwards |
| Attention | sustained, seated | seconds at a time, between casts | a glance; eyes belong outside the boat | sustained |
| Hands | two, dry | one, wet or gloved | one, braced, or none | two, dry |
| Wants to | build a route, check pack and weather, set up the boat and a crew session | log a catch, mark a spot, check position and tide, know nothing is being shared by accident | know position age, next point, distance and bearing; touch nothing by accident | see what happened, add details, export, back up, stop sharing |
| Tolerates reading | paragraphs | one line | a number and a word | paragraphs |
| What the app can observe | no active trip | an active trip (`activeTrip`, `src/state/AppState.tsx`) | speed over ground on a current fix (`src/state/Position.tsx:11`) — not yet used | a finished trip is open |
| Density mode | `PLANNING` | `FISHING` | `UNDERWAY` | `PLANNING` |
| Leading tab | Chart, Library | Chart, Trips | Chart | Trips, Library |

The contexts do not get separate screens, tabs or navigation. The same five tabs and the same 29 screens serve all four; only density changes.

## 3. Journeys

One fishing day, following "A full fishing day" in `docs/build/01` §2. Each step names the screen, the feature, and what the user honestly meets at commit `aabbe4b`.

**J1 — The evening before (planning).**

| Step | Screen | Feature | Today |
|---|---|---|---|
| Check the chart pack and its editions | Chart packs | F-MAP-02 | Works against a pack file copied to the phone; with none, the notice says no pack is active (`app/chart/packs.tsx:171`) |
| Refresh and read conditions | Coastal conditions | F-WEA-01 | Works online; each section shows its own age (`app/weather.tsx:142-146`) |
| Build a six-stop route | Chart, Route editor | F-RTE-01, F-RTE-02 | Works; every edit is stored as a draft (`app/route/[id].tsx:79-85`) |
| Screen the corridor | Route clearance | F-MAP-08 | Works with a pack; without one every leg reads unchecked (`app/chart/clearance.tsx:43`) |
| Declare which legs are manual transit | Route editor | F-RTE-07 | Not possible: no leg mode exists |
| Set a phone reserve | Boat | F-PWR-02 | Not settable; a fixed reserve alert exists |
| Start an expiring crew session | Crew | F-CRE-01 | Fixture only: needs a development server and typed identifiers |

**J2 — At the ramp (planning, turning to underway).**

| Step | Screen | Feature | Today |
|---|---|---|---|
| Open the app with poor signal | Root redirect → Restart review → Chart | F-FND-01, F-FND-02 | Works; one extra tap on the review screen every time (gap G14) |
| Turn on position | Chart | F-MAP-06 | Works from the context action (`app/(tabs)/chart.tsx:545`) |
| Start the trip | Trips | F-FSH-01 | Works; three optional fields then `Start trip` (`app/(tabs)/trips.tsx:57-70`) |
| Confirm nothing is being shared and the motor is not under app control | status rail | F-FND-03 | Motor: yes, `NO CONTROL`. Sharing: the rail cannot say (gap G8) |

**J3 — Running to the first spot (underway).**

| Step | Screen | Feature | Today |
|---|---|---|---|
| Follow advice to the next point | Route advice | F-RTE-03 | Works as a list of numbers; no map; leaving the screen ends the session (gap G16) |
| Glance at position age | status rail | F-FND-03 | Works; 12sp text |
| Track is recorded | — | F-RTE-04 | Works while the app is in the foreground (`src/state/Position.tsx:134-152`) |

**J4 — Fishing (fishing).**

| Step | Screen | Feature | Today |
|---|---|---|---|
| Mark a catch in one tap | Trips | F-FSH-02 | Works on Trips only; from Chart it is a tab switch plus a tap (gap G6) |
| Mark a catch by voice | Local commands | F-VOC-02 | Three taps and a confirmation from Trips; spoken behaviour on a device NOT RUN |
| Mark the spot | Chart, Trips | F-FSH-04 | Works; saves the latest fix with no age check (gap G2) |
| Check the tide | Coastal conditions | F-WEA-01 | Two tabs away from Chart (gap G5) |
| Hold position or move on the trolling motor from the phone | Motor panel | F-MTR-06 to 08 | Not available by design; the physical remote is the control |

**J5 — Running home (underway).** As J3. Ending the trip is on Trips behind a confirmation that says effort timing and track recording stop (`app/(tabs)/trips.tsx:149`).

**J6 — That evening (review).**

| Step | Screen | Feature | Today |
|---|---|---|---|
| End sharing | Crew | F-CRE-02 | Publishing has already stopped when the Crew screen lost focus (`app/(tabs)/crew.tsx:60`); membership is revoked by a button (`crew.tsx:139`) |
| Add species, size and photos | Catch | F-FSH-03 | Works; the original time and position cannot be edited (`app/catch/[id].tsx:87`) |
| Replay the trip | Trip replay | F-FSH-06 | Works from stored fixes; gaps are stated, not bridged (`app/replay/[id].tsx:123-127`) |
| Export to the plotter | Mark, Route editor, Trip | F-RTE-06, F-DEV-03 | Works as a file handoff; the app says it cannot confirm import (`app/boat/garmin.tsx:97`) |
| Back up | Boat settings | F-OPS-01 | Works; the file's size and hash are shown (`app/boat/settings.tsx:213-220`) |

The journeys show where the day breaks today: at the ramp (an extra screen), under way (advice without a map), and at the spot (capture and tide are a tab away from the chart). Stages 0–2 in `02-FEATURE-SET.md` §5 are ordered to close those three.

## 4. What changes between contexts and what never may

### What changes

| Dimension | Planning / Review (`PLANNING`) | Fishing (`FISHING`) | Underway (`UNDERWAY`) |
|---|---|---|---|
| **Density** | full detail; lists with subtitles; explanations inline | one line per fact; explanations behind `Details` | one number and one word per region; no lists |
| **Target size** | 48dp minimum | 64dp minimum | 72dp minimum |
| **Type scale** | body 15, data 14 | body 17, data 18 | data at display 30; body limited to one line |
| **Control placement** | tools in the tool column (five); secondary actions visible | tool column reduced to three; primary action spans the context bar in the lower third | tool column reduced to two; one action; nothing destructive on screen |
| **Chart primary action** | context-dependent: `Turn on position`, `Mark spot`, `Done — review route` (as `app/(tabs)/chart.tsx:524-546`) | `Mark catch` while a trip is active; `Mark spot` beside it as secondary | `Mark catch` only, at 72dp: the one write left on screen; nothing destructive is shown |
| **Copy** | full sentences with source and age | state word, value, age | state word and value; age only when stale |
| **Status rail** | one row | one row, larger values | two rows: the three fixed slots in their usual order, then the escalation slot |
| **Text entry** | everywhere | only after `Add details` | none |
| **Map gestures** | pan, zoom | pan, zoom | pan, zoom; course-up offered when a course is available |

### What never changes

1. **Meaning of an action.** A control does the same thing in every density mode. `Mark catch` always saves the request-time position and time and nothing else.
2. **Labels and state words.** `SIMULATED`, `STALE`, `UNKNOWN`, `NO CONTROL`, `ADVISORY ONLY` are spelled and capitalised identically everywhere.
3. **Colour meaning.** `warning` is not-current or not-proven; `error` is failure or destruction; `accent` is selection. In every mode, in both palettes.
4. **The banner and the status rail's three fixed slots.** Present, in the same order, on every screen and in every mode (rule R2).
5. **Motor honesty.** `PROP STATE: UNKNOWN` and motor authority `NONE/UNVERIFIED` are shown wherever motor state is shown, at every density. No mode hides a motor warning or shortens one into ambiguity (07 §2).
6. **The position of a qualified stop or takeover control,** when one exists: same edge, same order, same label, at least 72dp, in all three modes.
7. **Units and sources.** A number keeps its unit and, on selection, its source and age.
8. **Confirmation requirements.** What needs a confirmation in `PLANNING` needs it in `UNDERWAY`. A larger mode never removes a guard; `UNDERWAY` removes the control instead.
9. **Advisory status.** Guidance, corridor screening and weather remain labelled advisory in every mode.
10. **Privacy state.** Whether a position is being published is shown identically in every mode.

A density change is announced in one line in the context bar the first time it happens in a session (`Larger controls while this trip is active. Change in Boat settings.`) and is otherwise silent.

## 5. Errors, interruption and recovery

The rule behind every row: the interface says what happened, what was kept, and what did not resume (rule R20). Nothing is retried silently where the retry could publish, record, or — in Stage 4 — move.

| Event | What the user sees | What is kept | What never resumes by itself | Evidence today |
|---|---|---|---|---|
| App killed or phone restarted | Restart review, titled as starting disarmed; boat, units, active trip, position setting | every saved record; route drafts; the open trip | guidance, publishing, listening, any motor state | `app/review.tsx:16-28`; `src/bootflow.ts:18-20` |
| Trip was open across the restart | the same screen adds that effort time includes the closed period and no track was recorded | the trip, still open | track recording restarts only when a fix arrives in the foreground | `app/review.tsx:41-46` |
| Position permission denied | `denied` in the rail; the context bar says whether asking again is possible or Settings is needed | everything; marks and catches can still be saved without a position | no repeated prompt | `app/(tabs)/chart.tsx:815-818` |
| Fix goes stale | `STALE <age>` in the rail; own-ship ring changes to its stale form; guidance pauses with a reason | the last fix, labelled | guidance stays paused until the user taps resume with a current fix | `app/route/guidance/[id].tsx:39-41,115` |
| Fix expires (over 10 min) | `unknown` in the rail; own-ship removed | — | — | `src/status/statusModel.ts:55` |
| A request fails (no signal) | a notice naming the failure; cached sections stay with their own ages | the cache | no background retry | `app/weather.tsx:62,145` |
| Cached data ages out | the value is withheld and the notice says expired, with the time | provenance lines | — | `app/weather.tsx:150-151` |
| App goes to the background while listening | listening stops; any pending command is dropped; state reads interrupted | typed text | listening and the pending confirmation | `app/command.tsx:40-47,68-73` |
| Microphone permission denied | a sentence that no audio was captured; typed commands remain | everything | — | `app/command.tsx:105-108` |
| Leaving the Crew screen while publishing | publishing stops | consent settings on the server | publishing | `app/(tabs)/crew.tsx:60` |
| Crew request refused or session expired | the refusal text; an empty state saying a new invitation is needed | local records | — | `app/(tabs)/crew.tsx:45-46,164` |
| GPX file invalid or too large | `Not imported:` and the reason; nothing saved | the library, untouched | — | `app/import.tsx:43-45,70` |
| Chart pack fails verification | `Pack rejected` with the failure; the pack in use is unchanged | the previous pack, kept for rollback | — | `app/chart/packs.tsx:97` |
| Pack switch or rollback during a trip | a confirmation naming the consequence | the current pack unless confirmed | — | `app/chart/packs.tsx:131-136,144-149` |
| Restore file refused | a notice that nothing on the phone was changed | everything | — | `app/boat/settings.tsx:188,201` |
| Restore attempted during a trip | the control is disabled with `End the active trip before restoring.` | everything | — | `app/boat/settings.tsx:225-229` |
| Route save fails validation | `Not saved — still a draft` and the reason | the draft | — | `app/route/[id].tsx:106` |
| Phone reserve reached | `PHONE LOW` in the escalation slot (NEW) | everything | — | today only the word `LOW` in the status sheet (`src/status/statusModel.ts:104`) |
| Storage full | `UNKNOWN` — no screen read while writing this set handles it; `docs/build/02` §5 requires a warning that does not block a stop request | — | — | resolve by a full-disk test on the S22 |
| Incoming call, screen lock | for local features: the same as going to the background | everything | listening, guidance advice while not in the foreground | `app/command.tsx:68-73`; guidance foreground-only (`app/route/guidance/[id].tsx:21`) |
| Motor link drops, stop not confirmed, physical-remote takeover (Stage 4 only) | specified in `06-FLOWS.md`, flows 4 and 8 | the journal | authority; every motor state returns to unknown | `docs/build/13` §2 |

Recovery patterns, used everywhere:

- **Notice with the next step.** A failure notice ends with what the user can do, or says that nothing needs doing.
- **Retry is a button, not a loop.** The `failed` value state may carry `Retry` (`src/ui/Blocks.tsx:288-306`).
- **Drafts survive.** Anything the user typed or drew is stored before any step that can fail (already true for routes).
- **Deletion goes to Library › Deleted.** The one exception is stated before it happens: deleting a catch erases its photos at once (`app/catch/[id].tsx:184-186`).
- **A reopened session starts quiet.** Position resumes only if the OS still grants the permission (`src/state/Position.tsx:62-66`); everything else waits for a tap.

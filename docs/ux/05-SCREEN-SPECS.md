# 05 — Screen specs

One section per screen in `01-SCREEN-INVENTORY.md` §2, in the same order: 29 sections. Answers hard
questions **D** and **F** (with `07-STATES-AND-COPY.md`). Heading levels follow the deliverable contract
literally: each screen is a `###` heading and its four parts are `##` headings.

Conventions used in every section:

- **Chrome** is the banner (simulated builds) and the status rail. It is drawn above every screen by the root layout (`app/_layout.tsx:46-58`) and is not repeated in the layouts below.
- **Back row** is the NEW 48dp row at the top of every stack screen naming where it returns.
- State codes S01–S12 are defined in `00-CANON.md` §5. **Chrome only** means this screen's body does not change in that state, because it reads nothing the state affects; whatever the banner and status rail show for that state (`07-STATES-AND-COPY.md` §1) is all there is. For S05 that is nothing at all until a request fails, because the app has no network source. **No effect**, **Not applicable** and **None** mean the same for a state that cannot touch the screen.
- A string in `code` with a `path:line` exists today. A string marked NEW is specified here.
- Paths starting `app/`, `src/` are relative to `apps/mobile/`.
- Portrait layouts are at 360dp width. Landscape is 780×360dp on the S22. iPhone dimensions are `UNKNOWN` (no model recorded); iPhone uses the same layouts with its own safe-area insets.

### Chart — `app/(tabs)/chart.tsx`

## Layout at 360dp

Top to bottom: pack strip (32dp, one line) · map (the remainder, at least half the height left after chrome and tab bar) · context bar (96dp collapsed, up to 45% expanded). Over the map: tool column on the trailing edge (layers, orientation, recenter, tools, search) and the legend tool at the leading bottom corner. Nothing else floats (`03-DESIGN-SYSTEM.md` §4).

What occupies the map, by state:

| Map state | Drawn | Not drawn |
|---|---|---|
| no chart pack | plotting sheet in `canvas`; the user's marks, catches, routes, draft, track; own-ship if a fix exists | any coastline, depth, hazard, aid, grid texture or placeholder |
| pack active, inside coverage | the pack's own style with hidden layer groups removed (`chart.tsx:257`); coverage outline; user data above it | anything not in the pack |
| pack active, outside coverage | plotting sheet beyond the outline | chart content |
| overzoomed: camera zoom (tracked at `chart.tsx:273`) above the highest `maxzoom` among the pack manifest's scale bands (`src/chart/manifest.ts:31-37`) | the pack as rendered | — ; the pack strip says the detail is enlarged, not added |

Context bar, one state at a time, in this priority: tool panel open › route draft › picked item list › chart objects at a tap › active trip › position. The single primary action per state: `Done — review route` (draft), `Mark catch` (active trip), `Mark spot` (position on, fix present), `Turn on position` (position off or denied).

Map touch rules (unchanged from `chart.tsx:276-291`): a tap adds a draft point while drafting, a measure point while measuring, sets the ring centre while picking, and otherwise inspects. Long-press offers to place a mark by hand. No map gesture is ever a motor command.

Orientation: north-up by default. The orientation tool switches to course-up only when the latest fix is recent, reports a course, and the boat is moving fast enough for it to mean something (`src/chartControls.ts:84-90`); otherwise the tool is disabled and the context bar gives the reason. Course-up rotates the map only: it changes no advice and no control.

Layer control: the layers tool opens the panel of pack layer groups (depth, soundings, aids, hazards, land, coverage; `src/settings.ts:17`) plus NEW rows for the user's own layers (marks, catches, routes, track, crew). A group the pack cannot supply is listed as `UNAVAILABLE` with its reason (`chart.tsx:639-641`).

Overlapping features: a tap that hits more than one thing opens a list; the app never chooses (`chart.tsx:850-852`). Chart objects and the user's items appear in one scrolling list, user items first.

Motor dock: absent. It appears only in a build where F-MTR-06 has passed its hardware gate, as a 72dp strip directly under the status rail, in the same place as on every other screen.

## Landscape

Map fills the leading side; pack strip and context bar stack in a trailing side column of at most 45% width, which scrolls (`chart.tsx:557-566,881`). The tool column stays on the map's trailing edge. With banner and rail taking 96dp of a 360dp-high window, map height is the constraint: the side column must never push the map below 200dp. Tab-bar height in landscape is `UNKNOWN`; measure on the device.

## States

| Code | This screen |
|---|---|
| S01 | Plotting sheet, zoomed out. Context bar: `Nothing to plot yet. Turn on position, or add marks and routes from the Library.` (`chart.tsx:450`) and primary `Turn on position`. No tour, no overlay |
| S02 | Pack strip `NO CHART PACK · plotting sheet only`. Search and clearance tools shown disabled with the reason. Layers panel says there are no chart layers (`chart.tsx:633`) |
| S03 | No own-ship symbol. Context bar `Waiting for the first position fix…` (`chart.tsx:820`) or the off text. `Mark spot` disabled with `Needs a position fix.` Recenter offers the last inspected point or route start, labelled as such (`src/chartControls.ts:99-101`) |
| S04 | Own-ship in its stale form; context bar `STALE <age>` beside the coordinates. Course-up disabled with the fix age. `Mark spot` per decision D2. No camera animation |
| S05 | Chrome only for the map: charts are local. A weather sheet, if open, shows cached ages |
| S06 | Context bar: `Location permission denied. Turn on position to ask again.` or `Location permission is blocked. Allow it for PlotDeck in Android Settings.` (`chart.tsx:817-818`) |
| S07 | Chrome only. A simulated position, if a build ever supplies one, is drawn in `warning` and its line begins `SIMULATED ·` |
| S08 | No motor dock. Nothing on this screen refers to the motor |
| S09 | No crew markers; no motor dock |
| S10 | A layer group the pack lacks: `<group> — UNAVAILABLE. <reason>` |
| S11 | Pack failed to load: pack strip `CHART PROBLEM` plus the problem text (`chart.tsx:387`); map falls back to the plotting sheet |
| S12 | Pack opening: pack strip `Opening chart pack…`; the plotting sheet shows meanwhile, never a blank or frozen frame |

## Copy

Existing and kept: `No chart pack installed — plotting sheet only. No coastline, depths, hazards or aids are shown.` (`chart.tsx:387`, moves to the pack-strip detail) · `ROUTE DRAFT · ADVISORY ONLY` (`:504`) · `Tap to add a point.` `Changes save as a draft.` (`:510`) · `Outside chart pack coverage — no chart data here. The outlined area is what the pack covers.` (`:586`) · `No chart objects at this point.` (`:593`) · `Placed by hand on the sheet — no measured accuracy.` (`:220`) · range-ring sentence ending `distance only, not a safety or protected-area boundary.` (`:445`).

NEW: `NO CHART PACK · plotting sheet only` · `OVERZOOM · detail is enlarged, not added` · `STALE <age>` beside coordinates · `Recenter on last fix (STALE <age>)` · `Needs a position fix.` · `Add mark at chart centre`.

### Trips — `app/(tabs)/trips.tsx`

## Layout at 360dp

No active trip: title · start panel with the trip name prefilled as `Trip <date>` (`trips.tsx:57`), optional species and method, primary `Start trip` at 64dp · microphone entry to Local commands · past trips list.

Active trip: eyebrow `●  TRIP IN PROGRESS` (`trips.tsx:117`) · trip name and elapsed time at display size · three figures: catches, track points, catch per hour (`—` when not computable, `trips.tsx:127`) · primary `Mark catch` at 64dp · the saved-feedback strip with `Add catch details` · `Mark spot` · `Trip details` · `End trip` last, 24dp below, in the danger treatment.

Elapsed time, catch count, position quality and `Mark catch` are visible without scrolling at default font size; everything else may scroll.

## Landscape

Two columns: figures and `Mark catch` leading; feedback strip and secondary actions trailing. Past trips move below both.

## States

| Code | This screen |
|---|---|
| S01 | Start panel and the empty state `No finished trips yet` (`trips.tsx:24`) |
| S02 | Chrome only |
| S03 | Notice: `Position is off, so no track is recorded and catches have no position. Turn it on from the Chart.` (`trips.tsx:130`). `Mark catch` still works; `Mark spot` disabled with `Mark spot needs a position fix.` (`:142`) |
| S04 | `Mark catch` saves with the fix age stated in the feedback (`fix <age> old`, `:95`). `Mark spot` per decision D2 |
| S05 | Chrome only: trips are local |
| S06 | As S03, with the denied wording |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Chrome only |
| S10 | Not applicable: nothing here depends on a device capability; stated as chrome only |
| S11 | A failed write shows `Not saved:` and the reason in a notice above the button; the button stays enabled |
| S12 | None: all reads are local and synchronous |

## Copy

Existing: `Catch recorded at <time> · <lat lon> ±<n> m · fix <age> old.` and the positionless form (`trips.tsx:94-95`) · `Track records while PlotDeck is open.` (`:132`) · dialog `End this trip?` / `Effort timing and track recording stop now.` / `Keep fishing` / `End trip` (`:149-152`).

Changed: the footer `Everything here is stored on this phone only. Nothing is shared.` (`trips.tsx:42`) becomes `Trips are stored on this phone.` The second sentence cannot be promised from this tab while Crew can publish.

NEW: end-trip dialog adds `Catches and the track stay in the Library.`

### Library — `app/(tabs)/library.tsx`

## Layout at 360dp

Title · search field · segment control with five segments Routes, Marks, Catches, Trips, Deleted (`library.tsx:14`) · one primary action for the segment, above the list (`New route` on Routes, `New mark by coordinates` on Marks, none elsewhere) · `Import GPX` and `Export GPX` as two half-width outlined buttons · `Filters` (date range, tag) for Marks and Catches, collapsed by default · result list.

Actions sit above the list so a long library never buries them (gap G17). `Export GPX` opens the share preview listing counts and what GPX cannot carry before the share sheet.

## Landscape

Search and segments in a leading column of 280dp; list in the trailing column.

## States

| Code | This screen |
|---|---|
| S01 | `No routes yet` with `Everything is stored on this phone and searchable offline.` (`library.tsx:172-174`) and the segment's primary action |
| S02 | Chrome only |
| S03 | Chrome only; rows show stored positions, not live ones |
| S04 | Chrome only |
| S05 | Chrome only: search is local |
| S06 | Chrome only |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Chrome only |
| S10 | Sharing unavailable on the device: `The GPX file was written to <path> but this device cannot open a share sheet.` (`library.tsx:111`) |
| S11 | Invalid date filter: `Days must be real dates written YYYY-MM-DD, with From on or before To. Nothing is listed until they are.` (`:167`). Export failure: `Export failed` and the reason (`:208`) |
| S12 | None |

## Copy

Existing: search placeholder `Search names, folders, tags, species, notes` (`library.tsx:128`) · `Species not recorded` (`:55`) · `Deleted <time> · tap to restore` (`:77`) · export result naming counts and stating `Unsaved route drafts, catch details and PlotDeck-only fields are not in GPX.` (`:118`) · `Nothing leaves the phone unless you export or share it.` (`:212`).

### Crew — `app/(tabs)/crew.tsx`

## Layout at 360dp

Title · **session panel**: one state line, expiry with `Set session to one hour` (`crew.tsx:138`), the audience line, and `Revoke my membership` last in the danger treatment (`crew.tsx:139`) · **crew owner only**: `Grant publisher` and `Remove publisher grant` for a named member (`crew.tsx:123-124`) · **what I publish**: six category rows (position, marks, catches, route revisions, check-ins, rendezvous; `crew.tsx:13`) each showing `off` or `on` with a button named for the action it performs, then the precision choice exact, approximate, delayed · **live boat marker** control · **incoming**: boats with sample age, then received shares with their delivery state and `Acknowledge <category>` on a delivered one (`crew.tsx:170`) · **send**: pick a saved item, which opens the share preview · `Connection` row to Crew connection.

The state line is the first thing on the screen and is one of: `NOT IN A CREW SESSION` · `RECEIVE-ONLY · NOT PUBLISHING` · `PUBLISHING <categories> · <precision>`. While publishing, the same fact is in the status rail as `SHARING`.

No filled action invites publishing. The only filled actions are `Join with an invitation` (no session) and `Stop publishing boat marker` (while publishing).

A check-in or rendezvous takes its position from own-ship or a saved mark. Typed latitude and longitude fields (`crew.tsx:158-159`) leave this tab.

## Landscape

Session panel and publish controls leading; incoming and send trailing.

## States

| Code | This screen |
|---|---|
| S01 | `NOT IN A CREW SESSION`. `Joining never publishes anything.` (from `crew.tsx:104`) and `Join with an invitation` |
| S02 | Chrome only |
| S03 | Live marker control disabled: `Needs a position fix.` Receiving still works |
| S04 | Publishing pauses; state line `PUBLISHING PAUSED · fix is STALE <age>`. A stale fix is never sent as current |
| S05 | Request fails: the refusal or failure text; incoming boats keep their last sample with a growing age and drop after 5 min (`crew.tsx:165`). Pausing while offline says it cannot reach members already holding the last position |
| S06 | As S03 with the denied wording; receive-only is unaffected |
| S07 | Banner present. Simulated positions are never published (`docs/build/02` §7); the live marker control is disabled with that reason |
| S08 | Chrome only. No crew role can touch the motor; the screen says nothing about it |
| S09 | Service unreachable or not configured: state line `NOT CONNECTED TO A CREW SERVICE`, link-state word `not connected`, and the `Connection` row |
| S10 | Development fixture: a standing notice `Development identity fixture only.` (`crew.tsx:104`). Audience names unavailable from the fixture is stated in the audience line |
| S11 | `<status>: request refused or access ended` (`crew.tsx:45`); revoked: `Crew access expired or revoked` / `A new explicit invitation is required.` (`:164`) |
| S12 | `Loading crew session…` in the session panel; publish controls disabled until it resolves |

## Copy

Existing and kept: the precision explanation beginning `Exact sends the selected point.` (`crew.tsx:132`) · `Revocation stops future delivery. It cannot recall screenshots, exports, or copies already seen.` (`:140`) · `Foreground only. Starts only after you tap; stops when this screen closes.` (`:152`; the last clause changes if decision D17 takes option B) · `Catch photos and their metadata stay on this phone.` (`:144`).

NEW: the three state lines above · audience line `Seen by: <names>` or `Seen by: every member of this session — names unavailable from the development fixture` · `A precise position can reveal a fishing spot even when catch positions are hidden.` (CRE-05) shown beside the precision choice.

### Boat — `app/(tabs)/boat.tsx`

## Layout at 360dp

Title · boat panel: name, units, hull draft, air draft (`boat.tsx:32-35`) · **area rows**: one row per area with a chevron to its screen, each showing facts that screen already owns and never a rolled-up verdict — Motor (two values: `Motor authority` `NONE/UNVERIFIED` and `PROP STATE` `UNKNOWN`), Garmin (link state), Instrument sources (link state), Recorded sonar (bundles imported), Live sonar (its maturity word), Coastal conditions (age of the last refresh) · phone power panel: battery, power state, power saver, thermal, runtime range (`boat.tsx:82-86`) · boat banks, each `unavailable` with the hardware it needs (`boat.tsx:92-97`) · `Boat settings` row.

The seven stacked full-width buttons (`boat.tsx:41-76`) become area rows so the tab shows state before it asks for a tap. They are entry rows, not the capability ledger: the ledgers stay on the Motor panel and Garmin screens, row by row. The Live sonar row keeps the navigation call that `test/sonar-live.test.ts:52` pins. There is no filled action: Boat is a place to read.

## Landscape

Boat panel and ledger leading; power and banks trailing.

## States

| Code | This screen |
|---|---|
| S01 | Name `unknown`, drafts `unknown`, default units; area rows show their facts; runtime `— (<reason>)` |
| S02 | Chrome only |
| S03 | Chrome only |
| S04 | Chrome only |
| S05 | Coastal conditions row shows the age of the last refresh or `no cached conditions` |
| S06 | Chrome only |
| S07 | Chrome only; the Motor row's two values do not change |
| S08 | The Motor row shows both values. Today the tab renders them as two rows labelled `Motor authority` and `Prop state` (`boat.tsx:78-79`); NEW: the second label takes the canonical capitals `PROP STATE` |
| S09 | Garmin and Instrument rows: `not connected`. Banks: `unavailable` |
| S10 | Live sonar row `NOT BUILT`; plotter control `UNSUPPORTED` appears on the Garmin screen, not here |
| S11 | A power reading the OS does not supply: `unknown` (`boat.tsx:82`); thermal `unknown · no OS thermal reading in this build` (`:85`) |
| S12 | Runtime range before enough samples: `— (<reason>)` (`:86`) |

## Copy

Existing: `Dimensions stay unknown in this build; no physical value is invented.` (`boat.tsx:38`) · the runtime explanation beginning `Phone readings come from the operating system.` (`:89-90`) · `Needs <hardware>.` under each bank (`:95`).

Changed: `Motor panel (read-only)` (`boat.tsx:51`) and its hint `There is no transport and no control.` (`:57`) become the Motor area row with its two values and no summary word, subject to decision D1.

### Root redirect — `app/index.tsx`

## Layout at 360dp

No interface of its own. While fonts load the root layout renders nothing and the native launch screen stays up (`app/_layout.tsx:17-32`); then this route redirects to Chart on first run or to Restart review otherwise (`app/index.tsx:13`; `src/bootflow.ts:8-10`). The banner and rail appear with the first real screen.

## Landscape

Same; the launch screen is the system's.

## States

| Code | This screen |
|---|---|
| S01 | Redirects to Chart |
| S02 | Not applicable here; shown by Chart after the redirect |
| S03 | Not applicable; no position is requested at launch (`src/state/Position.tsx:45-48`) |
| S04 | Not applicable |
| S05 | No effect: boot uses no network (`src/state/AppState.tsx:40-55`) |
| S06 | Not applicable: nothing is requested |
| S07 | The banner appears with the first screen |
| S08 | Not applicable; stated on the review screen |
| S09 | Not applicable |
| S10 | Not applicable |
| S11 | Font load failure is unhandled today: the layout ignores the error value and would stay blank (`app/_layout.tsx:22-32`). NEW: on a font error, continue with system fonts and record it in the status sheet |
| S12 | The native launch screen, with no progress animation and no text that could be read as status |

## Copy

None.

### Restart review — `app/review.tsx`

## Layout at 360dp

Title `Local review — starting disarmed` (`review.tsx:16`) · one paragraph · a panel of rows: boat name, units, palette, motor authority, prop state, active trip, position (`review.tsx:22-28`) · fixed footer with the primary `Continue locally`.

The primary action is filled and pinned to the footer so it is visible without scrolling at default font size; `specs/wp01-design-gate-remediation.md` records it once rendering below the visible area. Today it has no primary treatment (`review.tsx:30-40`).

## Landscape

Rows in two columns; footer unchanged.

## States

| Code | This screen |
|---|---|
| S01 | Never shown on first run (`src/bootflow.ts:18-20`) |
| S02 | Chrome only; the pack state is Chart's to show |
| S03 | Row `Position: off` or `on` — the saved setting, not a live fix (`review.tsx:28`) |
| S04 | Same row; the rail carries the live age |
| S05 | Chrome only |
| S06 | Row reads `on`; the rail reads `denied`. NEW: the row reads `on — permission no longer granted` |
| S07 | Banner present; rows unchanged |
| S08 | Rows `Motor authority` `NONE/UNVERIFIED` and `Prop state` `UNKNOWN` (`review.tsx:25-26`); NEW: the second label takes the canonical capitals `PROP STATE` |
| S09 | Chrome only |
| S10 | Chrome only |
| S11 | A setting that cannot be read shows `unknown`, per the screen's own promise (`review.tsx:48-49`) |
| S12 | None: boot state is read before the first frame |

## Copy

Existing: `PlotDeck restarted. It never auto-resumes any control state.` (`review.tsx:18`) · the open-trip paragraph (`:43-45`) · `Motor authority and prop state never carry over between launches in this build.` (`:50`).

NEW: one line, `Guidance, crew publishing and listening do not resume after a restart.`

### Local commands — `app/command.tsx`

## Layout at 360dp

Back row · title · one notice stating on-device speech only and that no motor command path exists (`command.tsx:203`) · speech panel: availability sentence, voice state, `Listen for a command`, `Cancel listening` while listening, the spoken-confirmation toggle · command field with `Preview command` · result notice · `Confirm <kind>` when a preview is pending, with the seconds remaining · `Add catch details` after a catch.

One filled action at a time: `Listen for a command` when nothing is pending; `Confirm <kind>` when a preview is pending. Today both can be filled together (`command.tsx:208,224`).

## Landscape

Speech panel leading; command field, preview and result trailing.

## States

| Code | This screen |
|---|---|
| S01 | Speech unchecked: `Check on-device recognition before granting microphone permission.` (`command.tsx:28`); typed commands work at once |
| S02 | Chrome only |
| S03 | A catch saves without a position; a spot is refused: `Spot not saved: no fresh request-time position fix.` (`:181`) |
| S04 | As S03 for a spot; a catch records the request-time fix |
| S05 | No effect: recognition is on-device only (`:112`) |
| S06 | `Microphone permission was not granted. No audio was captured.` (`:107`); voice state names typed commands as still working (`:206`) |
| S07 | Chrome only; commands write real local records in a simulated build, and the result says `saved locally` |
| S08 | A motor or navigation phrase is rejected with the existing refusal; nothing is sent anywhere |
| S09 | Not applicable: no link is used |
| S10 | No on-device recognizer or no installed language model: the two existing reasons (`:79,86`); `Listen` disabled beside them |
| S11 | `On-device speech failed: <message>. No command was run.` (`:64`); `Command failed; nothing was confirmed saved.` (`:194`) |
| S12 | Voice state `requesting` then `listening`; `Listening on-device. No command will run until you review and confirm it.` (`:111`) |

## Copy

Existing: `Try “Mark catch”, “Mark spot”, or “Status”.` (`command.tsx:213`) · `Preview: save a catch. Tap Confirm within 15 seconds. No action has occurred.` (`:159`) · the closing line that unrecognized, negated, sharing, navigation and motor requests do nothing (`:228`).

NEW: `Confirm within <n> s` on the confirm button.

### Import GPX — `app/import.tsx`

## Layout at 360dp

Back row · title (`Import GPX`, or the round-trip title, `import.tsx:65`) · one paragraph on what becomes what · `Choose a GPX file` · after a file is read: the review list, each item a selectable row with its verdict (`New`, `Duplicate`, `Same name, different position`, `Same position, different name`; `import.tsx:19-24`) and detail · problems as notices · a `Fields not kept` panel · primary `Import <n> selected item(s)`.

## Landscape

Review list leading; problems, fields not kept and the primary action trailing.

## States

| Code | This screen |
|---|---|
| S01 | The paragraph and `Choose a GPX file` only |
| S02 | Chrome only |
| S03 | Chrome only: imported positions are the file's |
| S04 | Chrome only |
| S05 | No effect: files are local |
| S06 | Picker cancelled or refused: the screen stays on the choose step with no error |
| S07 | Chrome only |
| S08 | Chrome only; an import can never arm or steer (`docs/build/09` §2) |
| S09 | Round trip without the plotter backup acknowledgement: `Round-trip import is locked: complete the plotter backup checklist on the Garmin screen first.` (`import.tsx:73`) |
| S10 | A file with nothing usable: `No usable items in this file.` (`:91`) |
| S11 | `Not imported: <reason>` (`:70`), including the 20 MiB limit (`:44`); a failed write: `nothing was saved` (`:125`) |
| S12 | Reading a large file: `Reading <file>…` in place of the review list; the choose button disabled |

## Copy

Existing: `Nothing is merged into or overwrites existing items.` (`import.tsx:67`) · the duplicate rule naming its tolerance in metres (`:88`) · `Imported <n> mark(s), <n> route(s) and <n> finished trip track(s).` (`:123`).

### Coastal conditions — `app/weather.tsx`

## Layout at 360dp

Back row · title · the planning notice (`weather.tsx:111`) · forecast point sentence · primary `Refresh NOAA / NWS data` · then panels in this order: data age · alerts · marine zone forecast · tides · currents · forecast grid · stations (picker collapsed until opened).

Alerts move above the forecast text: an active alert is the most time-critical content. Every panel ends with its provenance lines (provider, issue, validity, retrieval; `weather.tsx:18-21`).

## Landscape

Alerts and zone forecast leading; tides, currents and grid trailing.

## States

| Code | This screen |
|---|---|
| S01 | `No cached conditions yet. Connect to the internet and refresh. No forecast or all-clear is implied.` (`weather.tsx:139`) |
| S02 | Chrome only |
| S03 | Nearby stations are measured from the pilot point and say so (`:79`) |
| S04 | Nearby stations use the last fix and name it as the last fix (`:79`); NEW: add its age |
| S05 | `Update failed.` with the cause and `Cached data, if present, remains visible with its age.` (`:62`) |
| S06 | As S03 |
| S07 | Chrome only; forecasts are real provider data and are not relabelled |
| S08 | Chrome only. The planning notice already ends `Weather never controls a route or motor.` |
| S09 | Not applicable: no device link |
| S10 | A variable the provider does not supply: `— (unavailable)`; no current station: `— (none selected)` (`:120`) |
| S11 | Station list unavailable (`:81`); currents for a different station: `Cached currents are for a different station; refresh.` (`:190`) |
| S12 | Button reads `Updating…`; `Waiting for providers.` (`:113-114`) |

## Copy

Existing: `High or low water is not slack current.` (`weather.tsx:184`) · `Expired <time>; the forecast text is withheld. Refresh for the current product.` (`:151`) · `All cached tide predictions are in the past; refresh.` (`:182`) · `Radar and lightning are not enabled. No provider result is treated as a safe departure decision.` (`:202`).

### Motor panel — `app/boat/motor.tsx`

## Layout at 360dp

Back row · title `Motor panel — no control` (`motor.tsx:153`) · the build's motor line (`src/buildmode.ts:22,30,38`) · **state rows**: `PROP STATE` `UNKNOWN`, `Motor authority` `NONE/UNVERIFIED`, `Transport` (`motor.tsx:156-158`) · **capability ledger**: four rows (`src/status/capability.ts:63-69`), each with maturity and link state · **controls not available**: five disabled rows — pair, steer, speed, prop, stop — each with its reason (`src/motor/motorState.ts:84-110`) · the stop note (`motorState.ts:75-76`) · `Link diagnostics` row to screen 28.

After the split, this screen contains nothing that transmits and can truthfully be entered as read-only. The capture tables and the handshake control are on screen 28.

In a build where F-MTR-06 has passed its hardware gate — and in no other — a fixed footer of 72dp controls is added. Its content is specified in `06-FLOWS.md`, flow 4. Until then there is no footer and no control with a live appearance.

## Landscape

State rows and ledger leading; disabled rows trailing. A future fixed footer becomes a fixed trailing column.

## States

| Code | This screen |
|---|---|
| S01 | Identical to every other time: all rows at their unknown values |
| S02 | Chrome only |
| S03 | Chrome only |
| S04 | Chrome only |
| S05 | No effect |
| S06 | Not applicable here: Bluetooth permission is requested on screen 28 |
| S07 | Motor line `SIMULATED — NO MOTOR CONTROL.` and the banner |
| S08 | The screen's resting state: `PROP STATE` `UNKNOWN`, authority `NONE/UNVERIFIED` |
| S09 | Ledger link state `not connected` on every row |
| S10 | iPhone: the inspector panel may report `UNSUPPORTED` for classic serial access (`src/status/capability.ts:75-77`); the panel's closing sentence says the rest of the app works normally (`src/ui/IphoneCapabilityPanel.tsx:27`) |
| S11 | iPhone inspection failure: the check's own outcome and evidence text |
| S12 | iPhone inspection in progress: `Inspecting…` on the button |

## Copy

Existing: every reason sentence in `motorState.ts:88-108`, including `PROP STATE stays UNKNOWN until independently observed in a later work package.` · `Stop control is not implemented in this build. A STOP label would not stop anything, so no stop control is shown.` (`motorState.ts:76`).

Changed, under decision D1: the transport note's clause `it has no byte sender` (`motorState.ts:9`) is false while the handshake control exists anywhere in the build, and is rewritten to say what can be transmitted and where.

### Boat settings — `app/boat/settings.tsx`

## Layout at 360dp

Back row · title · boat name field with `Save boat name` · units: distance, depth, speed as option groups (`settings.tsx:81-101`) · palette Day / Night (`:105-116`) · NEW density: `Large targets during trips` on / off · NEW boat dimensions: hull draft and air draft with unit, each blank meaning unknown (decision D10) · backup and restore panel.

Restore shows both outcomes side by side before anything changes (`settings.tsx:235-244`); `Replace this phone's data` is the last control, in the danger treatment, behind a dialog.

## Landscape

Name, units and palette leading; dimensions and backup trailing.

## States

| Code | This screen |
|---|---|
| S01 | Empty name placeholder, default units `nm · ft · kn` (`src/settings.ts:45`), palette Day, dimensions blank |
| S02 | Chrome only |
| S03 | Chrome only |
| S04 | Chrome only |
| S05 | No effect; the screen says there is no account and no sync (`settings.tsx:53`) |
| S06 | File picker refused: stays put, no error |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Chrome only |
| S10 | Sharing unavailable on the device: the backup is written and its location shown |
| S11 | `Backup not completed: <reason>` (`:174`) · `Backup refused, nothing on this phone was changed: <reason>` (`:188`) · `Restore not applied, nothing on this phone was changed: <reason>` (`:201`) |
| S12 | Export or verification running: buttons disabled (`:212,225`); NEW: the active button reads `Exporting…` or `Checking backup…` |

## Copy

Existing: `It holds exact positions (marks, tracks, photo locations): save it somewhere private.` (`settings.tsx:210`) · `Merge: add what this phone lacks, keep everything here` / `Replace: this phone matches the backup exactly` (`:238`) · `End the active trip before restoring.` (`:229`).

Changed: `Hull draft and air draft remain unknown in this build and are not editable` (`:122`) is removed when decision D10 is taken.

### Garmin — `app/boat/garmin.tsx`

## Layout at 360dp

Back row · title · the plotter model and the statement that PlotDeck has no link to it (`garmin.tsx:43`) · **capability ledger**: seven rows (`src/status/capability.ts:52-60`) with maturity and link state · **direct Wi-Fi discovery**: explanation, `Start discovery` / `Stop discovery`, four tier rows each with maturity, observed yes or unknown, evidence and time (`garmin.tsx:59-66`) · **file exchange**: plotter backup checklist, `Choose an item in Library`, `Import the plotter's re-export (round trip)`.

One filled action: `Start discovery` while the probe is idle; `I have backed up the plotter` once every checklist item is ticked.

## Landscape

Ledger and discovery leading; file exchange trailing.

## States

| Code | This screen |
|---|---|
| S01 | Ledger with its fixed words; every tier `Observed: Unknown`, time `—` (`garmin.tsx:63,65`) |
| S02 | Chrome only |
| S03 | Chrome only |
| S04 | Chrome only |
| S05 | Discovery needs the plotter's own Wi-Fi, not the internet; said in the explanation (`:56`) |
| S06 | Local-network permission refused: the error line under the tiers (`:69`); tiers stay `Unknown` |
| S07 | Chrome only |
| S08 | Chrome only; `GPX transfers do not steer the trolling motor.` (`:108`) |
| S09 | The resting state: link state `not connected` on every ledger row |
| S10 | `Plotter control` `UNSUPPORTED`; tiers 3 and 4 `NOT BUILT` |
| S11 | Discovery failed: the evidence text from the error (`:30`) |
| S12 | Probe running: `Start discovery` disabled, `Stop discovery` enabled (`:57-58`); NEW: a line `Listening for advertised services…` |

## Copy

Existing: `Wi-Fi pairing alone does not establish access to waypoints, instruments or live sonar.` (`garmin.tsx:52`) · `The share sheet creates a file handoff; it cannot confirm import.` (`:97`) · `PlotDeck cannot see the plotter; it records only that you confirmed each step, for this app session.` (`:75`).

### Instrument sources — `app/boat/instruments.tsx`

## Layout at 360dp

Back row · title · the standing statement at `instruments.tsx:18`, kept verbatim: offline parser only, no boat feed, and pasted fixture data is not live telemetry · one ledger row per source with transport, evidence time and evidence (`instruments.tsx:19-24`) · a developer section, collapsed: paste a Signal K delta and `Parse locally`, listing each observation's path, result and time.

No value from the paste area is ever shown outside this screen, and each parsed result carries the word `FIXTURE`.

## Landscape

Sources leading; developer section trailing.

## States

| Code | This screen |
|---|---|
| S01 | Sources with their fixed words; evidence time `—` |
| S02 | Chrome only |
| S03 | Chrome only |
| S04 | Chrome only |
| S05 | No effect |
| S06 | Not applicable: nothing is requested |
| S07 | Chrome only; pasted data is labelled `FIXTURE`, which is a different fact from a simulated build |
| S08 | Chrome only |
| S09 | The resting state: every source `not connected` |
| S10 | A source this boat cannot have without new hardware says so in its evidence line |
| S11 | `Parse failed: <reason>` (`instruments.tsx:35`); an unparseable item shows its own reason (`:34`) |
| S12 | None: parsing is local and immediate |

## Copy

NEW: `FIXTURE · not from the boat` beside every parsed observation.

### Recorded sonar — `app/boat/sonar.tsx`

## Layout at 360dp

Back row · title · the standing statement that this is offline replay of imported data and that no recording from this boat's transducer and no live stream is available (`sonar.tsx:75`) · import: `Pick local bundle file`, with paste as a developer option · bundle list as an option group · for the selected bundle: recording, provenance, source device, time base and origin (`sonar.tsx:86-90`) · channel choice · waterfall, scrolling horizontally, with its four-step intensity legend · recorded positions plot with its latitude and longitude range in words · annotations.

The waterfall legend states that shades are relative intensity buckets and that no depth is read from the picture. Missing samples are outlined, never filled (`sonar.tsx:107,112`).

## Landscape

Waterfall takes the full width; details and annotations below.

## States

| Code | This screen |
|---|---|
| S01 | `No imported bundles.` (`sonar.tsx:82`) and the import control |
| S02 | Chrome only: the positions plot is its own small frame, not the chart |
| S03 | Chrome only: positions are the recording's |
| S04 | Chrome only |
| S05 | No effect |
| S06 | Picker refused: stays put |
| S07 | Chrome only. A synthetic fixture bundle shows its provenance row, which names it synthetic |
| S08 | Chrome only |
| S09 | Stated in the standing sentence: nothing here is live |
| S10 | `Zero channels in this bundle; no sonar view is available.` (`:91`); a unit the bundle does not declare reads `unknown` (`:98-99`) |
| S11 | `Import refused: <reason code>` (`:40`), including the size limit (`:52`) |
| S12 | Reading a file: `Reading bundle…`; controls disabled |

## Copy

Existing: `Partial channel: missing intensity samples are outlined, not filled.` (`sonar.tsx:112`) · `Showing first 80 of <n> columns.` (`:111`) · `Only import data you trust.` (`:75`).

NEW: `RECORDED · not live` as the eyebrow above the waterfall · legend line `Shades are relative intensity. No depth is read from this picture.`

### Live sonar — `app/boat/sonar-live.tsx`

## Layout at 360dp

Back row · title · one ledger row `Live sonar / side-scan` `NOT BUILT` · the reason sentence (`sonar-live.tsx:21`) · one paragraph naming what would have to be discovered and measured first.

The three panels of idle figures — `0 (idle)`, `0 (no stream)`, `idle` (`sonar-live.tsx:31,38,40`) — are removed. A zero beside a label reads as a measurement, and there is no stream to measure. This screen is a fold candidate (decision D5): its one row and reason fit the Garmin ledger.

## Landscape

Same, single column.

## States

| Code | This screen |
|---|---|
| S01 | Identical at every visit |
| S02 | Chrome only |
| S03 | Chrome only |
| S04 | Chrome only |
| S05 | No effect |
| S06 | Not applicable |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Link state `not connected` |
| S10 | The screen's resting state: maturity `NOT BUILT` |
| S11 | None possible: the screen reads constants |
| S12 | None |

## Copy

Existing and kept: `Live sonar is disabled: no real stream endpoint or decoded channel has been established and measured.` (`src/sonar/live.ts:3`, rendered at `sonar-live.tsx:21`).

### Chart packs — `app/chart/packs.tsx`

## Layout at 360dp

Back row · title · one paragraph (`packs.tsx:165-167`) · the active pack panel: pack, coverage, editions, datum, size, installed, activated, installed from, built (`packs.tsx:175-183`), with `Roll back to <version>` when a previous pack exists · `Install .plotpack file` and `Install from folder` · after picking: a preview panel with `Copy and verify` · every installed pack as a panel with its state word, progress in files, `Pause`, `Resume` or `Activate`.

A pack's state words are the installer's. A pack that is copying, verifying or paused never shows a word that could be read as usable; only a verified pack offers `Activate`.

## Landscape

Active pack leading; install and pack list trailing.

## States

| Code | This screen |
|---|---|
| S01 | `No chart pack is active. The chart shows a blank background until a verified pack is activated.` (`packs.tsx:171`) and `No chart packs installed.` (`:211`) |
| S02 | The same as S01: this screen is where that state is resolved |
| S03 | Chrome only |
| S04 | Chrome only |
| S05 | No effect: packs arrive as files |
| S06 | Picker refused: `No file read: <reason>` or `No folder read: <reason>` (`:66,80`) |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Not applicable |
| S10 | Wrong file type: `Not installed: <name> is not a .plotpack archive.` (`:54`). Datum unusable: `Clearance and corridor checks are off for this pack: <reason>` (`:184`) |
| S11 | `Pack rejected (<failure>): <error>. The pack in use (if any) is unchanged.` (`:97`) · `Cannot roll back: the files of <version> are missing.` (`:128`) |
| S12 | Row `Copied <n> / <m> files` or `Verified <n> / <m> files` (`:220`) with `Pause` |

## Copy

Existing: `Packs are planning packs — not for navigation.` (`packs.tsx:167`) · `Pack verified. Activate it to use it on the chart.` (`:98`) · dialog `Switch chart pack during a trip?` / `Keep current pack` / `Switch pack` (`:146-148`) · `<name> <version> is now the active chart pack.` (`:153`).

### Chart search — `app/chart/search.tsx`

## Layout at 360dp

Back row · title · one field labelled `Name, class (e.g. WRECKS, LIGHTS) or attribute value` (`search.tsx:26`) · result count · results as list rows, each to Chart object.

## Landscape

Field fixed at the top; list scrolls beneath.

## States

| Code | This screen |
|---|---|
| S01 | As S02 on a fresh install |
| S02 | `No chart pack is active. Install one from Chart packs.` (`search.tsx:22`) with NEW a button to Chart packs; no field is shown |
| S03 | Chrome only |
| S04 | Chrome only |
| S05 | No effect: the index is local |
| S06 | Not applicable |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Not applicable |
| S10 | Depth units the pack does not declare read `unknown units` (`:15`) |
| S11 | Pack failed to load: the problem text (`:22`) |
| S12 | None at present result sizes; if a query takes longer than the press token, the count line reads `Searching…` |

## Copy

Existing: `No matches in the chart pack.` (`search.tsx:34`) · `<n>+ matches` when the cap of 50 is reached (`:34`).

### Route clearance — `app/chart/clearance.tsx`

## Layout at 360dp

Back row · title `Route corridor screening (advisory)` (`clearance.tsx:41`) · the standing caveat notice · route choice if none was passed · route name and point count · row `Depths compared against` with datum and unit, or `unknown — legs unchecked` (`:61`) · clearance field in metres · `Screen route` · one panel per leg with its result words and reasons, each crossed feature a row to Chart object.

The clearance field is prefilled from the boat's hull draft when one has been entered (decision D10) and says where the number came from.

## Landscape

Inputs leading; leg results trailing.

## States

| Code | This screen |
|---|---|
| S01 | No routes: `Choose a saved or drafted route.` with an empty list; NEW: `No routes yet. Build one from the Library.` |
| S02 | `No chart pack is active: every leg is reported unchecked. Install one from Chart packs.` (`clearance.tsx:43`) |
| S03 | Chrome only: screening uses the route, not the boat's position |
| S04 | Chrome only |
| S05 | No effect |
| S06 | Not applicable |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Not applicable |
| S10 | `Depth comparison is off for this chart pack, so every leg is reported unchecked: <reason>` (`:44`) |
| S11 | The screening error text (`:69`) |
| S12 | For a long route: `Screening leg <n> of <m>…` |

## Copy

Existing, fixed result words: `no charted shallow area crossed` · `crosses charted shallow water or land` · `unchecked — no verified chart basis` (`clearance.tsx:10`) · `A route needs at least two points to check.` (`:66`).

The word safe never appears on this screen.

### Chart object — `app/chart/feature/[fid].tsx`

## Layout at 360dp

Back row · title, the object's name or class · pack label · facts panel: class, geometry, position, depth, sounding datum here, horizontal datum, vertical datum, scale band, compilation scale, survey quality (`[fid].tsx:35-48`) · attributes panel from the source record · provenance panel: source cell, edition and update, issue date, update applied, record identifiers (`:59-65`) · `Show on chart`.

Every depth is shown with unit and datum on the same screen. A depth the object does not carry reads `— (not recorded on this object)` (`:38`).

## Landscape

Facts leading; attributes and provenance trailing.

## States

| Code | This screen |
|---|---|
| S01 | Not reachable without a pack |
| S02 | `No chart pack is active.` (`[fid].tsx:21`) |
| S03 | Chrome only |
| S04 | Chrome only |
| S05 | No effect |
| S06 | Not applicable |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Not applicable |
| S10 | Datum unknown here: `unknown — outside this cell’s coverage` (`:41`); quality: `unknown — no M_QUAL area here` (`:48`) |
| S11 | `This object is not in the active chart pack.` (`:21`), for example after a pack switch |
| S12 | None: one local lookup |

## Copy

Existing: all row labels at `[fid].tsx:35-65`; `No attributes on this record.` (`:52`).

### Route editor — `app/route/[id].tsx`

## Layout at 360dp

Back row · eyebrow giving the state: `NEW ROUTE · DRAFT`, `ROUTE · REVISION <n>`, or `ROUTE · REVISION <n> + DRAFT` (`[id].tsx:148`) · route name as the title · name, folder, tags fields · summary panel: planned distance at display size, waypoints `<n> / 100`, and `Advisory route only · no motor control` (`:164-167`) · edit tools: undo, redo, reverse · primary `Add points on chart` · add by coordinates or own-ship · numbered waypoint list, each with name, coordinates, leg distance and bearing, and move up, move down, insert, remove · problems · secondary actions: export, advisory guidance, corridor screening, duplicate, discard draft, delete · fixed footer: a state line and `Save revision`.

Two filled actions exist today, `Add points on chart` and `Save revision` (`[id].tsx:182,325`). `Save revision` in the footer is the single primary when the draft has unsaved changes; `Add points on chart` is filled only when the route has fewer than two points.

Each leg row is where a leg mode would be shown (F-RTE-07). Until that feature exists every leg reads `advisory` and has no selector.

## Landscape

Summary, tools and add controls leading; waypoint list trailing; footer spans both.

## States

| Code | This screen |
|---|---|
| S01 | New route: `NEW ROUTE · DRAFT`, `No points yet.` (`[id].tsx:228`), primary `Add points on chart` |
| S02 | Chrome only; the corridor action still opens and reports unchecked legs |
| S03 | `Add own-ship position` disabled with `Own-ship position is unavailable: position is off or has no fix.` (`:223`) |
| S04 | `Add own-ship position` disabled: `The last fix is STALE <age>. A route point needs a current fix.` |
| S05 | No effect |
| S06 | As S03 |
| S07 | Chrome only |
| S08 | Footer line `Draft saved locally · not sent to the motor` (`:324`) |
| S09 | Chrome only |
| S10 | Sharing unavailable: the export message says where the file was written |
| S11 | `Not saved — still a draft` (`:106`) · `Point not inserted` (`:90`) · `Route not found` (`:65`) · validation notices above the footer (`:270-272`) |
| S12 | None |

## Copy

Existing: `Saved revision <n>. Earlier revisions are kept unchanged.` (`[id].tsx:104`) · `Export uses revision <n>; your unsaved draft is excluded.` (`:291`) · dialog `Discard draft changes?` / `Keep editing` / `Discard` (`:111-114`) · dialog `Delete this route?` / `It moves to Library › Deleted and can be restored.` (`:128`).

### Route advice — `app/route/guidance/[id].tsx`

## Layout at 360dp

Back row · title · the advisory notice (`[id].tsx:89`) · **before starting**, the review: route name, saved revision, waypoint count, the joining leg from own-ship to the first target with its distance and bearing, the fix's age and accuracy, and the sentence that starting locks this revision (`:95`) · primary `Start advisory route` · **while running**: a map strip of 200dp showing own-ship, the active leg and the next point · target `<n>/<m> · <name>` · distance to target at display size · bearing · cross-track with `OFF TRACK` when it applies (`:108-111`) · `Pause advice`; when paused `Resume advice with current fix` and `Skip current waypoint` · `End advisory session` · the last six session events.

The map strip closes gap G16's second half. Its first half — the session ending when the user leaves the screen (`[id].tsx:21`) — is kept as the conservative behaviour, and the screen says so before the user leaves: back while running asks `End advisory session?`.

## Landscape

Map strip leading at full height; figures and controls trailing.

## States

| Code | This screen |
|---|---|
| S01 | Not reachable without a saved route |
| S02 | Map strip is the plotting sheet; the notice adds `No chart pack: the advice uses positions only.` |
| S03 | `Turn on position` shown; `Start advisory route` disabled; `A fresh, accurate position fix is required.` (`[id].tsx:100-102`) |
| S04 | Running session pauses with `Position unavailable or stale` (`:40`); figures keep their last values labelled `STALE <age>`; it never resumes by itself |
| S05 | No effect |
| S06 | As S03 with the denied wording |
| S07 | Chrome only |
| S08 | The notice: this screen does not steer, start, stop or monitor the motor (`:89`) |
| S09 | Chrome only |
| S10 | A fix with no reported accuracy cannot be used (`:33-35`): `This fix reports no accuracy; advice needs one.` |
| S11 | `No saved route revision is available.` (`:90`); planner errors in a notice (`:126`) |
| S12 | `Distance: waiting for next fix` (`:109`) |

## Copy

Existing: `Arrival requires two distinct, fresh fixes inside 35 m. No automatic motor action occurs.` (`[id].tsx:112`, radius from `src/routeGuidance.ts:20`) · dialog `Skip this waypoint?` / `This changes only the advisory target. It sends nothing to the motor.` (`:73`).

NEW: `ADVISORY ONLY` as the eyebrow above the distance in every density mode.

### Trip — `app/trip/[id].tsx`

## Layout at 360dp

Back row · title · facts panel: started, ended or `in progress`, effort, caught, catch per hour, track as `<n> fixes · <distance>` or `none recorded` (`[id].tsx:48-53`) with the sentence that the rate covers this trip only, zero-catch time included (`:54`) · name, target species, method, notes · `Save trip` · `Replay trip` · `Export saved track GPX for Garmin` · catches list · `Delete trip` last, for a finished trip only.

Primary: `Save trip` when a field has changed; otherwise `Replay trip` when a track exists.

## Landscape

Facts and fields leading; actions and catches trailing.

## States

| Code | This screen |
|---|---|
| S01 | Not reachable before a trip exists |
| S02 | Chrome only |
| S03 | Track row `none recorded`; `Replay trip` and export disabled with `No recorded track to export.` (`[id].tsx:92`) |
| S04 | Chrome only: stored fixes are shown as recorded |
| S05 | No effect |
| S06 | As S03 |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Chrome only |
| S10 | Sharing unavailable: the export message says where the file was written |
| S11 | `Trip not found` / `It may have been deleted; see Library › Deleted.` (`:20-21`) · `Export failed` (`:88`) |
| S12 | None |

## Copy

Existing: `Only track points are included. Catches, trip notes and unsaved edits are not in GPX.` (`[id].tsx:92`) · `An active trip cannot be deleted; end it on the Trips tab first.` (`:132`) · delete dialog ending `Its catches stay in the library.` (`:116`).

### Catch — `app/catch/[id].tsx`

## Layout at 360dp

Back row · title · **recorded at the tap** panel, headed `Recorded at the tap (cannot be edited)`: time, position or `none — no fix at capture`, accuracy, fix age at capture, trip (`[id].tsx:87-96`) · photos: thumbnails, `Take photo`, `Choose photo` · details: species, count, length with unit, kept / released / unknown, bait, technique, notes, tags · `Save details` · NEW `Share…`, opening the share preview (decision D18: `test/media.test.ts:149-152` forbids sharing code in this file today) · the legal-to-keep disclaimer (`:178`) · `Delete catch` last.

The capture panel comes first and is visually distinct from the editable fields: what was measured at the moment and what the user typed later are different kinds of fact.

## Landscape

Capture panel and photos leading; details trailing.

## States

| Code | This screen |
|---|---|
| S01 | Not reachable before a catch exists |
| S02 | Chrome only |
| S03 | `Position: none — no fix at capture` (`[id].tsx:89`). A positionless catch is complete and valid |
| S04 | `Fix age at capture` shows the real age (`:93`); NEW: over 30 s it carries the word `STALE` |
| S05 | No effect |
| S06 | `Camera permission was not granted, so no photo was taken.` (`:58`) |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Chrome only |
| S10 | A photo with no embedded preview: `No preview in this photo` (`:112`) |
| S11 | `Photo not attached: <reason>` (`:125`) · field problems as notices (`:76-77`) · `Catch not found` (`:23`) |
| S12 | Attaching a photo: `Adding photo…` on the pressed button |

## Copy

Existing: `Photo kept on this phone only. Its original is never shared.` (`[id].tsx:69`) · `Saved on this phone. Time and position are unchanged.` (`:174`) · the delete dialog's photo warning (`:186`).

NEW, in the share preview: `Shared copy: location data removed from the photo.` · `Position: included / approximate / withheld` — the user chooses before sharing.

### Mark — `app/mark/[id].tsx`

## Layout at 360dp

Back row · title · facts panel: position, accuracy, source, the source sentence with fix time, and `From own ship` as distance and bearing (`[id].tsx:54-62`) · name · kind as four options: Spot, Structure, Bait, No-go (`:12`) · tags · notes · `Save mark` · NEW `Show on chart` · NEW `Advice to this mark`, opening Route advice with own-ship and this mark as a two-point session (F-FSH-07) · `Export saved waypoint GPX for Garmin` · `Delete mark` last.

## Landscape

Facts leading; fields and actions trailing.

## States

| Code | This screen |
|---|---|
| S01 | Not reachable before a mark exists |
| S02 | Chrome only |
| S03 | `From own ship: no position fix` (`[id].tsx:60`); `Advice to this mark` disabled with the reason |
| S04 | `From own ship` shows the figures followed by `· fix STALE <age>`; `Advice to this mark` disabled |
| S05 | No effect |
| S06 | As S03 |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Chrome only |
| S10 | A hand-placed or typed mark has no measured accuracy: `Accuracy: unknown` (`:55`) and the source sentence says how it was placed (`:13-18`) |
| S11 | `Mark not found` (`:28`) · `Export failed` (`:95`) |
| S12 | None |

## Copy

Existing: source phrases `phone GPS fix`, `placed by hand on the sheet (no measured accuracy)`, `typed coordinates`, `imported from GPX` (`[id].tsx:14-17`) · `Export uses the last saved name, position and notes. Save any edits above first.` (`:99`).

### New mark — `app/mark/new.tsx`

## Layout at 360dp

Back row · title `New mark by coordinates` (`new.tsx:20`) · name · position field · a live preview line showing the parsed position in the app's format, or the accepted formats, or the parse error (`new.tsx:23-25`) · primary `Save mark`.

## Landscape

Same, single column, with the preview beside the field.

## States

| Code | This screen |
|---|---|
| S01 | Empty fields and the format hint `Degrees + decimal minutes, DMS or decimal degrees.` (`new.tsx:24`) |
| S02 | Chrome only; NEW: the preview adds `No chart pack — plotting sheet only.` as Chart's own entry tool does (`app/(tabs)/chart.tsx:790`) |
| S03 | Chrome only: the position is typed |
| S04 | Chrome only |
| S05 | No effect |
| S06 | Not applicable |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Chrome only |
| S10 | Not applicable |
| S11 | The parse error in place of the preview; `Save mark` disabled with `Needs a name and a valid position.` (`new.tsx:38`) |
| S12 | None |

## Copy

Existing as cited. The placeholder shows a position off Massachusetts (`new.tsx:22`) while the pilot region is North Carolina; Chart's entry tool uses an Oregon Inlet example (`chart.tsx:781`). One example, the Chart one, is used in both.

### Trip replay — `app/replay/[id].tsx`

## Layout at 360dp

Back row · title `Replay: <trip>` · a 320dp map (`[id].tsx:164`) with the track, the catches up to the replay clock, and the marker on the latest stored fix · panel: replay clock, stored fix, fix age at clock, fix `<n> of <m>` (`:118-121`) · a gap notice when the clock is inside a recording gap · speed options 10×, 60×, 300× (`:16`) · primary `Play` / `Pause` / `Replay from start` · `Previous fix` and `Next fix`.

The marker uses the recorded-track colour family, not the own-ship ring: a replayed position must never look like the present one. An eyebrow `REPLAY · recorded <date>` sits above the map.

## Landscape

Map leading at full height; clock panel and transport controls trailing.

## States

| Code | This screen |
|---|---|
| S01 | Not reachable before a trip with a track exists |
| S02 | Map is the plotting sheet (`[id].tsx:96`); eyebrow adds `no chart pack` |
| S03 | Chrome only: replay does not use the live position |
| S04 | Chrome only |
| S05 | No effect: `no network is used` (`:155`) |
| S06 | Chrome only |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | Chrome only |
| S10 | Not applicable |
| S11 | `Trip not found` or `No recorded track` with `Replay needs stored track fixes; this trip has none.` (`:76-77`) |
| S12 | For a long track: `Loading track…` in the map frame until the lines are drawn |

## Copy

Existing: the gap sentence ending `The marker stays on the last stored fix; nothing is drawn across the gap.` (`[id].tsx:125`) · `The marker jumps between recorded fixes and is never placed between them.` (`:155-156`).

### Motor link diagnostics — `app/boat/motor-diagnostics.tsx`

## Layout at 360dp

NEW route; content moved from the Motor panel (`app/boat/motor.tsx:173-298`).

Back row · title `Motor link diagnostics` · a standing notice, the first thing on the screen: `Developer tool. This screen can transmit the session handshake to the motor. It cannot steer, change speed, or stop. Keep the physical remote within reach.` · **inspect**: `Inspect bonded devices`, then each device with its read-only link button (`motor.tsx:176-200`) · **session**: phase, bytes received, last teardown, prop row (`:207-210`), frames decoded by type, dropped counts (`:225-238`) · **handshake probe** (Android, only while a session is open): what will be sent, the counters, and `Send session handshake…` (`:246-274`) · **capture replay**: the eight identities and the two recorded runs (`:279-297`), headed `CAPTURE REPLAY — not live bytes`.

No filled action on this screen. `Send session handshake…` is outlined and sits behind its existing confirmation, which names the bytes and states that there is still no stop control (`motor.tsx:99-106`).

Whether this screen ships in preview builds at all is decision D1.

## Landscape

Inspect and session leading; handshake and capture replay trailing.

## States

| Code | This screen |
|---|---|
| S01 | Notice and `Inspect bonded devices` only |
| S02 | Chrome only |
| S03 | Chrome only |
| S04 | Chrome only |
| S05 | No effect |
| S06 | Bluetooth permission refused: `Bluetooth inspection failed` and the reason (`motor.tsx:76`); nothing else changes |
| S07 | Banner present. The standing notice is why the banner's words need decision D1: a simulated build that can transmit a handshake |
| S08 | Prop row shows the diagnostic's own value, which is unknown; under it: `Receiving bytes does not establish motor state, acknowledgement or control.` (`:211`) |
| S09 | No session: session rows absent; devices list the last inspection |
| S10 | iPhone: the handshake probe is absent (`:244`); the inspector lives on the Motor panel |
| S11 | `Diagnostic connection failed` (`:89`) · `Handshake send refused` (`:115`) · `Computed response send refused` (`:137`) · a decode stop: `Stream stopped <code>: <message>` (`:233`) |
| S12 | Inspecting or opening a link: buttons disabled (`:176,197`); NEW: the pressed button reads `Inspecting…` or `Opening link…` |

## Copy

Existing: `Frame bodies are not interpreted: no field in a received frame has verified meaning.` (`motor.tsx:240`) · the confirmation text beginning `This transmits bytes to the motor.` (`:101`) · `First non-read-only action in this build.` (`:274`).

NEW: the standing notice above.

### Crew connection — `app/crew/connection.tsx`

## Layout at 360dp

NEW route; content moved from the top of the Crew tab (`app/(tabs)/crew.tsx:105-119`).

Back row · title `Crew connection` · a standing notice `Development identity fixture only. Not a production security pass.` · fields: server address, development token (masked), crew owner ID · `Load my crew consent and inbox` · invitation: invitation ID and `Join invitation`; person ID and `Create one-hour invitation`.

Only an HTTPS address or the loopback address is accepted (`crew.tsx:15-18`); the field says so before the user types. When a production identity exists (decision D12) the raw identifiers leave this screen. Identity stays optional and is asked for only here, never before the chart.

## Landscape

Fields leading; invitation actions trailing.

## States

| Code | This screen |
|---|---|
| S01 | Empty fields; every action disabled with `Enter an HTTPS or loopback server and dev token.` (`crew.tsx:43`) |
| S02 | Chrome only |
| S03 | Chrome only: joining needs no position |
| S04 | Chrome only |
| S05 | Request fails: the failure text; fields keep their contents |
| S06 | Not applicable: nothing is requested here |
| S07 | Chrome only |
| S08 | Chrome only |
| S09 | The resting state before `Load`: `not connected` |
| S10 | An address that is neither HTTPS nor loopback: the field's validation line; actions stay disabled |
| S11 | `<status>: request refused or access ended` (`crew.tsx:45`) |
| S12 | `Loading…` on the pressed button; other actions disabled |

## Copy

Existing: `Saved on the dev server.` (`crew.tsx:50`).

NEW: the standing notice · `Accepted: an https address, or http on 127.0.0.1.`

## Screen count reconciliation

| Count | Value | How to check |
|---|---|---|
| `###` screen sections in this file | 29 | `grep -c '^### ' docs/ux/05-SCREEN-SPECS.md` |
| Screen rows in `01-SCREEN-INVENTORY.md` §2 | 29 | `grep -c -E '^\| [0-9]+ \| .* \| (EXISTS\|NEW) \|' docs/ux/01-SCREEN-INVENTORY.md` |
| Rows marked `EXISTS` | 27 | same pattern with `EXISTS` only |
| Route files in the app | 27 | `find apps/mobile/app -name '*.tsx' ! -name '_layout.tsx' \| wc -l` |
| Rows marked `NEW` | 2 | screens 28 and 29 |

29 = 27 existing route files + 2 NEW stack routes. Every existing route file has exactly one section here, and both NEW routes have one. If decisions D3 and D4 are declined, sections 28 and 29 are withdrawn and their content returns to the Motor panel and Crew sections.

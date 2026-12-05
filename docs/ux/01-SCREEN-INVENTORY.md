# 01 — Screen inventory

Answers hard question **A**. Vocabulary, state codes and feature IDs are from `00-CANON.md`.
Paths starting `app/`, `src/`, `test/` are relative to `apps/mobile/`.

## 1. Measured current state

All commands were run in this worktree at `aabbe4b`.

| Fact | Value | Command |
|---|---|---|
| `.tsx` files under `apps/mobile/app` | 29 | `find apps/mobile/app -name '*.tsx' \| wc -l` |
| Layout files | 2 (`app/_layout.tsx`, `app/(tabs)/_layout.tsx`) | same listing |
| Screen route files | **27** | 29 − 2 |
| Tab screens | 5 | `ls 'apps/mobile/app/(tabs)'` |
| Files below the top level of `app/` | 23 | `find apps/mobile/app -mindepth 2 -name '*.tsx' \| wc -l` |
| Stack routes in sub-directories | **17** | 23 − 5 tabs − 1 tab layout |
| Stack routes at the top level of `app/` | 5 (`index`, `review`, `command`, `import`, `weather`) | `ls apps/mobile/app/*.tsx` minus `_layout.tsx` |
| Stack routes in total | **22** | 17 + 5 |
| Lines in `app/` | 4,980 | `find apps/mobile/app -name '*.tsx' \| xargs wc -l` |
| Largest screen | `app/(tabs)/chart.tsx`, 891 lines | same |
| TS/TSX files under `src/` | 73 | `find apps/mobile/src -name '*.ts*' \| wc -l` |
| Lines in `app/` + `src/` | 13,854 | `find apps/mobile/app apps/mobile/src -name '*.ts*' -exec cat {} + \| wc -l` |
| Test files | 47 | `find apps/mobile/test -name '*.test.ts*' \| wc -l` |
| Shared UI files | 5 | `ls apps/mobile/src/ui` |

**Discrepancy with the brief's baseline.** `01-APP-STATE.md` §2 reports "nested stack screens: 18", computed as 23 minus 5. The 23 includes `app/(tabs)/_layout.tsx`, which is a layout. The command gives 17 stack routes in sub-directories, plus 5 at the top level, 22 in all. 5 tabs + 22 stack routes = 27, which agrees with the brief's total. The command wins; recorded again in `09-GATE.md`.

Structural facts that shape every screen:

- The root layout draws the banner (simulated builds only) and the status rail above the navigator for every route (`app/_layout.tsx:46-58`).
- Both navigators hide their headers (`app/_layout.tsx:88`, `app/(tabs)/_layout.tsx:27`). Stack screens therefore have no header and **no visible back control** unless the screen draws one. Each screen still sets a title (for example `app/boat/motor.tsx:151`), which is never displayed.
- Six stack routes are not declared in the root Stack and rely on file-based registration: `weather`, `chart/packs`, `chart/search`, `chart/clearance`, `chart/feature/[fid]`, `route/guidance/[id]` (compare `app/_layout.tsx:92-108` with the file list).
- Cold start resolves `/` through `app/index.tsx:13`; the first launch goes to Chart and every later launch goes to the review screen (`src/bootflow.ts:8-20`).

## 2. Screen table

Screen count: **29**. `EXISTS` rows are the 27 route files; `NEW` rows are the 2 stack routes this set adds.

| # | Screen | Route file | Kind | Status | Lines | Main features |
|---|---|---|---|---|---|---|
| 1 | Chart | `app/(tabs)/chart.tsx` | tab | EXISTS | 891 | F-MAP-01,03,04,06,07 · F-RTE-01 · F-FSH-04 |
| 2 | Trips | `app/(tabs)/trips.tsx` | tab | EXISTS | 187 | F-FSH-01,02 |
| 3 | Library | `app/(tabs)/library.tsx` | tab | EXISTS | 221 | F-FSH-05 · F-RTE-06 |
| 4 | Crew | `app/(tabs)/crew.tsx` | tab | EXISTS | 175 | F-CRE-01,02,03,04 |
| 5 | Boat | `app/(tabs)/boat.tsx` | tab | EXISTS | 102 | F-FND-07 · F-PWR-01,03 |
| 6 | Root redirect | `app/index.tsx` | stack | EXISTS | 14 | F-FND-01 |
| 7 | Restart review | `app/review.tsx` | stack | EXISTS | 55 | F-FND-02 |
| 8 | Local commands | `app/command.tsx` | stack | EXISTS | 232 | F-VOC-01,02,03 |
| 9 | Import GPX | `app/import.tsx` | stack | EXISTS | 145 | F-RTE-05 · F-DEV-03 |
| 10 | Coastal conditions | `app/weather.tsx` | stack | EXISTS | 208 | F-WEA-01,02,03 |
| 11 | Motor panel | `app/boat/motor.tsx` | stack | EXISTS | 313 | F-MTR-01,02,03,04,05 |
| 12 | Boat settings | `app/boat/settings.tsx` | stack | EXISTS | 311 | F-FND-05,07 · F-OPS-01 |
| 13 | Garmin | `app/boat/garmin.tsx` | stack | EXISTS | 117 | F-DEV-01,02,03 |
| 14 | Instrument sources | `app/boat/instruments.tsx` | stack | EXISTS | 39 | F-DEV-04 |
| 15 | Recorded sonar | `app/boat/sonar.tsx` | stack | EXISTS | 136 | F-DEV-05 |
| 16 | Live sonar | `app/boat/sonar-live.tsx` | stack | EXISTS | 45 | F-DEV-06 |
| 17 | Chart packs | `app/chart/packs.tsx` | stack | EXISTS | 234 | F-MAP-02 |
| 18 | Chart search | `app/chart/search.tsx` | stack | EXISTS | 51 | F-MAP-05 |
| 19 | Route clearance | `app/chart/clearance.tsx` | stack | EXISTS | 94 | F-MAP-08 |
| 20 | Chart object | `app/chart/feature/[fid].tsx` | stack | EXISTS | 76 | F-MAP-04 |
| 21 | Route editor | `app/route/[id].tsx` | stack | EXISTS | 357 | F-RTE-01,02,06 |
| 22 | Route advice | `app/route/guidance/[id].tsx` | stack | EXISTS | 131 | F-RTE-03 |
| 23 | Trip | `app/trip/[id].tsx` | stack | EXISTS | 137 | F-FSH-01 · F-RTE-06 |
| 24 | Catch | `app/catch/[id].tsx` | stack | EXISTS | 211 | F-FSH-03 |
| 25 | Mark | `app/mark/[id].tsx` | stack | EXISTS | 128 | F-FSH-04 · F-RTE-06 |
| 26 | New mark | `app/mark/new.tsx` | stack | EXISTS | 44 | F-FSH-04 |
| 27 | Trip replay | `app/replay/[id].tsx` | stack | EXISTS | 167 | F-FSH-06 |
| 28 | Motor link diagnostics | `app/boat/motor-diagnostics.tsx` | stack | NEW | — | F-MTR-02,03,05 |
| 29 | Crew connection | `app/crew/connection.tsx` | stack | NEW | — | F-CRE-01 |

**Delta, as a number: +2.** Today 27 screen routes (5 tabs + 22 stack). The feature set requires 29 (5 tabs + 24 stack). No tab is added, removed, renamed or reordered. Both additions are splits of an existing screen and are owner decisions D3 and D4 in `08-DECISIONS.md`; if both are declined the count stays 27 and the content remains on screens 11 and 4.

Why each split is needed:

- **28, Motor link diagnostics.** Screen 11 today holds, in one scroll, the state rows, the ledger, the Bluetooth inspection, a handshake control that transmits (`app/boat/motor.tsx:268-273`), two capture tables and the disabled controls. 07 §5 requires that a qualified stop or takeover control "stays reachable without scrolling", and rule R11 requires a screen's label to match what it can do. Moving link inspection, the handshake probe and capture replay to their own route lets the Motor panel be truthfully read-only today and short enough to carry fixed controls later.
- **29, Crew connection.** Screen 4 today opens with three developer fields: server URL, development token and crew owner ID (`app/(tabs)/crew.tsx:107-109`). 07 §5 requires the Crew default view to state receive-only status and who sees what. The developer fields move one tap down so the tab can lead with the session.

Surfaces that are not routes and are not counted: status sheet, pack strip, tool column, context bar, motor dock, share preview (all defined in `00-CANON.md` §2), plus the four chart tool panels that exist today inside the Chart tab (layers, measure, range rings, enter a position; `app/(tabs)/chart.tsx:457-497`).

## 3. Reachability

Taps are counted from the moment the named tab is showing. "Today" cites the control that performs the tap.

| # | Screen | From tab | Taps | Path today | Path in this spec |
|---|---|---|---|---|---|
| 1–5 | the five tabs | — | 0 | tab bar | unchanged |
| 6 | Root redirect | — | — | cold start only (`app/index.tsx:13`) | unchanged; never user-navigable |
| 7 | Restart review | — | — | cold start after the first (`src/bootflow.ts:18-20`) | unchanged entry; also from the status sheet, 2 taps (rail, then `Review last session`) |
| 8 | Local commands | Trips | 1 | `Local commands` (`app/(tabs)/trips.tsx:21`) | also Chart context bar microphone, 1 tap |
| 9 | Import GPX | Library | 1 | `Import GPX` (`app/(tabs)/library.tsx:203`) | unchanged |
| 10 | Coastal conditions | Boat | 1 | `Coastal weather and tides` (`app/(tabs)/boat.tsx:73`) | also Chart tool column → weather sheet → `Open conditions`, 2 taps |
| 11 | Motor panel | Boat | 1 | `Motor panel (read-only)` (`app/(tabs)/boat.tsx:54`) | also status sheet motor row, 2 taps from any tab |
| 12 | Boat settings | Boat | 1 | `app/(tabs)/boat.tsx:45` | unchanged |
| 13 | Garmin | Boat | 1 | `app/(tabs)/boat.tsx:62` | unchanged |
| 14 | Instrument sources | Boat | 1 | `app/(tabs)/boat.tsx:66` | unchanged |
| 15 | Recorded sonar | Boat | 1 | `app/(tabs)/boat.tsx:67` | unchanged |
| 16 | Live sonar | Boat | 1 | `app/(tabs)/boat.tsx:68` | unchanged |
| 17 | Chart packs | Chart | 1 | `Chart packs` tool (`app/(tabs)/chart.tsx:401`) | pack strip, 1 tap |
| 18 | Chart search | Chart | 1 | `app/(tabs)/chart.tsx:404`, only with a pack | tool column, 1 tap; without a pack the control is shown disabled with its reason |
| 19 | Route clearance | Chart | 1 | `app/(tabs)/chart.tsx:405`, only with a pack | Route editor action, 2 taps from Library |
| 20 | Chart object | Chart | 2 | tap the map, then `Inspect` (`app/(tabs)/chart.tsx:603`) | unchanged |
| 21 | Route editor | Library | 1 | route row or `New route` (`app/(tabs)/library.tsx:42,198`) | unchanged |
| 22 | Route advice | Library | 2 | route row, then `Open advisory multi-waypoint guidance` (`app/route/[id].tsx:296`) | unchanged |
| 23 | Trip | Trips | 1 | past-trip row or `Trip details` (`app/(tabs)/trips.tsx:35,143`) | unchanged |
| 24 | Catch | Trips | 2 | `Mark catch`, then `Add catch details` (`app/(tabs)/trips.tsx:134,138`) | also Chart context bar during a trip, 2 taps |
| 25 | Mark | Chart | 2 | tap a mark, then `Open` (`app/(tabs)/chart.tsx:249`) | unchanged |
| 26 | New mark | Library | 1 | `New mark by coordinates` (`app/(tabs)/library.tsx:202`) | unchanged |
| 27 | Trip replay | Trips | 2 | past-trip row, then `Replay trip` (`app/trip/[id].tsx:76`) | unchanged |
| 28 | Motor link diagnostics | Boat | 2 | — | Motor panel, then `Link diagnostics` |
| 29 | Crew connection | Crew | 1 | — | `Connection` row on the Crew tab |

Every user-navigable screen is within two taps of a tab. Screens 6 and 7 are boot routes by design.

## 4. Gap analysis

Each gap is the difference between a requirement and the code at `aabbe4b`.

| Gap | Requirement | What the code does | Evidence |
|---|---|---|---|
| G1 | Map at least half the portrait height (07 §3) | A notice with up to three text lines and two rows of tools is stacked above the map, and a panel below it may take 45% of the height. Rendered share: `UNKNOWN` — resolve by measuring on a 360×780dp render | `app/(tabs)/chart.tsx:383-454,568-576` |
| G2 | Stale position is obvious (MAP-05, R5) | The own-ship ring is drawn from the latest fix whatever its age; the same symbol at 2 s and at 9 min. `Mark spot` saves that fix with no age check | `src/state/Position.tsx:93`; `app/(tabs)/chart.tsx:137-146,233-245,372-379` |
| G3 | Overzoom is disclosed (MAP-03) | No code path mentions it | `grep -rn -i overzoom apps/mobile/app apps/mobile/src` returns nothing |
| G4 | A small legend (07 §4) | None; one code comment only | `grep -rn -i legend apps/mobile/app apps/mobile/src` → `chart.tsx:321` |
| G5 | Weather is a chart sheet plus a detail screen (01 §2) | Reachable only from Boat | `app/(tabs)/boat.tsx:73` is the only push to `/weather` |
| G6 | One-action catch capture leads during a trip (07 §5) | It exists only on the Trips tab; Chart's primary action stays `Mark spot` | `app/(tabs)/trips.tsx:134`; `app/(tabs)/chart.tsx:543` |
| G7 | Obvious dismissal path (07 §3) | Headers are hidden; 2 of 22 stack screens draw a back button in their normal state | `app/_layout.tsx:88`; `app/boat/settings.tsx:128`; `app/import.tsx:141` |
| G8 | Details escalate into the rail when degraded (07 §3) | Rail motor text and the network and Bluetooth values are literals; nothing can escalate; publishing has no rail presence | `src/status/statusModel.ts:109-112,128` |
| G9 | A label matches capability (R11) | The panel is entered as `Motor panel (read-only)` and states "it has no byte sender", yet offers `Send session handshake…`, which transmits | `app/(tabs)/boat.tsx:51,57`; `src/motor/motorState.ts:8-9`; `app/boat/motor.tsx:99-106,268-273` |
| G10 | Crew leads with who sees what (07 §5) | The tab is a developer form of URL, token and UUID fields, with nine stacked panels | `app/(tabs)/crew.tsx:104-175` |
| G11 | Optional large-target fishing mode (FND-03) | No mode exists; one `large` button prop used twice | `grep -rn "\blarge\b" apps/mobile/app` → `trips.tsx:63,134` |
| G12 | 12sp floor | The `NOT AVAILABLE` chip renders at 10sp | `src/ui/Blocks.tsx:409` |
| G13 | Colours come from the palette | Four sonar shades and one scrim are literals outside it | `app/boat/sonar.tsx:14`; `src/ui/StatusRegion.tsx:91` |
| G14 | Chart-first launch | Every launch after the first lands on the review screen, one tap before the chart | `src/bootflow.ts:12-20` |
| G15 | Boat stores hull and air draft (FND-04) | Both are fixed `unknown` and not editable | `app/(tabs)/boat.tsx:34-35`; `app/boat/settings.tsx:122-123` |
| G16 | Guidance usable while moving (RTE-04) | The session is lost on leaving the screen, and the screen has no map | `app/route/guidance/[id].tsx:21,117` |
| G17 | No primary action buried below a long list (07 §3) | Library's four actions follow the whole result list | `app/(tabs)/library.tsx:192-211` |
| G18 | Reduced motion respected (07 §4) | No reduced-motion check anywhere | `grep -rn -E "useReducedMotion\|isReduceMotionEnabled" apps/mobile/app apps/mobile/src` returns nothing |

## 5. What is missing and what is dead

**Missing (specified in this set, absent in code):** pack strip, tool column and context bar as named surfaces; legend; overzoom line; motor dock; chart weather sheet; share preview; density modes; publishing indicator in the status rail; crew markers on the chart; a visible back control on stack screens; editable hull and air draft; a designed first-run notice (first run currently shows the ordinary Chart with the text "Nothing to plot yet", `app/(tabs)/chart.tsx:448-452`).

**Dead or vestigial (present in code, not doing user-visible work):**

- `statusRows` is exported at `src/status/statusModel.ts:138` and used only by `test/status.test.ts:93,105`. The status rail renders through `compactStatus` (`src/ui/StatusRegion.tsx:13`). The two-row layout it models was superseded by 07 §3. Removing it means removing those two tests, which is owner decision D8.
- `BuildModePresentation.chip` (`src/buildmode.ts:6`) has no reader: `grep -rn "\.chip\b" apps/mobile/app apps/mobile/src` returns nothing.
- Stack screen titles are set on every stack screen and never shown, because headers are hidden (`app/_layout.tsx:88`). Whether a screen reader announces them is `UNKNOWN` — resolve with a TalkBack pass on the S22.
- Live sonar (screen 16) renders literal idle rows such as `0 (idle)` and `0 (no stream)` (`app/boat/sonar-live.tsx:31,38`). It has no source and no action. It is a candidate to fold into the Garmin capability ledger (decision D5).
- Instrument sources (screen 14) is a paste-and-parse fixture with no feed (`app/boat/instruments.tsx:18,26-27`). It is a developer tool sitting one tap from a primary tab.
- The capture replay tables on the Motor panel (`app/boat/motor.tsx:279-298`) are audit evidence, not a boat function; they move to screen 28.

Nothing is deleted by this set. Folding or removing a screen is an owner decision recorded in `08-DECISIONS.md`.

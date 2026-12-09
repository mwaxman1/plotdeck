# 03 — Design system

Tokens, names and rules are from `00-CANON.md`. This file says how they are used. Everything marked
**NEW** is a target to verify on a rendered S22, not a measured result. Paths starting `app/`, `src/`,
`test/` are relative to `apps/mobile/`. Answers parts of hard questions **B**, **C**, **D** and **H**.

## 1. Principles in one page

1. **The chart is the canvas.** On Chart, everything that is not the map has to justify the height it takes. Target from `docs/build/07` §3: the map is at least half the portrait height left after the banner, status rail and tab bar.
2. **A value has a source or it has a dash.** The five value states of `src/ui/uxState.ts:8-18` are the only ways a non-current value may appear. There is no sixth.
3. **Stale is drawn, not hidden.** A stale value keeps its number, gains the word `STALE` and its age, moves to the `warning` colour, and loses any control that treats it as current.
4. **Absence looks like absence.** With no chart pack the map is the plotting sheet: flat `canvas`, the user's own data, nothing else.
5. **One filled button per screen state.** Filled means "the next useful thing". Everything else is outlined, a tool, or text.
6. **Word and shape before colour.** The palette has four meaning colours (`accent`, `warning`, `error`, and neutral `secondary`) and no success colour. Every state also has a word; every map symbol also has a shape.
7. **A disabled control explains itself.** Dashed edge, `secondary` ink, and one adjacent sentence saying why and whether anything the user can do changes it.
8. **Calm, not empty.** Restraint means few surfaces and few colours, not small text. Density is chosen by context (section 9), never by squeezing type.
9. **The same components everywhere.** Import previews, errors, source labels and the motor panel use the same rows, notices and buttons as the rest of the app (07 §4).
10. **Proven by render.** A token is accepted when a screenshot at 360dp shows it working, not when the constant exists.

## 2. Color and surfaces

### The fixed palette and what each field means

| Field | Day | Night | Meaning, and only this meaning |
|---|---|---|---|
| canvas | `#F1F3F2` | `#0F1315` | page background; the plotting sheet |
| panel | `#FBFCFB` | `#171D20` | grouped content, rail, tab bar, sheets |
| text | `#14181B` | `#E9ECEF` | primary reading; measured current values; own-ship ring |
| secondary | `#454C52` | `#A9B2B9` | labels, unknown values, disabled ink, recorded track |
| accent | `#0A5CA8` | `#6CB6FF` | selection, the filled primary action, saved routes |
| accentText | `#FFFFFF` | `#0F1315` | ink on a filled primary action and on the banner |
| warning | `#8A5600` | `#E8A83E` | caution: stale, simulated, draft, coverage edge, the banner |
| error | `#B3261E` | `#FF7A6B` | failure, destructive action, no-go marks, `UNSUPPORTED` |

Measured ratios on record (`docs/test-results/wp-a11y-2026-09-28.md`): body text on canvas 16.02 day / 15.75 night; on panel 17.36 / 14.36; secondary on canvas 7.82 / 8.68; on panel 8.48 / 7.91. `test/contrast.test.ts` holds 12 text pairs at 4.5:1 or better and 11 non-text pairs at 3:1 or better.

Colour rules:

- `error` is never used for emphasis and never for a stop control's resting state (there is no stop control before Stage 4; when one exists its resting treatment is decided with the hardware evidence, not here).
- `warning` is the colour of "not current, not proven". Simulated and stale share it deliberately: both mean "do not act on this as live".
- `accent` marks what the user selected or should do next. It never means healthy, linked or safe.
- There is no green. Rule R7 and ban B7.

### Surfaces (NEW)

| Surface | Fill | Edge | Elevation | Where |
|---|---|---|---|---|
| canvas | `canvas` | none | 0 | screen background |
| panel | `panel` | hairline `canvas` | 0 | content groups (as `src/ui/Blocks.tsx` Panel, radius 18) |
| overlay | `panel` at 92% | 1dp `canvas` | 1 | tool column and any control drawn over the map |
| sheet | `panel` | none, top radius 24 | 2 | status sheet, share preview, weather sheet |
| selected | `accent` at 12% over `panel` | 1dp `accent` | 0 | chosen option, chosen list row |
| disabled | `panel` | 1dp dashed `secondary` | 0 | unavailable action |
| scrim | black at 42% | none | — | behind a sheet |

Rules:

- Three information levels, three treatments: page text on canvas; grouped facts in a panel; transient choice in a sheet. A panel is never nested inside a panel. Today panels are nested on the Motor panel, Garmin and Instrument screens (`app/boat/motor.tsx:182`, `app/boat/garmin.tsx:61`, `app/boat/instruments.tsx:29`); nested groups become a section heading and a hairline divider.
- Overlay contrast against a rendered chart cannot be computed from tokens. It is measured on screenshots with a real chart pack in day and night (gate H).
- The scrim and the four sonar shades are the only colours outside the palette today (`src/ui/StatusRegion.tsx:91`, `app/boat/sonar.tsx:14`). The scrim becomes the `surface.scrim` token. The sonar ramp becomes a named four-step data ramp `sonar.0–3` with a legend line stating that it encodes relative intensity buckets and no depth.
- Night mode is a low-glare palette. No copy calls it night-vision safe (07 §4).

## 3. Typography

The scale is the seven roles of `00-CANON.md` §4. It regularises the sizes in use today, counted with `grep -rhoE "fontSize: [0-9]+" apps/mobile/app apps/mobile/src | sort | uniq -c`: 10 (1 use), 12 (7), 13 (12), 14 (6), 15 (3), 16 (7), 17 (1), 18 (2), 20 (2), 22 (1), 24 (1), 30 (1).

| Role | sp / line | Replaces today's | Notes |
|---|---|---|---|
| display | 30 / 36 mono medium | 30 (`app/route/[id].tsx:337`), 24 (`app/(tabs)/trips.tsx:184`) | one per screen: planned distance, elapsed time, distance to target |
| title | 20 / 26 semibold | 20 (`src/ui/Blocks.tsx:373`), 22 (`trips.tsx:180`) | screen heading; wraps to two lines, never truncates |
| section | 17 / 24 semibold | 17 (`Blocks.tsx:379`) | section headings; replaces the use of body text as a heading |
| body | 15 / 22 regular | 15 (`Blocks.tsx:374`), 14 notices | sentences |
| data | 14 / 20 mono medium | 14 (`Blocks.tsx:377`), 13 mono coordinates | values with units |
| label | 13 / 18 semibold | 13 | field and option labels |
| micro | 12 / 16 semibold | 12, and the 10sp chip (`Blocks.tsx:409`) | the floor |

Rules:

- Nothing below 12sp. The `NOT AVAILABLE` chip moves from 10 to 12.
- Monospace only for coordinates, measurements and short status values (rule R21). The status rail's motor and mode words are status values and stay mono or semibold as today (`src/ui/StatusRegion.tsx:87-90`).
- Uppercase is reserved for state words the user must not miss (`SIMULATED`, `STALE`, `FAILED`, `UNKNOWN`, `NOT BUILT`, `UNSUPPORTED`, `ADVISORY ONLY`) and for micro eyebrows. Sentences are never set in capitals.
- Numbers align right in rows; units follow the number after one space; a unit is never dropped.
- Long values wrap. A row with a long value stacks label over value instead of truncating (today the status sheet's values shrink and right-align, `src/ui/StatusRegion.tsx:100`; the SHA-256 row at `app/boat/settings.tsx:218` is the worst case to test).
- Font scaling is never capped: no `maxFontSizeMultiplier` exists in the code (`grep -rn maxFontSizeMultiplier apps/mobile/app apps/mobile/src` returns nothing) and none is added. Layout absorbs scaling (section 8).

## 4. Spacing, grid and the chart viewport

- Grid: 4dp base. `GUTTER` 16 on both sides gives a 328dp content column at 360dp. `CONTROL_GAP` 8 between related controls, `ZONE_GAP` 24 between zones.
- Radius: chip 4, control 12, panel 18, sheet 24. The one-off radius 8 on the Crew fields (`app/(tabs)/crew.tsx:100`) becomes 12.
- Minimum target 48dp in `PLANNING`, 64dp in `FISHING`, 72dp in `UNDERWAY` and for any qualified motor control.
- Two tools side by side are separated by at least 8dp; a destructive action is separated from its neighbour by at least 24dp or placed last.

### The chart viewport budget (NEW; answers part of hard question D)

Vertical stack on Chart in portrait, top to bottom:

| Region | Height | Present when |
|---|---|---|
| system status bar | inset, `UNKNOWN` — read from safe-area insets on the device | always |
| banner | 48dp minimum (`src/ui/Banner.tsx:26`) | simulated builds |
| status rail | 48dp minimum (`src/ui/StatusRegion.tsx:77`) | always |
| pack strip | 32dp, one line; 48dp tap height reached by extending the hit area into the map | always |
| **map** | the remainder | always |
| context bar | 96dp collapsed; up to 45% of window height expanded (cap kept from `app/(tabs)/chart.tsx:572`) | always |
| tab bar | `UNKNOWN` — framework default plus bottom inset; measure | always |

Budget rule: `map height ≥ 0.5 × (window height − status bar − banner − rail − tab bar)` in every collapsed state. With an expanded context bar the map may fall to 40%; the bar collapses on any map pan.

What changes from today: the notice above the map currently carries up to three lines of text, a row of three tools, a wrapping row of six tools and up to three more lines (`app/(tabs)/chart.tsx:383-454`). That becomes the one-line pack strip; the tools move to the tool column over the map; the orientation, ring and empty-data sentences move into the context bar or the legend. An unverified estimate from style constants puts today's map share near or under half on a simulated build; the true figure is `UNKNOWN` until measured, and measuring it is the first act of Stage 1.

Overlay budget on the map itself:

- **Tool column**, trailing edge, vertically centred: at most five 48dp tools with 8dp gaps (272dp). Order top to bottom: layers, orientation, recenter, tools (opens measure, range rings, enter a position in the context bar), search.
- **Legend toggle**, leading bottom corner above the context bar: one 48dp tool.
- **Search box** (amended 2026-12-09, `12-MAP-DESIGN-REVIEW-2026-12-09.md` F1), top edge, PLANNING only: one 48dp row from the leading edge to short of the tool column. While it shows, the column drops its Search tool (four tools), so there is one way into search, and the native scale bar is positioned below the box. FISHING and UNDERWAY have no search box.
- **Nothing else floats.** No floating cards, no floating numbers. The native scale bar and compass (`app/(tabs)/chart.tsx:268-269`) are never covered; their positions in this MapLibre build are `UNKNOWN` and are checked on the first render before the tool column's edge is fixed. This reverses the present "stacked, not floating" choice (`app/(tabs)/chart.tsx:882`) and is decision D11: prototype and measure before committing.
- In landscape the context bar becomes a side column (the `## Landscape` part of the Chart section in `05-SCREEN-SPECS.md`), as today (`app/(tabs)/chart.tsx:557-566`).

## 5. Components

Existing shared blocks are in `src/ui/Blocks.tsx`; exported names at lines 22–345. The contract below keeps their names.

| Component | States | Contract |
|---|---|---|
| `AppButton` | default (outlined), primary (filled), danger (outlined in `error`), disabled (dashed), pressed (70% opacity), in-progress (NEW: label changes to the verb in progress, for example `Updating…` as `app/weather.tsx:113`) | Full width; 48dp, 56dp when primary, 64dp when `large`. A disabled button is followed by one sentence of reason. At most one primary per screen state. No button changes its label and its meaning at once: a toggle names the action it will perform (`Stop publishing boat marker`), as today (`app/(tabs)/crew.tsx:153`) |
| `ToolButton` | default, disabled, pressed, selected (NEW: `surface.selected` plus filled glyph) | 48×48dp icon-only; always has an accessibility label (enforced by `test/a11y.test.ts:72`). Today a selected tool looks the same as an unselected one (`app/(tabs)/chart.tsx:410-413`); selected is required |
| `OptionButton` | unselected, selected, disabled | Equal-width group; selection shown by fill and a check glyph, not by colour alone |
| `Field` | empty, filled, focused (NEW focus ring), invalid (message below in `error`), disabled | Label above, 48dp input, 16sp input text. Validation text appears under the field it belongs to. Typed dates and coordinates show the accepted formats before the user types (as `app/(tabs)/chart.tsx:783`) |
| `Row` | measured, plus the five value states | Label left, value right in `data`; long values stack. Accepts a `UxState` (`src/ui/Blocks.tsx:58-85`) |
| `CapabilityStatusRow` | six maturity words; NEW second value for link state | One row per capability; never merged. Renders through `src/status/capability.ts` only |
| `ListRow` | default, pressed, with thumbnail, NEW stale marker | 64dp minimum; title in body semibold, subtitle in label |
| `Notice` | warning, info, and the five value states; `failed` may carry `Retry` (`src/ui/Blocks.tsx:288-306`) | One icon plus a sentence. Announced to screen readers as one unit |
| `EmptyState` | — | Icon, section heading, one sentence, and NEW one optional action. Says what would fill it |
| `DisabledRow` | — | Icon, action name, `NOT AVAILABLE` chip at 12sp, reason sentence. The only permitted form of a motor control before its gate (rule R9) |
| `Panel` | — | One level only |
| `Screen` | — | Scroll container with 16dp gutters and 24dp zone gaps. NEW: optional fixed header row with a back control, and optional fixed footer for the primary action (pattern already at `app/route/[id].tsx:323-326`) |
| `Banner` | — | Persistent, no close affordance, announced as an alert (`src/ui/Banner.tsx:7-18`). Unchanged |
| `StatusRegion` | see below | The status rail |
| **Back row** (NEW) | — | 48dp row at the top of every stack screen: chevron glyph plus the name of where it returns (`Boat`, `Library`, `Chart`). Closes gap G7 |
| **Pack strip** (NEW) | no pack, problem, active, coverage edge, overzoom | One line; tap opens Chart packs |
| **Context bar** (NEW) | position, draft, tool, picked, objects, trip | Carries the single primary action of Chart |
| **Share preview** (NEW) | — | Sheet listing recipient or destination, each field leaving, each field withheld, and the position precision. Two buttons: the share action and `Cancel` |
| **Motor dock** (NEW) | hidden; Stage 4 only | Specified in `05-SCREEN-SPECS.md` under Chart and Motor panel. Does not exist in any unqualified build |

### The status rail and status sheet (answers hard question C)

Rail, always visible, one row at default font size, left to right (order kept from `src/ui/StatusRegion.tsx:30-39`):

| Slot | Field | Values today | Source |
|---|---|---|---|
| 1 | mode | `SIMULATED` · `DEV · LOCAL` · `LOCAL ONLY` | `src/status/statusModel.ts:126` |
| 2 | position age, label `POS` | `—` · `denied` · `waiting` · `<age>` · `STALE <age>` · `unknown` · `FAILED: <class>` | `src/status/statusModel.ts:43-61` |
| 3 | motor authority | `NO CONTROL` | `src/status/statusModel.ts:128` |
| 4 | escalation slot (NEW) | empty when nothing is degraded | — |
| end | chevron | opens the status sheet | `StatusRegion.tsx:39` |

Priority order, used when space runs out at large font scale and when choosing what the escalation slot shows — highest first:

1. motor warning (`STOP NOT CONFIRMED`, `TAKEOVER REQUIRED`) — Stage 4 only
2. mode
3. position age
4. motor authority
5. `SHARING` (a position is being published)
6. `LISTENING` (microphone open)
7. phone `LOW`
8. chart pack problem
9. active marine alert
10. network, Bluetooth

Slots 1–3 never drop. The escalation slot shows the single highest-priority active item from 5–10; if more than one is active it shows that item and a count (`SHARING +<n>`). Item 1, when it exists, replaces the whole rail's fill with `error` and its text is the first thing read by a screen reader.

Escalation rule per field:

| Field | Normal | Degrades when | Rail shows | Also |
|---|---|---|---|---|
| mode | mode word, `warning` glyph | never degrades; a simulated build always shows the banner as well | unchanged | — |
| position | age in `text` | age over 30 s | `STALE <age>` in `warning` | own-ship ring changes shape (section 6) |
| position | — | age over 10 min, or not a number | `unknown` in `warning` | own-ship ring removed |
| position | — | permission denied | `denied` in `warning` | Chart context bar offers the recovery sentence |
| position | — | service failure | `FAILED: <class>` in `warning` | — |
| motor authority | `NO CONTROL` in `secondary` | cannot degrade below none | unchanged until Stage 4 | — |
| sharing | absent | publishing starts | `SHARING` in `warning` in the escalation slot | stays until publishing stops |
| microphone | absent | listening starts | `LISTENING` | clears when listening ends |
| phone power | absent | reserve alert set (`app/_layout.tsx:64-66`) | `PHONE LOW` | — |
| chart pack | absent | active pack fails to load (`problem`, `app/(tabs)/chart.tsx:88`) | `CHART PROBLEM` | pack strip states the problem |
| alert | absent | an active alert is in the cache | `ALERT` | never implies its absence means all-clear |
| network, Bluetooth | absent | never: both are literal `unknown` today (`src/status/statusModel.ts:111-112`) | nothing | status sheet shows `unknown` |

Status sheet: one tap on the rail (the whole rail is one 48dp target, `src/ui/StatusRegion.tsx:19-29`). Rows, in the priority order above, each a label and a value with its source and age; today's six rows (`src/status/statusModel.ts:108-113`) plus NEW rows for prop state, sharing, microphone, chart pack, alerts and density mode. Each row that has a home screen is tappable and goes there (motor → Motor panel, chart pack → Chart packs, sharing → Crew, alerts → Coastal conditions). The footnote stays: unknown means no measured source is linked. Its second sentence today, "This screen cannot control the motor" (`src/ui/StatusRegion.tsx:66`), stays true and stays. The sheet closes by its close button, by tapping the scrim, and by system back (`StatusRegion.tsx:41-57`). Exact strings are in `07-STATES-AND-COPY.md` §3.

## 6. Iconography and map symbology

### Icons

- One family: Ionicons, as today. Outline glyph for the resting state, filled glyph for the selected state, so selection is never colour-only (the tab bar already does this, `app/(tabs)/_layout.tsx:13-19`; `test/icons.test.ts` verifies both glyphs of each pair exist).
- Icon-only controls are limited to `ToolButton`. Every one carries an accessibility label.
- Caution glyphs (`warning-outline`, `alert-circle`) are reserved for caution states. A tool that only opens a screen does not use one; today `Route clearance` and `Check clearance` do (`app/(tabs)/chart.tsx:405,518`).
- A glyph is not reused for two destinations. Today the Garmin entry uses `boat-outline` (`app/(tabs)/boat.tsx:61`), which is also the Boat tab's inactive glyph.
- The Local commands entry uses a speech-bubble glyph (`app/(tabs)/trips.tsx:21`). It becomes `mic-outline`: the screen takes three fixed commands and is not a conversation.
- Every glyph named in this set must pass the same installed-glyphmap check as the tab glyphs before use.

### Map symbols (NEW except where a line is cited)

Constraint that shapes this table: the plotting sheet has no sprites and no glyph fonts (`CLAUDE.md` hard rules), and any dash pattern makes a line layer vanish on this MapLibre build (`CLAUDE.md` gotchas; `app/(tabs)/chart.tsx:304-305`). Stage 1 symbology is therefore built from circle and line layers only. Shapes differ by fill, ring and nesting; lines differ by width and casing. An app-owned sprite sheet for user-data symbols is decision D16.

| Thing | Symbol | Colour | Distinct by shape from |
|---|---|---|---|
| own-ship, current | hollow ring, radius 10, stroke 4 (`chart.tsx:377`) | `text` | everything filled |
| own-ship accuracy | outline circle whose radius is the fix's reported accuracy in metres; absent when accuracy is not reported | `text` at 1.5 width | — |
| own-ship, stale | hollow ring, radius 10, stroke 2, no accuracy circle | `warning` | current ring by stroke weight and colour; the context bar says `STALE <age>` |
| own-ship, expired or none | nothing drawn | — | absence |
| saved route | line width 3 on a 5-wide `panel` halo; points filled, radius 5 | `accent` | draft by casing width and colour |
| route draft | line width 3 with a 7-wide `panel` casing beneath; points filled, radius 5 | `warning` | saved route |
| active advisory leg | line width 5 with a 7-wide `text` casing | `accent` | other legs by width |
| recorded track | line width 1.5 (`chart.tsx:311`) | `secondary` | routes by width |
| mark | filled circle, radius 7 (`chart.tsx:353`) | `text` | catch, no-go |
| no-go mark | filled circle, radius 7, inside a second ring of radius 11 | `error` | mark by the outer ring |
| catch | small filled dot, radius 3, inside a ring of radius 8 | `accent` | mark and route point by the ring |
| crew boat, current | `panel`-filled circle, radius 9, stroke 2, centre dot | `accent` | own-ship by fill and dot |
| crew boat, stale | same without the dot | `warning` | current by missing dot and colour |
| coverage edge | line width 2 (`chart.tsx:300`) | `warning` | — |
| range ring | line width 1.5 (`chart.tsx:323`) | `secondary` | — |
| measurement | line width 2 with points (`chart.tsx:326-332`) | `text` | — |
| entered-position preview | `panel`-filled circle, radius 9, stroke 3 (`chart.tsx:338`) | `warning` | — |
| dropped pin or search result | `panel`-filled circle, radius 12, stroke 4, centre dot; on a saved mark or catch the ring alone, hollow | `warning` ring, `text` dot | preview by size, stroke and dot |

Rules:

- **Halos** (amended 2026-12-09, review F3): every own-data line (track, saved route, range ring, measurement, accuracy circle, coverage edge) and the no-go and catch rings sit on a `panel` line 2 wider than themselves, so they read on imagery and on a chart pack as well as on the plotting sheet. The draft's casing stays the widest (7), which keeps it distinct from a saved route by shape. `haloWidth` and `DRAFT_CASING` in `src/chartControls.ts`.
- **Follow** (amended 2026-12-09, review F4): Recenter on a current fix turns on follow; the camera then re-centres on each new current fix. A pan stops it; a pinch that leaves own ship within 48dp of the centre does not. A stale or expired fix is never followed (R22).
- Today a catch (filled, radius 6) and a route point (filled, radius 5) differ by one unit of radius and share `accent` (`chart.tsx:353-365`). The ring form above removes that ambiguity.
- A symbol never moves by itself. Own-ship and crew markers jump to each real sample; nothing is interpolated or extrapolated.
- Selecting any symbol shows its source, and for a position its accuracy and age (07 §4), in the context bar.
- One mark or catch tapped with nothing else under it opens the place card (the same card as a pin or a search result). Overlapping symbols open a list; the app never picks one (already so at `chart.tsx:850-852`). The list is not capped at four as today (`chart.tsx:853`); it scrolls.
- **Legend:** a sheet opened from the legend tool listing every symbol currently on the map with its word. Below it, an accessible list of the same items by kind with distance and bearing from own-ship when a current fix exists. That list is the screen-reader route to the map's content.
- Chart-pack symbols (aids, hazards, soundings) belong to the pack's own style and are not restyled here.

## 7. Motion

Tokens: 120 ms press feedback, 200 ms sheet, 300 ms camera settle, 500 ms camera follow.

- Motion explains a change of place or state. Nothing loops, pulses, shimmers or bounces. Loading is a word (`Waiting for providers.`, `app/weather.tsx:114`), not an animation that could be mistaken for a frozen or a healthy app.
- **No camera movement on a stale fix.** Course-up already refuses a fix older than its freshness limit (`src/chartControls.ts:86`). Recenter today flies to the latest fix whatever its age and names it `Own ship` (`src/chartControls.ts:98`; `app/(tabs)/chart.tsx:427`); on a stale fix the control's label becomes `Recenter on last fix (STALE <age>)` and the camera jumps without animation.
- No motion covers, delays or follows a warning. A warning appears in place in a single frame.
- Replay moves the marker from stored fix to stored fix and never between them (`app/replay/[id].tsx:154-156`). Kept.
- Crew markers never animate, on arrival or on reconnect (CRE-06).
- **Reduced motion:** when the OS setting is on, sheets appear without sliding and camera changes are jumps. The code has no such check today (gap G18); adding one is part of Stage 1.
- A qualified motor control, when one exists, responds within the press token and shows its requested state at once; it never waits for an animation to finish before accepting the next press.

## 8. Accessibility

Floors already tested in the repository:

- Every touchable has a label (`test/a11y.test.ts:72`).
- Shared touchables reach 48dp (`test/a11y.test.ts:102-104`).
- No fixed height under 56dp in shared text containers (`test/a11y.test.ts:123-124`).
- Contrast pairs measured in both palettes (`test/contrast.test.ts`).

Contract added by this set (all NEW, all to verify on a device):

| Topic | Contract |
|---|---|
| Reading order | banner (alert) → status rail (one button, full spoken summary as `src/status/statusModel.ts:130`) → back row → screen title → content → primary action → tab bar |
| Titles | each stack screen exposes its title as a heading to the screen reader; today headers are hidden and the effect is `UNKNOWN` |
| Feedback | save, capture, import, export and share results are announced, not only shown. No live-region or announcement call exists today: `grep -rn "accessibilityLiveRegion\|announceForAccessibility" apps/mobile/app apps/mobile/src` returns nothing |
| Font scale 1.4× | no truncation; the status rail may wrap to a second row (`flexWrap`, `src/ui/StatusRegion.tsx:83`) keeping slots 1–3 on the first |
| Font scale 200% | every screen scrolls to all content; fixed footers shrink to the button alone; the pack strip wraps to two lines; tab labels remain legible — tab-bar behaviour at 200% is `UNKNOWN` until rendered |
| Targets | 48dp minimum everywhere; adjacent targets 8dp apart |
| Colour | no state by colour alone; verified by a greyscale screenshot of each state |
| Map | the legend's item list is the non-visual equivalent of the map |
| Gestures | nothing requires long-press, swipe, pinch or drag. Long-press to place a mark (`app/(tabs)/chart.tsx:289-291`) remains as a shortcut and gains a tap equivalent: tools → `Add mark at chart centre` |
| One-handed reach | the primary action sits in the lower third in portrait |
| Sound | no action depends on hearing; spoken confirmations repeat what the screen shows (`app/command.tsx:131`) |
| Time limits | the 15-second command confirmation (`app/command.tsx:159`) shows its remaining time and can be re-previewed without retyping |
| iPhone | VoiceOver and Dynamic Type behaviour is `UNKNOWN`: no iPhone build has run (`README.md`). Resolve by decision D13 |

## 9. The density modes

Three density modes, defined in `00-CANON.md` §4. A density mode changes how large things are and how much is shown. It never changes what a control does, what it is called, which colour means what, or where the stop or takeover affordance is (rule R16).

| Element | `PLANNING` | `FISHING` | `UNDERWAY` |
|---|---|---|---|
| Minimum target | 48dp | 64dp | 72dp |
| Primary action height | 56dp | 64dp | 72dp |
| Body text | body 15 | section 17 | one line of section 17; longer text is behind `Details` |
| Data values | data 14 | 18 / 24 mono medium | display 30 / 36 mono |
| Status rail | one row | one row, values at 18 / 24 | two rows: row 1 the three fixed slots in their usual order, larger; row 2 the escalation slot |
| Chart tool column | five tools | three: layers, orientation, recenter | two: orientation, recenter |
| Chart context bar | position line, primary action, secondary tools | primary action and one line | one line and one action |
| Lists | 64dp rows with subtitle | 72dp rows, subtitle kept | lists are not shown; the screen offers its one action |
| Forms | full | only the one-tap capture and `Add details` | no text entry |
| Secondary explanations | shown | behind `Details` | behind `Details` |
| Destructive actions | shown last | shown last, 24dp apart | not shown |

How a mode is chosen:

- `PLANNING` is the default.
- `FISHING` turns on while a trip is active (the app already knows this: `activeTrip`, `src/state/AppState.tsx`) unless the user has switched off `Large targets during trips` in Boat settings. Ending the trip returns to `PLANNING`.
- `UNDERWAY` is entered by the user from the status sheet's density row. Automatic entry from speed over ground is decision D7: the fix carries a speed (`src/state/Position.tsx:11`), but no threshold has been measured on this boat, so none is asserted here.
- A mode never changes while a sheet or a confirmation is open, and never changes on a stale or missing fix.
- The current mode is named in the status sheet. It is not shown in the rail: it is a presentation choice, not a safety fact.

What stays identical in all three: every label and state word; the banner; the meaning of `accent`, `warning` and `error`; the order of the status rail's slots; the position and label of any qualified stop or takeover control; the one-primary-action rule; and every value's unit and source.

The existing `large` button prop (`src/ui/Blocks.tsx`, used at `app/(tabs)/trips.tsx:63,134`) is the seed of `FISHING`; the mode generalises it from two buttons to the component set.

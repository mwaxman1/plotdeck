# 00 — Canon

Frozen first. Every later document in `docs/ux/` quotes values, names and IDs from this file only.
Baseline: commit `aabbe4b` (`git rev-parse --short HEAD`), branch `docs-ux-v1`, tree clean before writing.

## 1. Scope and authority

This set is the **UX-0** deliverable that `docs/build/07-visual-and-ux-quality.md` §7 asks for: a screen
inventory, a token and component contract, and flows, written against the app as it exists at `aabbe4b`.

Precedence, highest first:

1. `docs/build/13-control-and-autopilot-program.md`, `docs/build/03-bluetooth-and-control.md`, `docs/safety.md` own motor behaviour and the stop-before-motion contract. This set states only what the interface must SHOW about them.
2. `docs/build/02-architecture-and-data.md` owns architecture and the data model. Not redesigned here.
3. `docs/build/01-product-and-experience.md` owns the requirement IDs (FND, MAP, RTE, MTR, FSH, WEA, VOC, PWR, CRE, DEV, OPS).
4. `docs/build/07` §§2–6 remain in force. This set supersedes only §7's UX-0 stage.
5. This set. Where it conflicts with 1–4, the higher document wins and the conflict is a defect here.

Two amendments to 07, both with reasons:

- **Four contexts, not three.** 07 §2 names planning, fishing and review, and in the same section sets a separate rule for "underway". This set treats *underway* as a fourth context because its constraints (minimal reading, no accidental actuation) differ from fishing at rest.
- **Two capability columns, not one.** 07 §5 gives four link-state words; the code renders six maturity words (`src/status/capability.ts:5-12`, pinned by `test/capability.test.ts:41`). They answer different questions, so the capability ledger carries both (§5).

Citation convention: a path starting `app/`, `src/`, `test/` or `modules/` is relative to `apps/mobile/`. `path:line` refers to commit `aabbe4b`. Anything marked **NEW** is a design target to verify on a rendered device, never a measured result. Anything not opened is written `UNKNOWN` with the line that would resolve it.

## 2. Navigation canon

Exactly five tabs, in this order: **Chart, Trips, Library, Crew, Boat** (`app/(tabs)/_layout.tsx:39-43`; pinned by `test/routes.test.ts`, "exactly five tabs in the Chart/Trips/Library/Crew/Boat order").

| Tab | Focused glyph | Inactive glyph | Source |
|---|---|---|---|
| Chart | `map` | `map-outline` | `src/theme/palette.ts:80` |
| Trips | `flag` | `flag-outline` | `src/theme/palette.ts:81` |
| Library | `folder-open` | `folder-open-outline` | `src/theme/palette.ts:82` |
| Crew | `people` | `people-outline` | `src/theme/palette.ts:83` |
| Boat | `boat` | `boat-outline` | `src/theme/palette.ts:84` |

- Every other screen is a route under the root Stack (`app/_layout.tsx:85-109`), never a file inside `app/(tabs)/`.
- Returning from a stack screen to a tab uses `router.dismissTo`, not `navigate` (`CLAUDE.md` gotchas; in use at `app/route/[id].tsx:180`).
- Every screen is reachable in at most two taps from a tab (table in `01-SCREEN-INVENTORY.md` §3).
- Screen total in this set: **29** = 27 existing route files + 2 NEW stack routes. Zero new tabs.
- Non-route surfaces (defined once, here): **status sheet** (the one-tap detail sheet of the status rail), **pack strip** (one-line chart-pack state above the map), **tool column** (chart tools on the map's trailing edge), **context bar** (the chart's bottom panel carrying the one primary action), **motor dock** (a 72dp motor strip drawn directly under the status rail on every screen while a qualified motor session exists; absent in every unqualified build), **share preview** (what-leaves-the-phone review before any export or crew share), **back row** (the 48dp row at the top of every stack screen naming where it returns).
- Depth limit: one sheet at a time; never a sheet over a sheet; at most one system confirmation dialog above a screen.

## 3. Design tokens

**Existing, fixed.** Since 2026-12-11 the values live in the design system's PlotDeck brand theme (`mwaxman1/design` `tokens/brands/plotdeck/`, Figma collection `Brand: PlotDeck (Draft)`); the app reads a pinned copy at `apps/mobile/src/theme/design/plotdeck.ts` through `src/theme/palette.ts`, checked by `node tools/design_sync.mjs`. Change a value in the design repo, never here. Not re-coloured by this set.

| Field | Day | Night |
|---|---|---|
| canvas | `#F1F3F2` | `#0F1315` |
| panel | `#FBFCFB` | `#171D20` |
| text | `#14181B` | `#E9ECEF` |
| secondary | `#454C52` | `#A9B2B9` |
| accent | `#0A5CA8` | `#6CB6FF` |
| accentText | `#FFFFFF` | `#0F1315` |
| warning | `#8A5600` | `#E8A83E` |
| error | `#B3261E` | `#FF7A6B` |

`bannerBg` equals `warning` and `bannerText` equals `accentText` in both palettes (`src/theme/palette.ts:31-32,44-45`).

- Spacing `SPACE` 4/8/12/16/20/24/32/40/48/64; `GUTTER` 16; `CONTROL_GAP` 8; `ZONE_GAP` 24; `TOUCH_TARGET` 48 (`src/theme/palette.ts:50-58`).
- Fonts `FONT`: `Inter_400Regular`, `Inter_600SemiBold`, `JetBrainsMono_400Regular`, `JetBrainsMono_500Medium` (`src/theme/palette.ts:60-65`).
- Floors: `STATUS_FONT_SIZE` 12 / line height 16; `TAB_LABEL_FONT_SIZE` 12 / 16 (`src/theme/palette.ts:68-72`).
- Design width **360dp** (S22, 1080×2340 at 480 dpi → 360×780dp). Minimum touch target **48dp** on both platforms.

**Extended, NEW** (derived from the sixteen values above; each needs a measured contrast ratio before use):

| Token | Definition |
|---|---|
| `surface.canvas`, `surface.panel` | the existing `canvas`, `panel` |
| `surface.overlay` | `panel` at 92% opacity, for controls drawn over the map |
| `surface.sheet` | `panel`, top radius 24 (as `src/ui/StatusRegion.tsx:93`) |
| `surface.selected` | `accent` at 12% opacity over `panel`, always paired with a filled glyph or check mark |
| `surface.disabled` | `panel` with a dashed 1dp `secondary` edge (as `src/ui/Blocks.tsx` AppButton disabled state) |
| `surface.scrim` | black at 42% opacity (as `src/ui/StatusRegion.tsx:91`) |
| `radius` | chip 4 · control 12 · panel 18 · sheet 24 |
| `border` | hairline · 1 (control) · 2 (focus ring, ledger divider) · 3 (route line) · 4 (own-ship ring) |
| `elevation` | 0 flat · 1 overlay · 2 sheet. No level above 2 |
| `motion` | 120 ms press · 200 ms sheet · 300 ms camera settle · 500 ms camera follow (300/500 as `app/(tabs)/chart.tsx:151-152`) |
| `focus` | 2dp `accent` ring, 2dp offset |
| data roles | `data.measured` (`text`, mono) · `data.stale` (`warning`, mono, word `STALE`) · `data.unknown` (`secondary`, `—` or `unknown`) · `data.failed` (`error`, word `FAILED`) · `data.simulated` (`warning`, word `SIMULATED`) |

## 4. Type scale and density modes

Type roles (sizes in sp / line height; all scale with the OS font setting):

| Role | Size | Font | Use |
|---|---|---|---|
| display | 30 / 36 | mono medium | one headline number per screen |
| title | 20 / 26 | Inter semibold | screen heading |
| section | 17 / 24 | Inter semibold | section and empty-state heading |
| body | 15 / 22 | Inter regular | sentences |
| data | 14 / 20 | mono medium | coordinates, measurements, short status values |
| label | 13 / 18 | Inter semibold | field labels, option labels |
| micro | 12 / 16 | Inter semibold | status rail, tab labels, eyebrows — the floor |

Nothing renders below 12sp. A **density mode** is a named set of size and spacing multipliers that changes density only, never meaning:

| Density mode | Minimum target | Type step | Used in context |
|---|---|---|---|
| `PLANNING` | 48dp | scale above | planning, review |
| `FISHING` | 64dp | body at section size (17 / 24); data at 18 / 24 mono medium | fishing |
| `UNDERWAY` | 72dp | data shown at display size; body text suppressed to one line | underway |

## 5. Status, authority and honesty vocabulary

Fixed dialect: **plotting sheet** (the blank chart background with no chart pack), **own-ship**, **motor authority**, **status rail**, **crew session**, **chart pack**, **capability ledger**, **advisory**, **qualified / unqualified**, **simulated**.

Two further nouns, defined once: **escalation slot** (the fourth slot of the status rail, showing the single highest-priority degraded item and empty otherwise) and **crew service** (the server a crew session runs on; today a development fixture).

Fixed strings:

- Banner on simulated builds: `SIMULATED — NO MOTOR CONTROL` (`src/buildmode.ts:29`; persistent, no close affordance, `src/ui/Banner.tsx:6`).
- Prop: `PROP STATE: UNKNOWN` (label `app/boat/motor.tsx:156`, value `src/motor/motorState.ts:7`).
- Motor authority: `NONE/UNVERIFIED` (`src/motor/motorState.ts:6`); its compact status-rail form is `NO CONTROL` (`src/status/statusModel.ts:128`).
- Unknown values: `—` or `unknown`. Never 0, never a guess.

State codes used by every state table in this set:

| Code | State | Code | State |
|---|---|---|---|
| S01 | first run | S07 | simulated |
| S02 | no chart pack | S08 | motor unknown |
| S03 | no fix | S09 | not connected |
| S04 | stale fix | S10 | unsupported |
| S05 | offline | S11 | error |
| S06 | permission denied | S12 | loading |

Position age: current up to 30 s, `STALE <age>` from 30 s to 10 min, `unknown` beyond (`src/status/statusModel.ts:14,16,43-61`).

Value states (the five `UxState` kinds, `src/ui/uxState.ts:8-18`): loading, unavailable, stale, failed, simulated.

Capability ledger columns: **maturity** — `NOT BUILT`, `IMPLEMENTED / FIXTURE-TESTED`, `NATIVE BUILD PASSED`, `DEVICE-TESTED`, `PHYSICALLY QUALIFIED`, `UNSUPPORTED`; **link state** — `available`, `not connected`, `unsupported`, `untested`.

Readiness classes (for `02-FEATURE-SET.md`): `IMPLEMENTED-UNVERIFIED`, `PARTIAL`, `FIXTURE-ONLY`, `NOT BUILT`, `READ-ONLY`, `BLOCKED ON HARDWARE`.

Safety classes: **M** moves the motor · **P** asserts a position · **D** asserts a depth · **L** local-only.

Motor session labels the interface shows, mapped once to the `docs/build/03` §5 states quoted in `docs/build/13` §6: `NO LINK` (DISCONNECTED), `LINKING` (CONNECTING), `LINK UNVERIFIED` (CONNECTED_UNVERIFIED), `DISARMED` (READY_DISARMED), `ARMED · MANUAL` (ARMED_MANUAL), `FOLLOWING ROUTE` (EXECUTING_ROUTE), `TAKEOVER REQUIRED` (FAULT_TAKEOVER_REQUIRED).

## 6. Feature ID register

IDs are `F-<family>-<nn>`. Detail, readiness and staging live in `02-FEATURE-SET.md`.

| Family | IDs and names |
|---|---|
| FND | F-FND-01 Local-only launch · 02 Restart review · 03 Status rail and status sheet · 04 Simulated banner and build-mode labels · 05 Day and night palettes · 06 Density modes · 07 Boat profile and units |
| MAP | F-MAP-01 Plotting sheet · 02 Chart pack install, verify, activate, roll back · 03 Chart rendering and layer control · 04 Feature inspection and overlap list · 05 Chart search · 06 Own-ship, orientation and recenter · 07 Measure, range rings, coordinate entry · 08 Corridor screening · 09 Legend and map symbology · 10 Coverage, scale and overzoom disclosure |
| RTE | F-RTE-01 Route drafts and editor · 02 Saved revisions · 03 Advisory guidance · 04 Track recording · 05 GPX import with review · 06 GPX export · 07 Leg modes and pre-start review · 08 Supervised route execution |
| MTR | F-MTR-01 Motor panel and capability ledger · 02 Android link diagnostics · 03 Session handshake probe · 04 iPhone capability inspection · 05 Capture replay table · 06 Stop and takeover · 07 Manual button control · 08 Motor-own hold modes · 09 Motor dock |
| FSH | F-FSH-01 Trips and effort · 02 One-tap catch capture · 03 Catch details and photos · 04 Marks · 05 Library search, filters and restore · 06 Trip replay · 07 Return to a spot · 08 Share-safe export |
| WEA | F-WEA-01 Coastal conditions · 02 Station picker · 03 Alert lifecycle · 04 Chart weather sheet · 05 Departure-window comparison |
| VOC | F-VOC-01 Typed local commands · 02 On-device push-to-talk · 03 Spoken confirmations · 04 Motion voice intents |
| PWR | F-PWR-01 Phone power and runtime range · 02 Reserve alert and conserve behaviour · 03 Boat battery banks |
| CRE | F-CRE-01 Crew session membership · 02 Publishing consent · 03 Live boat markers · 04 Selected shares, check-ins, rendezvous · 05 Crew on the chart |
| DEV | F-DEV-01 Garmin capability ledger · 02 Direct Wi-Fi discovery probe · 03 GPX exchange and round trip · 04 Instrument sources · 05 Recorded sonar replay · 06 Live sonar |
| OPS | F-OPS-01 Local backup and restore · 02 Sync outbox review · 03 Diagnostic export |

68 features. `T-PRO` is named in the heading of `docs/build/01` §3 but has no `PRO-nn` row (`grep -rn -E "PRO-0[0-9]" docs/build` returns nothing); it is treated as the protocol-profile side of MTR.

## 7. Numbered rules

- **R1** Five tabs, fixed order. No sixth destination of any kind.
- **R2** The status rail and, on simulated builds, the banner are drawn above every route (`app/_layout.tsx:46-58`). No screen, sheet or transition covers them.
- **R3** One primary (filled) action per screen state.
- **R4** No value without a source. Unknown renders `—` or `unknown`.
- **R5** Stale is a designed state: the value stays, carries the word `STALE` and its age, and loses every affordance that treats it as current. Stale is never presented as safe.
- **R6** Absence is drawn as absence. With no chart pack the map is the plotting sheet: no coastline, depth, hazard or aid, and nothing textured to look like one.
- **R7** Colour is never the only cue. Every state has a word or a shape as well.
- **R8** Minimum target 48dp; 64dp for one-action capture; 72dp for any qualified motor control.
- **R9** No operative-looking motor control exists before its hardware gate is recorded as passed. Until then: a disabled-looking row with an adjacent plain-text reason.
- **R10** A motor state is shown as observed only when decoded from the motor and seen by the operator (`docs/build/13` §5 item 5). A write is never shown as an outcome.
- **R11** A screen label says what the screen can do. A screen that can transmit is not labelled read-only.
- **R12** Capability is a ledger of independent rows, each with maturity and link state. Never one aggregate verdict.
- **R13** Permissions are requested only from a user tap, at the moment of use.
- **R14** Nothing leaves the phone without a share preview naming the audience and the exact fields.
- **R15** Crew default is receive-only. Publishing is visible in the status rail for as long as it lasts.
- **R16** Density modes change size, spacing and how much is shown. They never change what an action does, its label, its position class or its colour meaning.
- **R17** Critical actions never depend on swipe, long-press or hearing audio.
- **R18** Every destructive action is recoverable or says in advance exactly what is not.
- **R19** Every state table covers S01–S12. A screen missing one is incomplete.
- **R20** Restart never resumes guidance, publishing, listening or any motor state. It opens disarmed and says so.
- **R21** Monospace is for coordinates, measurements and short status values only.
- **R22** Motion never moves the map on a stale fix and never delays or hides a warning.
- **R23** Text reflows at 1.4× and survives 200% OS font scale: containers use minimum heights, never fixed heights.
- **R24** A check that was not run is written `NOT RUN`. An emulator result is never reported as an S22 or iPhone result.

## 8. Bans and why they are wrong here

Each banned pattern is argued against this repository, not in general. Outside this section none of them is specified anywhere in the set.

- **B1 — dashboard / KPI card grid, an "insights" home, decorative stat tiles.** 07 §2 says the product is "not a dashboard of generic cards" and 07 §3 asks for at least half the portrait height as map. Chart already spends its height on a stacked notice and two rows of tools above the map (`app/(tabs)/chart.tsx:383-454`); every tile added there removes viewport. Tiles also need numbers, and the numbers this app can honestly show today are few: boat dimensions are `unknown` (`app/(tabs)/boat.tsx:34-35`), boat banks are `unavailable` (`src/power.ts:80-84`). A grid would be filled with dashes or with invention.
- **B2 — hamburger / drawer navigation, sheet-everything, a sixth tab.** The five-tab property has already failed once on a built APK: `specs/wp01-five-tab-remediation.md` records seven bottom destinations while the layout declared five. `test/routes.test.ts` now pins the five. 07 §3 forbids changing the IA from a desk review. A drawer is a second navigation system; this spec adds two stack routes and no tab.
- **B3 — signup wall, onboarding tour before the chart, "create your profile".** FND-01 requires launch with no account and no internet. First run goes straight to Chart (`src/bootflow.ts:8-10`, pinned by `test/rootroute.test.ts:25`). A tour would be the first screen that is not the chart, on a product whose promise is the chart working offline.
- **B4 — streaks, badges, XP, leaderboards, a social feed of spots.** The fishing context is a wet hand and intermittent attention (07 §2). CRE-05 warns that a precise position reveals fishing spots. A feed of other people's spots needs data the crew fixture does not have (`app/(tabs)/crew.tsx:104` calls itself a development identity fixture) and would have to be fabricated.
- **B5 — an LLM chat assistant as the primary surface.** `docs/build/01` §4 limits control to a finite vocabulary; `app/command.tsx:228` already states that unrecognized, negated, sharing, navigation and motor requests do nothing. An open conversational layer cannot be mutation-tested, and a confident wrong answer about depth or motor state offshore is a safety claim. The command screen keeps three intents with preview and confirm.
- **B6 — invented data.** The wedge in `README.md` is honesty about hardware state. The tests already hunt for fabrication (`test/status.test.ts:64`, `test/ux-states.test.tsx:70`). One invented sounding or battery figure makes every true `unknown` on the same screen worthless.
- **B7 — green "ready / connected / OK / stopped" cues, or one aggregate capability badge.** `test/buildmode.test.ts:50` forbids affirmative motor claims in every build variant. The palette has no success colour at all (`src/theme/palette.ts:4-18`), and this spec does not add one: there is no state in the product today that has earned it. Capability stays a ledger (R12).
- **B8 — an operative-looking STOP, prop toggle, arming switch or speed slider over an unqualified transport.** `docs/test-results/wp06c-off-frame-hunt-2026-10-05.md` found no separate OFF frame: stop is the prop toggle, which is safe only when prop state is known-on, and `wp06b-prop-state-2026-10-05.md` found no proven prop-state byte. A STOP button drawn today would be a control whose effect is unknown in the one direction that matters. `src/motor/motorState.ts:75-76` already refuses to draw it.
- **B9 — porting the chartplotter menu tree, function keys, deep modal stacks.** `README.md` quotes the incumbents' documented failure as confusion. This spec caps depth at one sheet and one dialog (§2) and keeps every screen within two taps of a tab.
- **B10 — analytics or ads SDKs, a cloud-account requirement, default-on publishing.** OPS-01 forbids data or motor dependence on a login. Position publishing starts only from a tap and stops when the Crew screen loses focus (`app/(tabs)/crew.tsx:60,153`). Default-on would reverse a behaviour the code already has.
- **B11 — randomised or fuzzed information.** Uncertainty here has a source: a fix has an accuracy and an age (`src/state/Position.tsx:9-13`), a forecast has issue and validity times (`app/weather.tsx:18-21`). Showing those is honest. A random "confidence" is a number with no source, which R4 forbids.
- **B12 — re-specifying the protocol, the stop-before-motion contract or the data model.** Owned by `docs/build/03`, `13` and `02`. This set cites them and specifies display only.
- **B13 — pricing, tiers, store copy, monetisation.** `docs/build/01` §1: this iteration is personal and noncommercial. No screen in this set has a purchase state.

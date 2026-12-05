# Visual system and on-water UX quality gate

Version 4.1 · September 25, 2026 · Target specification, not a claim of device-verified design

## 1. What this review establishes

The reviewed baseline is `da4e753a7ea490bbccc02519caa6d9da7c043199` (WP-04 first slice). The app has a working offline plotting sheet, route drafts/revisions, trips, catches, marks, tracks, library and GPX flows. Its code and test report establish functional behavior on an Android emulator at S22 geometry. They do **not** establish that the interface looks polished in direct sunlight, is pleasant for a fishing day, or works well on an actual S22 or iPhone. No new motor-control or chart-coverage capability is implied here.

This document is the experience contract for future work. It supplements requirements in `01-product-and-experience.md`; actual pass/fail evidence belongs in `docs/test-results/`. Historical WP-01 and WP-04 reports remain unchanged.

## 2. Experience north star

PlotDeck should feel like a calm, precise marine instrument and a fast fishing notebook, not a dashboard of generic cards. The chart is the dominant canvas. The next useful action is obvious, the current source and freshness of information are legible, and uncertainty is never hidden by decorative confidence. At anchor, the app should make logging effortless; underway, it should minimize reading, taps, and unintended actions.

Design for three real contexts: **planning** (seated, detailed editing), **fishing** (wet/gloved hand, intermittent attention), and **review** (trip analysis and sharing). A screen may adapt density to context, but it may not silently change the meaning of an action or hide a motor warning.

The visual language is restrained: deep navy/charcoal, warm off-white, clear cyan/blue for selection, amber for caution and red only for failure or destructive action. Depth, hazards, route state, own ship, crew and recorded sonar each need separate shape/line/icon semantics as well as color. Decorative chart-like texture must never be mistaken for real coastline, depth or hazard data.

## 3. Navigation and visual hierarchy

- Retain the current five tabs (Chart, Trips, Library, Crew, Boat) while testing them. Trips and Library overlap; do not rename or rearrange them solely from a desk review. In usability sessions, test whether people find route creation, active-trip capture, past-trip review, crew publishing and device diagnostics without coaching. If discoverability fails, prototype a revised information architecture before changing routes.
- Chart is map-first. In a normal portrait state, the useful map viewport should occupy at least half the available height on an S22-sized screen; measure this on the rendered device after safe areas, tabs and status. A missing-chart notice must remain explicit but compact and should open a details sheet rather than occupy a large permanent panel. This is a **target to verify**, not a claim that the current screen meets it.
- The persistent status rail shows build/simulation mode, position freshness and motor authority/active warning. Phone power, network and Bluetooth details remain one tap away in a labeled status sheet and may escalate into the rail when degraded. This supersedes the historical WP-01 requirement to display six chips in exactly two rows on every screen; retain the full accessible values and never hide a live motor fault, unconfirmed stop or simulated-mode label.
- Use one primary action per screen. On Chart this is context-dependent (enable position, inspect, mark, or finish draft); on Trips it is Mark catch during an active trip. Secondary actions live in a visible toolbar/sheet. No primary action is buried below a long explanation or repeated footer.
- Preserve one-tap, request-time catch capture. Show immediate saved feedback, then offer optional details. Do not turn a quick catch into a mandatory form.
- Every modal/sheet has an obvious dismissal path, restores map focus/scroll and draft state, and survives rotation without a hidden or duplicated action.

## 4. Component and visual-system contract

Current `PALETTES`, 48dp minimum targets, filled/outline tab states and contrast tests are a sound starting floor, not a finished visual system. Create a token/component pass before expanding feature screens:

| Element | Contract |
| --- | --- |
| Surfaces | Define canvas, map overlay, raised sheet, selected, disabled and scrim semantics for day and night. Avoid using identical generic card treatments for every information level. |
| Typography | Define display, title, body, data, label and microcopy roles with scalable sizes and line heights. Use monospace only for coordinates, measurements and short status values; never make long narrative text tiny to fit. |
| Actions | Primary filled, secondary outlined/text, destructive, unavailable and in-progress states. Pressed/loading/success/failure feedback is visible and announced. Disabled actions state why and whether recovery is possible. |
| Map symbols | Distinct own-ship, route draft, saved route, active leg, mark, catch, no-go, crew and stale-position symbols. Include a small legend and accessibility equivalents. Uncertainty/age is visible on selection. |
| Motion | Short, purposeful transitions that respect reduced-motion settings. No animated map movement on a stale fix; no motion that obscures warnings or delays stop/takeover. |
| Touch | At least 48dp Android / 44pt iOS target; aim larger for one-action catch and any qualified motor control. Critical controls must not rely on swipe or long-press alone. |
| System chrome | Safe-area, keyboard, bottom-tab and sheet layouts verified at portrait/landscape and large text. Status rail should not consume the chart by default. |

Token values must be proven in rendered screenshots rather than accepted because constants exist. Light/day mode is the high-glare priority; night mode must not sacrifice contrast or falsely imply a certified night-vision mode. Export/import previews, source labels and errors should use the same components as main screens.

## 5. Screen-level interaction contracts

### Chart and route building

Show a clearly labeled **plotting sheet** until a verified regional chart pack is installed. When a pack exists, show coverage/source/edition/update/depth unit/datum in one inspectable place and give a visible response to overzoom or missing objects. Tapping overlapping features opens a selection list, not a guessed selection. Map gestures must never be interpreted as motor commands.

Route planning has a persistent editing mode: current route name/revision/draft state, numbered waypoints, total and leg distance, undo/redo and a conspicuous Save review. Adding a point via map tap, own ship or typed coordinates produces an identical editable point. A route remains advisory/manual by default. Switching routes or screens cannot apply stale edits to another route; current regression tests remain mandatory. Pre-execution review, when later qualified, is a separate mode with visible frozen geometry and source quality.

### Trips and fishing log

During a trip, elapsed effort, catch count, current position quality and the Mark catch action lead. Move advanced statistics and repeated local-only prose behind details. After capture, display a compact confirmation with time/fix quality and an Add details action. A positionless catch is valid and explicitly marked. Ending a trip requires a reversible-feeling review of what will stop; it never deletes records.

### Crew, weather and devices

Crew's default is **receive-only / not publishing**. Show who sees what, exact/approximate/delayed precision, last update age and expiry in plain language before and during publication. Stale friend markers never animate or extrapolate. Weather cards show source, issue/valid time and offline age together; no-data and stale are distinct from calm/safe. Boat/Garmin presents a capability ledger (file exchange, instruments, recorded sonar, live imagery, motor) with independent `available`, `not connected`, `unsupported` or `untested` states; never a single vague “integrated” badge.

### Motor and voice

The current motor panel remains read-only until physical validation. Later, requested/written/acknowledged/observed states must be visually different. Unknown prop state is not a toggle-based stop. A qualified stop/takeover control stays reachable without scrolling or precision gesture and uses native ownership; unconfirmed stop remains prominent across navigation. Voice shows listening/processing/confirmation state and a visible cancel path. Critical actions do not depend on hearing TTS over wind or engine noise.

## 6. Quality gates, not adjectives

“Awesome” and “flawless” are goals, not test results. No slice is called polished or trial-ready until these gates have evidence:

1. **Visual review:** daylight and night screenshots of every primary state on a real S22 and a real iPhone (including empty, loading, stale, error, permission-denied, offline, draft, active trip and simulated motor states). Review hierarchy, alignment, clipping, contrast, icon ambiguity and map occlusion; log and fix findings. Emulator screenshots are supplemental.
2. **Task walkthroughs:** without coaching, test: create/save a three-point route, find it after restart, mark a catch during a trip, tell whether GPS/chart/weather is stale, export a selected GPX, and identify whether anything is sharing or can control the motor. Record wrong turns, taps and hesitation. Re-test every severity-1/2 failure after a fix.
3. **Accessibility:** test TalkBack and VoiceOver order/labels/actions; large text through 200% where OS allows; display zoom, portrait/landscape, reduced motion and one-handed reach. Meet at least 4.5:1 normal-text and 3:1 essential non-text contrast in day/night themes, with non-color state cues. Do not rely on nominal font constants alone.
4. **On-water context:** inspect the S22 in bright daylight and dusk, with a dry and a wet/gloved-hand proxy, while stationary and in a safe supervised boat setting. Measure missed taps and visibility. No on-water interaction test grants permission to actuate the motor.
5. **Reliability/feedback:** every save/import/export/share has an honest completion state and recovery path; loading never resembles a frozen app; interrupted permission/file/network flows preserve drafts. Test airplane mode, process death, orientation, background/foreground, low battery and stale data.
6. **Performance:** record cold start, map first usable frame, chart pan/frame drops, search, route edits, GPX import, memory and battery/thermal behavior on actual target phones. Document 02's initial numeric targets are provisional; retain or revise each after a measured baseline with a reason. Do not invent a “smooth” pass from emulator tests.

Android recommends 48dp touch targets, Apple 44pt, and WCAG 2.2 gives 4.5:1 normal-text contrast and 3:1 for essential non-text UI. These are floors, not a substitute for testing in glare or with accessibility services. Sources: [Android accessibility](https://developer.android.com/guide/topics/ui/accessibility/views/apps-views), [Apple hit targets](https://developer.apple.com/design/tips/), [WCAG 2.2](https://www.w3.org/TR/wcag/).

## 7. Retargeted execution order

**UX-0: design foundation (now).** Produce a screen inventory and real-device screenshot baseline; define tokens, component states and three high-fidelity flows (Chart/route, active trip/catch, status/Boat). Resolve status-rail density and chart viewport before adding weather/crew panels. Preserve the existing data model and route tests.

**UX-1: implement and measure.** Apply the design system to shared components and the three flows; test against current unit/regression suites, Android emulator and real S22. An iPhone smoke/visual pass is required before calling the design cross-platform. The first chart pack and WP-02/03 transport spikes can proceed in parallel; none is represented as passed by UX work.

**UX-2: feature-by-feature gate.** Weather, Crew, Garmin, Voice and Motor each get a state matrix, screen-reader review, failure recovery, day/night screenshots and task walkthrough before WP-13 integration. Any screen whose capability is absent gets an honest designed empty state, not a fake control.

No repository report is amended to say these gates passed until they have actually been run. No live motor or cloud feature is enabled by this design document.

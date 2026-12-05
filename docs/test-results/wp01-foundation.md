# WP-01 — native PlotDeck foundation (S22, motor disabled) — corrected report

Actual results only. Everything not executed is marked NOT RUN.

**This file replaces two earlier premature reports.** The first (initial WP-01 build)
claimed `COMMITTED` while the source was still uncommitted (preserved as WIP commit
`609e83e`), claimed screenshot inspection that never happened (the build model was
text-only and cannot read images), and listed S22 device results as "see below" with
nothing below. The second (WP-01R) claimed the emulator showed a five-tab bar on APK
`b50566…` while the real dump enumerated seven tabs (`boat/motor`, `boat/settings`
rendered as truncated path labels). Those claims are withdrawn. What follows is the
corrected state.

Report status: **WP-01D two-row status + focused-icon fix applied, verified on the emulator
and committed (see git history); S22 installed but locked and NOT re-installed with the
newest APK (all on-device tests NOT RUN); emulator runtime verified (text-only UI dumps);
visual review NOT RUN by this agent.**

## WP-01D slice (latest)

The WP-01D spec reproduced three design failures on APK `96c3e9…` at 360×780dp: a status
region with a verbose mode line plus FOUR chip rows (y293–y769px, label/value `fontSize:10`
— below the 12sp spec floor), five tabs whose selected state differed only by tint color,
and a review `Continue locally` button whose bottom edge sat off the safe viewport until
scrolled. All three were re-measured on the new build below.

Changes (all within the WP-01D allowlist): `StatusRegion.tsx` renders two explicitly
assigned chip rows (row 1 BUILD+MOTOR, row 2 POS/PHONE/NET/BT) at 12sp with no chip icons;
the verbose full-length status line is gone but the BUILD chip value is now explicit
(`PREVIEW-SIM`, or `DEV · LOCAL ONLY` / `LOCAL ONLY` in the other variants) and each chip's
`accessibilityLabel` keeps the full original label/value (the build chip's spoken text is
the whole `BUILD: … · MOTOR DISABLED` statement). `(tabs)/_layout.tsx` swaps each focused
tab to the FILLED Ionicon (e.g. `map` vs `map-outline`) and raises tab labels to 12sp.
`palette.ts` exports the 12sp constants and the tab glyph table (node-importable, so the
tests exercise real values, not source text). `review.tsx` and `Blocks.tsx` were NOT
changed — the status compaction alone brought the CTA inside the safe viewport.

### Gates (all run on the WP-01D build)

- `npm run typecheck`: exit 0. `npm test`: exit 0, **63 tests** (the 57 from WP-01N, with
  the status-chip-icon test replaced by a tab-glyph-pair test, plus 6 new: compact labels,
  full accessibility text, explicit build values per variant, two-row split ×2, 12sp
  constants, 48dp touch constant). The new tests were proven red against the old model and
  re-proven red against three seeded mutations (extra space in a label, `STATUS_FONT_SIZE`
  10, focused glyph = outline glyph).
- `npm run mobile:export`: exit 0 (`entry-*.hbc` 3.2 MB). `git diff --check`: clean.
- `APP_ENV=preview-sim ./gradlew assembleRelease`: exit 0. New APK:
  `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`, 109,527,788 bytes,
  **SHA-256 `904b84fb177c56817c0acbc3329687723b8add766d980eba6675ebdcf50be544`**.
  `aapt dump permissions` on it: only `INTERNET`, `READ_EXTERNAL_STORAGE`/`WRITE_EXTERNAL_STORAGE`
  (maxSdk 32), `SYSTEM_ALERT_WINDOW`, `VIBRATE` — still no BT/location/mic.
- Emulator (`emulator-5556`, Android 14 x86_64, 1080×2340 @ 480 dpi = 360×780dp, density 3.0;
  text-only `uiautomator` dumps, no screenshots, no image input):
  - Fresh `pm clear` cold start: banner `SIMULATED — NO MOTOR CONTROL` `[0,125][1080,269]`;
    status region in **exactly two chip rows** — row 1 at y281: BUILD chip
    `[48,281][431,343]` (`BUILD` `PREVIEW-SIM`), MOTOR chip `[443,281][937,343]`
    (`MOTOR` `NONE/UNVERIFIED`); row 2 at y355: POS `—` `[48,355][182,417]`, PHONE `100%`
    (measured battery) `[194,355][446,417]`, NET `unknown` `[458,355][720,417]`, BT `unknown`
    `[732,355][967,417]`. Six items, two y-levels, widest right edge 967px < the 1032px
    content edge — no clipping. Region height 136px (~45dp, was ~159dp).
  - Exactly **five clickable nodes** in the whole dump — the five tabs, each 216×144px =
    72×48dp (≥48dp target), labels Chart/Trips/Library/Crew/Boat. No 6th/7th tab.
  - **Non-color focus cue verified by glyph code**: the focused Chart tab's icon text node
    is `` = FILLED `map` (the Chart empty-state still shows `map-outline` ``),
    and after tapping Boat its tab node reads `, Boat` = FILLED `boat` (was outline
    `` while unfocused). The other unfocused tabs show outline glyphs
    (``, ``, ``, ``). Tab labels render at 12sp
    (`TAB_LABEL_FONT_SIZE` constant, asserted in `test/theme.test.ts`), status label/value
    at 12sp (`STATUS_FONT_SIZE`).
  - The two-row status region and banner persist unchanged on the Boat tab (same bounds).
  - Force-stop + relaunch → Review before tabs: `Continue locally` button at
    `[48,1878][1032,2022]` — fully visible **without scrolling**, bottom edge 246px above
    the safe-frame bottom at y2268 (system gesture inset 72px, from `dumpsys window`
    `nonDecorFrame=[0,125][1080,2268]`). Tapped at default font scale → the five tabs,
    no review text left. (On the pre-fix APK the same button measured `[48,2242][1032,2340]`
    with the bottom edge off the viewport.)
  - Font scale 1.4 (`settings put system font_scale 1.4`, restored to 1.0 afterwards):
    the status region reflows to four chip rows (y287/378/469/560) with **all six items'
    full text intact — no ellipsized text nodes and no chip crossing the 1032px content
    edge**; `Continue locally` moved below the fold, was reached with one scroll
    (`[48,2100][1032,2244]`), tapped successfully → five tabs. Chart scroll behavior was
    not touched (the earlier "clipped data card" claim was refuted and stays refuted).
  - The `POSITION AGE —` dash and monospace measured values are unchanged by design; no
    `n/a` was invented.

## Build identity

| Item | Value |
| --- | --- |
| App id (preview-sim / preview-live) | `app.plotdeck.mobile` |
| App id (development) | `app.plotdeck.mobile.dev` |
| Version | 0.1.0 |
| Build profile tested | `preview-sim` (local Gradle, `APP_ENV=preview-sim`) |
| Expo / RN / router / sqlite set | expo 57.0.24, react-native 0.86.3, react 19.2.3, expo-router 57.0.22, expo-sqlite 57.0.3 |
| Motor transport / permission | none — no Bluetooth, location, microphone or socket code; the only motor surface is the read-only data module `src/motor/motorState.ts` |

## Runtime defects found in the corrected build (root causes, both reproduced first)

1. **Cold start showed "Unmatched Route / Page could not be found"** on the release APK
   (old hash `31d75751…beaf407`). Expo Router resolves a bare cold start (`plotdeck:///`)
   to `/`, and the app had no `app/index.tsx`; `Stack.initialRouteName` never got a
   chance to matter. Fixed by adding `app/index.tsx`, which redirects on the boot flow
   (`review` for an unclean prior session, Chart otherwise), with
   `initialRouteName="index"` in `_layout.tsx` and the review screen's Continue action
   navigating to `/(tabs)/chart` (not `/`, which would re-enter the root redirect and
   bounce back, since the boot flow stays `review` for the whole process).
2. **First launch on a fresh database crashed** — `FATAL: TypeError: Cannot read property
   'open' of null` in `AppProvider`, reproduced on the first corrected APK
   (`15fb8e82…3aa93fca`). expo-sqlite's `getFirstSync` returns `null` for "no row"; the
   adapter cast it `as Row | undefined` (a lie), and `SessionRepo.getLast()` guards only
   `=== undefined`, so the very first boot read `null['open']` and died. Green tests
   missed it because the test driver (better-sqlite3) really does return `undefined`.
   This also explains the original operator run: their first launch crashed, the
   relaunch found the `markOpened` row and rendered the Unmatched Route screen.
   Fixed by mapping `null → undefined` in the `expoSqlite.ts` `get` adapter (driver
   contract honored for every caller).

3. **The bottom bar rendered SEVEN tabs, two of them raw route paths** on the second
   corrected APK (`b50566…`, below). The prior report claimed "five tabs" — that was
   false, withdrawn below. The real `uiautomator dump` on a fresh Android 14 emulator
   (1080×2340 @ 480 dpi) enumerated `Chart Trips Library Crew Boat boat/motor
   boat/settings`: the two detail screens were files under `app/(tabs)/boat/`, and
   Expo Router auto-registers every route file inside the tabs group as a bottom-bar
   destination — the five explicit `Tabs.Screen` declarations in the layout do not
   suppress them. The root layout's `Stack.Screen name="boat/settings"` /
   `name="boat/motor"` declarations matched no file and were dead entries. A green
   typecheck, 54-test suite and Gradle build all missed it because nothing asserted
   the route tree. Fixed by moving `motor.tsx` and `settings.tsx` out of the tabs
   group to `app/boat/` (root-stack detail routes, back returns to the Boat tab),
   fixing their relative imports, and adding `test/routes.test.ts` (see gates) that
   enumerates the auto-registered routes under `(tabs)` and fails on the seven-tab
   artifact — proven red before the fix, green after. A suspected bottom-content
   clipping on Chart was REFUTED by scrolling and was NOT "fixed"; the full-bleed
   simulation banner is untouched.

## Gate results

### 1. `npm run typecheck` + `npm test` + `git diff --check`

- `npm run typecheck` (tsc --noEmit, strict): exit 0.
- `npm test` (vitest, 10 files): exit 0, **57 tests passed** — the original 50, plus 4
  root-route tests (`test/rootroute.test.ts`) and 3 new tab-manifest tests
  (`test/routes.test.ts`).
- New regression coverage (route manifest): enumerates every route file under
  `app/(tabs)` — the router's real input, so auto-registered files count even when the
  layout declares five `Tabs.Screen`s — and asserts the tab set is exactly
  boat/chart/crew/library/trips with the declared order Chart/Trips/Library/Crew/Boat,
  plus that `app/boat/motor.tsx` and `app/boat/settings.tsx` exist as root-stack routes.
  **Proven red** against the pre-fix artifact (enumerated `boat`, `boat/motor`,
  `boat/settings`, `chart`, … — exactly the seven-tab defect), then green after the move.
- Root-route regression coverage (WP-01R, unchanged): root-route file exists (fails on
  the previous no-index artifact); first-run destination is `/(tabs)/chart`;
  unclean-restart destination is `/review`; the two destinations are distinct.
  Destinations are tested through the `rootDestination(decideBootFlow(...))`
  callables, not source text.
- `git diff --check`: clean (trailing blank line at EOF removed from
  `apps/mobile/src/ui/Blocks.tsx`; the file still ends with exactly one newline).

### 2. `npx expo export --platform android`

Exit 0. Bundle exported to `apps/mobile/dist/` (gitignored): `entry-*.hbc` 3.2 MB.

### 3. Local Gradle release APK

- `APP_ENV=preview-sim ./gradlew assembleRelease` in `apps/mobile/android`: exit 0
  (JDK 17, Gradle 9.3.1). No remote EAS build.
- Final APK (superseded by the WP-01D build above): `96c3e9da…a175969`
  (WP-01N five-tab fix; the route move is visible in the bundle string table:
  `./boat/motor.tsx`, `./boat/settings.tsx` at root, no `(tabs)/boat/` paths).
  Current final APK is `904b84fb…cf50be544` (WP-01D), see the WP-01D section.
- Superseded: `b50566…` (seven-tab defect 3), `15fb8e82…` (crashed on first launch,
  defect 2) and the original `31d75751…` (no root route).

### 4. Emulator runtime test (executed — text-only `uiautomator dump`, no screenshots)

Android 14 x86_64 emulator (`emulator-5556`) configured at the S22's 1080×2340 @ 480 dpi
(360×780 dp). All observations below are text nodes from `uiautomator dump`; this agent
cannot and did not read any image. `adb shell am start -n app.plotdeck.mobile/.MainActivity`
in every step; no Metro involved (release bundle). Fresh DB via `pm clear` before the cold
start. The prior report's cold-start row claimed a five-tab bar on APK `b50566…`; that
was false (defect 3) and the row is corrected below with the seven-tab reality and the
post-fix re-run on `96c3e9…`.

**This table records the WP-01N run on `96c3e9…` and is kept as history; the WP-01D
section above supersedes its status-region, tab-icon and review-button geometry with the
measurements from `904b84…`.** In particular the four chip rows, the `fontSize:10` chips
and the color-only tab cue on `96c3e9…` are the defects WP-01D fixed.

On the pre-fix APK `b50566…`, the dump enumerated SEVEN bottom destinations
(`Chart Trips Library Crew Boat boat/motor boat/settings`, the last two truncated route
paths) — reproduced before any fix was written. After the fix, on `96c3e9…`:

| Step | Result |
| --- | --- |
| Install final APK, `pm clear` (fresh DB), cold start | App focused; PlotDeck shell, no Unmatched Route: persistent banner `SIMULATED — NO MOTOR CONTROL`, status region (`BUILD SIM`, `POSITION AGE —`, `MOTOR AUTHORITY NONE/UNVERIFIED`, `NETWORK unknown`, `BLUETOOTH unknown`, `PHONE POWER 100%`), Chart content. **Exactly five clickable tab nodes, in the order Chart / Trips / Library / Crew / Boat; no `boat/motor`, no `boat/settings`, no ellipsized path label. Zero FATAL exceptions in logcat.** |
| Tap Boat tab | Boat screen renders (boat name `unknown`, units `nm · ft · kn`, `Motor authority`/`Prop state` panel); five-tab bar persists. |
| Tap `Boat settings` | Detail renders full-screen (`Boat settings`, `Save boat name`, unit pickers); banner persists; **no tab bar on the detail route**. Back returns to the Boat tab with the five-tab bar — not a blank or unmatched route. |
| Tap `Motor panel (read-only)` | Detail renders (`Motor panel — read only`, `PROP STATE`, `Motor authority`, `Transport: none`); banner persists. Back returns to the Boat tab. |
| Force-stop + relaunch | **Review before tabs**: `Local review — starting disarmed`, boat name `unknown`, units `nm · ft · kn`, `Motor authority NONE/UNVERIFIED`, `Prop state UNKNOWN`, single `Continue locally` button. Banner still present. |
| Tap `Continue locally` (emulator only, coordinates from the text dump) | Chart tab content with the five-tab bar (same five, same order); banner persists; no `Local review` text left — no redirect loop, no Unmatched Route. This is the only observed path from review to tabs. |

### 5. Manifest / package permission check (re-verified on the final APK)

The manifest was not touched in the WP-01N or WP-01D slices (no `android/` or
app-config change), so it is identical to the aapt finding on `b50566…`:
only `INTERNET`, `READ_EXTERNAL_STORAGE` (maxSdk 32), `WRITE_EXTERNAL_STORAGE`
(maxSdk 32), `SYSTEM_ALERT_WINDOW`, `VIBRATE` (RN/Expo template defaults). Re-verified
on the installed `96c3e9…` APK via `dumpsys package` on the API 34 emulator: requested
permissions are exactly `INTERNET`, `SYSTEM_ALERT_WINDOW`, `VIBRATE` (the maxSdk-32
storage permissions do not apply above SDK 32). Re-verified again on the WP-01D APK
`904b84fb…` with `aapt dump permissions` (same list, see the WP-01D section).
**No** `BLUETOOTH_*`, `BLUETOOTH_CONNECT`, `ACCESS_FINE_LOCATION`,
`ACCESS_COARSE_LOCATION`, or `RECORD_AUDIO`.

## S22 (owner's device) — installed but locked: NOT RUN

`app.plotdeck.mobile` is installed on the S22 (Wi-Fi ADB `192.168.68.51:33011`, serial
`<S22-serial>`). The device is securely locked per the operator's instruction; no PIN,
passcode, pattern, credential or fingerprint bypass was attempted, and no airplane-mode
toggle or other actuation was performed. No ADB command was issued to the S22 during the
WP-01N or WP-01D slices (all runtime checks ran on `emulator-5556` only). The installed
package has NOT been confirmed to match any specific APK and predates the five-tab fix;
it is NOT the newest build `904b84fb…` (WP-01D). **All S22 UI, persistence, landscape
and airplane-mode tests are NOT RUN** until the owner unlocks. No claim is made about S22
runtime behavior.

## NOT RUN (honest gaps)

- **S22 on-device tests**: NOT RUN (locked, see above).
- **Visual/image review of screenshots**: NOT RUN by this agent — it is a text-only
  model and cannot read images. The prior report's claim of vision-reviewed screenshots
  was false. The independent operator is expected to capture screenshots and have them
  reviewed with a vision-capable tool; the text-hierarchy observations above are the
  substitute evidence this agent can honestly provide.
- **iPhone install/screenshot/restart**: NOT RUN — no iPhone, no signing path.
- **iOS export**: NOT RUN.
- **Remote EAS build / submission**: NOT attempted (no remote publication, no cost).
- **Tablet/desktop 1440px preview**: NOT RUN (no tablet attached).
- **Motor transport of any kind**: intentionally absent; nothing to run.
- **Font-scale 1.4× on device**: NOT RUN on the S22 (locked); exercised on the emulator
  in the WP-01D slice (see above: no truncated safety text, CTA reachable with scroll).

## Changes made in the WP-01N five-tab correction, and WP-01R scope recap

WP-01N changes (this slice), all within the remediation allowlist:

- `apps/mobile/app/(tabs)/boat/motor.tsx` → `apps/mobile/app/boat/motor.tsx` (moved) —
  read-only motor panel becomes a root-stack detail route instead of an auto-registered
  seventh tab; relative imports fixed to `../../src`.
- `apps/mobile/app/(tabs)/boat/settings.tsx` → `apps/mobile/app/boat/settings.tsx`
  (moved) — same, for Boat settings.
- `apps/mobile/test/routes.test.ts` (new) — tab-manifest regression tests described under
  the gates; proven red against the seven-tab artifact, green after the move.
- `docs/test-results/wp01-foundation.md` — this corrected report (withdraws the false
  "five tabs" claim on `b50566…`).

No layout, tab, screen-content, persistence, palette, permission or motor-surface code
was changed: `(tabs)/_layout.tsx` and `app/_layout.tsx` already declared the right tree
(the root Stack's `boat/settings`/`boat/motor` declarations now match real files instead
of being dead entries), and Boat's existing buttons already push `/boat/settings` and
`/boat/motor`, which now resolve to the root-stack routes.

WP-01R changes (prior slice), within its allowlist unless flagged:

- `apps/mobile/app/index.tsx` (new) — root route; redirects on the boot flow.
- `apps/mobile/app/_layout.tsx` — `initialRouteName="index"`; declares the index screen.
- `apps/mobile/app/review.tsx` — Continue navigates to `/(tabs)/chart` instead of `/`.
- `apps/mobile/test/rootroute.test.ts` (new) — root-route regression tests.
- `apps/mobile/src/ui/Blocks.tsx` — trailing blank line at EOF removed only.
- Outside the allowlist, flagged per the spec's escape clause:
  `apps/mobile/src/bootflow.ts` (added `rootDestination(flow)`, a 4-line pure mapping —
  `app/index.tsx` cannot be imported by node-environment vitest) and
  `apps/mobile/src/db/expoSqlite.ts` (mapped `getFirstSync`'s `null` to the driver
  contract's `undefined`, defect 2, fixed once at the shared adapter).

No tabs, persistence semantics, palette, native permissions or motor surface were
changed. `apps/mobile/android/`, `dist/`, APKs and `node_modules/` remain gitignored and
uncommitted.

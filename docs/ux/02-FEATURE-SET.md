# 02 — Feature set

Answers hard question **E**. IDs are from `00-CANON.md` §6. "Req" lists requirement IDs from
`docs/build/01-product-and-experience.md` §3; "Stream" is the work stream A–H of
`docs/build/09-full-feature-implementation.md` §3. Paths starting `app/`, `src/`, `test/` are relative
to `apps/mobile/`. Report names without a path are in `docs/test-results/`.

A feature ID of this set always carries the `F-` prefix. `FND-01` is a requirement; `F-FND-01` is a feature.

## 1. Feature register

### Foundation — family FND, stream A

| ID | Feature | Req | User value |
|---|---|---|---|
| F-FND-01 | Local-only launch | FND-01 | Open the app on the dock with no signal and no account and reach the chart |
| F-FND-02 | Restart review | FND-05 | After any restart, see what was saved and that nothing resumed by itself |
| F-FND-03 | Status rail and status sheet | FND-01, FND-06 | Know mode, position age and motor authority from every screen in one glance |
| F-FND-04 | Simulated banner and build-mode labels | FND-01 | Never mistake a simulated build for a live one |
| F-FND-05 | Day and night palettes | FND-03 | Read the screen in glare and at dusk |
| F-FND-06 | Density modes | FND-03, FND-07 | Larger targets and less text when hands are wet or the boat is moving |
| F-FND-07 | Boat profile and units | FND-04 | Distances, depths and speeds in the units the user thinks in; real hull numbers for clearance |

### Charts — family MAP, stream B

| ID | Feature | Req | User value |
|---|---|---|---|
| F-MAP-01 | Plotting sheet | MAP-03 | Plot marks, routes and position before any chart pack exists, with no false coastline |
| F-MAP-02 | Chart pack install, verify, activate, roll back | MAP-04 | Carry a verified regional chart offline and go back if an update is bad |
| F-MAP-03 | Chart rendering and layer control | MAP-01, MAP-02 | See depth areas, soundings, aids and hazards, and hide what clutters |
| F-MAP-04 | Feature inspection and overlap list | MAP-01, MAP-02 | Tap anything charted and read its attributes and source; choose among overlapping objects |
| F-MAP-05 | Chart search | MAP-01 | Find a named light, wreck or inlet without panning |
| F-MAP-06 | Own-ship, orientation and recenter | MAP-05 | See where the boat is, how old that knowledge is, and which way is up |
| F-MAP-07 | Measure, range rings, coordinate entry | MAP-06 | Answer "how far, which bearing" and type a position someone read out |
| F-MAP-08 | Corridor screening | MAP-07, MAP-08 | Learn which legs cross charted shallow water and which could not be checked |
| F-MAP-09 | Legend and map symbology | FND-02, 07 §4 | Tell own-ship, route, draft, mark, catch, no-go and crew apart without relying on colour |
| F-MAP-10 | Coverage, scale and overzoom disclosure | MAP-03 | Know when the map is showing more zoom than the source supports or nothing at all |

### Routes and tracks — family RTE, streams B and H

| ID | Feature | Req | User value |
|---|---|---|---|
| F-RTE-01 | Route drafts and editor | RTE-01 | Build a multi-stop route by tap, coordinate or own-ship, with undo |
| F-RTE-02 | Saved revisions | RTE-01, RTE-03 | A saved route never changes underneath a trip; edits make a new revision |
| F-RTE-03 | Advisory guidance | RTE-04, RTE-07 | Next point, distance, bearing and cross-track while steering by hand |
| F-RTE-04 | Track recording | RTE-05 | A record of where the boat actually went during a trip |
| F-RTE-05 | GPX import with review | RTE-06 | Bring in waypoints, routes and tracks and see exactly what is kept and lost |
| F-RTE-06 | GPX export | RTE-06 | Hand selected items to a plotter or another app |
| F-RTE-07 | Leg modes and pre-start review | RTE-02, RTE-03 | Declare which legs are manual and review the joining leg before starting |
| F-RTE-08 | Supervised route execution | RTE-02, MTR-08 | The motor follows a short reviewed route under supervision |

### Motor — family MTR, stream H

| ID | Feature | Req | User value |
|---|---|---|---|
| F-MTR-01 | Motor panel and capability ledger | MTR-01, MTR-04 | One place that says truthfully what the app can and cannot do with the motor |
| F-MTR-02 | Android link diagnostics | MTR-01, MTR-07 | Inspect the bonded motor and its incoming stream without commanding it |
| F-MTR-03 | Session handshake probe | MTR-01 | Prove the session opens; a developer and test-session tool |
| F-MTR-04 | iPhone capability inspection | MTR-01 | Learn in plain words whether this iPhone can reach the motor at all |
| F-MTR-05 | Capture replay table | MTR-02 | Audit evidence for the eight button identities |
| F-MTR-06 | Stop and takeover | MTR-05, MTR-06 | Stop the prop from the phone when that is proven; otherwise clear takeover instructions |
| F-MTR-07 | Manual button control | MTR-02, MTR-03 | Steer and change speed from the phone, one proven button at a time |
| F-MTR-08 | Motor-own hold modes | MTR-03 | Engage the motor's own anchor and heading functions and see that they engaged |
| F-MTR-09 | Motor dock | 01 §2 | Keep motor state and stop reachable from every screen, the chart included |

### Fishing library — family FSH, stream B

| ID | Feature | Req | User value |
|---|---|---|---|
| F-FSH-01 | Trips and effort | FSH-01 | Effort time and catch rate that include the hours with no fish |
| F-FSH-02 | One-tap catch capture | FSH-02 | Log a fish in one tap with wet hands; details later |
| F-FSH-03 | Catch details and photos | FSH-02, FSH-03 | Species, size, bait and a private photo attached to the original time and place |
| F-FSH-04 | Marks | FSH-04 | Spots, structure, bait and no-go notes with their position source |
| F-FSH-05 | Library search, filters and restore | FSH-04, FSH-06 | Find anything offline and undo a deletion |
| F-FSH-06 | Trip replay | FSH-05 | Watch a past trip in time order with its catches |
| F-FSH-07 | Return to a spot | FSH-04 | Distance and bearing back to a saved mark, then advice to reach it |
| F-FSH-08 | Share-safe export | FSH-03, FSH-06, CRE-05 | Send a catch or photo knowing exactly which fields and location data go with it |

### Weather — family WEA, stream C

| ID | Feature | Req | User value |
|---|---|---|---|
| F-WEA-01 | Coastal conditions | WEA-01, WEA-02 | Zone forecast, wind and waves, tides and currents with their source and age |
| F-WEA-02 | Station picker | WEA-03 | Tides and currents for the station nearest where the user fishes |
| F-WEA-03 | Alert lifecycle | WEA-05 | Active, cancelled and expired alerts kept apart; no response is not an all-clear |
| F-WEA-04 | Chart weather sheet | 01 §2, WEA-04 | A glance at conditions without leaving the chart |
| F-WEA-05 | Departure-window comparison | WEA-06 | Compare candidate departure times against the user's own limits |

### Voice — family VOC, stream D

| ID | Feature | Req | User value |
|---|---|---|---|
| F-VOC-01 | Typed local commands | VOC-02, VOC-04, VOC-05 | The same three commands by keyboard when speech is unavailable |
| F-VOC-02 | On-device push-to-talk | VOC-01, VOC-05 | Say "mark catch" instead of unlocking a wet phone |
| F-VOC-03 | Spoken confirmations | VOC-06 | Hear that the catch was saved without looking |
| F-VOC-04 | Motion voice intents | VOC-03 | Spoken motor requests under the same authority gate as touch |

### Power — family PWR, stream E

| ID | Feature | Req | User value |
|---|---|---|---|
| F-PWR-01 | Phone power and runtime range | PWR-01 | An honest range for how long the phone lasts at the present drain |
| F-PWR-02 | Reserve alert and conserve behaviour | PWR-02 | A warning before the phone that holds the chart goes flat |
| F-PWR-03 | Boat battery banks | PWR-03, PWR-04 | Trolling, house and start bank readings when a real monitor exists |

### Crew — family CRE, stream F

| ID | Feature | Req | User value |
|---|---|---|---|
| F-CRE-01 | Crew session membership | CRE-01 | Join a private session by invitation; joining publishes nothing |
| F-CRE-02 | Publishing consent | CRE-02, CRE-05 | Choose audience, categories and exact, approximate or delayed position, and stop at any time |
| F-CRE-03 | Live boat markers | CRE-03, CRE-06 | See friends' boats with the age of each sample |
| F-CRE-04 | Selected shares, check-ins, rendezvous | CRE-04, CRE-07 | Send one mark, catch or route snapshot and see whether it arrived |
| F-CRE-05 | Crew on the chart | CRE-03 | Friends' markers drawn on the map, stale ones visibly stale |

### Devices — family DEV, stream G

| ID | Feature | Req | User value |
|---|---|---|---|
| F-DEV-01 | Garmin capability ledger | DEV-01, DEV-06 | Each Garmin capability listed separately with its real status |
| F-DEV-02 | Direct Wi-Fi discovery probe | DEV-01 | Learn what the plotter actually exposes to the phone |
| F-DEV-03 | GPX exchange and round trip | DEV-02 | Move a waypoint, route or track to the plotter and check it came back unchanged |
| F-DEV-04 | Instrument sources | DEV-03 | A read-only place for real instrument feeds when one exists |
| F-DEV-05 | Recorded sonar replay | DEV-04 | Review an imported recording with its provenance |
| F-DEV-06 | Live sonar | DEV-05 | Live imagery, only if a real stream is found and measured |

### Operations — family OPS, stream A

| ID | Feature | Req | User value |
|---|---|---|---|
| F-OPS-01 | Local backup and restore | OPS-01, FSH-06 | One private file holding everything, and a previewed restore |
| F-OPS-02 | Sync outbox review | OPS-01 | See what failed to send and decide what to do with it |
| F-OPS-03 | Diagnostic export | OPS-04 | A private bundle for troubleshooting with no exact locations or audio |

## 2. Readiness by feature

Classes are the six from `00-CANON.md` §5. "Evidence" is a file or report opened while writing this
set. `IMPLEMENTED-UNVERIFIED` means the code path exists and no rendered S22 or iPhone gate from
`docs/build/07` §6 has been recorded for it. A class describes the feature as a user would meet it,
not the quality of its unit tests.

| ID | Class | Evidence | What stands between this and done |
|---|---|---|---|
| F-FND-01 | IMPLEMENTED-UNVERIFIED | `src/bootflow.ts:8-10`; `app/index.tsx:13`; `wp13-s22-real-device-2026-09-29.md` (S22 install and launch RUN) | iPhone launch NOT RUN; designed first-run notice |
| F-FND-02 | IMPLEMENTED-UNVERIFIED | `app/review.tsx:16-40` | Shown on every relaunch (`src/bootflow.ts:12-20`); decision D6 |
| F-FND-03 | PARTIAL | `src/ui/StatusRegion.tsx:19-70`; `src/status/statusModel.ts:101-131` | No escalation; network and Bluetooth are literal `unknown` (`statusModel.ts:111-112`); no publishing indicator |
| F-FND-04 | IMPLEMENTED-UNVERIFIED | `src/buildmode.ts:16-40`; `src/ui/Banner.tsx:7-18`; `test/buildmode.test.ts:19,34` | Rendered check at 200% font scale NOT RUN |
| F-FND-05 | IMPLEMENTED-UNVERIFIED | `src/theme/palette.ts:20-46`; `app/boat/settings.tsx:104-117`; `wp-a11y-2026-09-28.md` (measured ratios) | Daylight and dusk screenshots on a device NOT RUN |
| F-FND-06 | NOT BUILT | `grep -rn -i "fishing mode\|density" apps/mobile/app apps/mobile/src` returns nothing; one `large` prop at `app/(tabs)/trips.tsx:63,134` | Whole feature; decision D7 for the underway rule |
| F-FND-07 | PARTIAL | `app/boat/settings.tsx:56-102`; `app/(tabs)/boat.tsx:32-35` | Hull and air draft fixed `unknown`; decision D10 |
| F-MAP-01 | IMPLEMENTED-UNVERIFIED | `app/(tabs)/chart.tsx:257,385-388` | Viewport share unmeasured (G1) |
| F-MAP-02 | IMPLEMENTED-UNVERIFIED | `app/chart/packs.tsx:48-154`; `README.md` WP-04b row | On-phone pack install NOT RUN |
| F-MAP-03 | IMPLEMENTED-UNVERIFIED | `app/(tabs)/chart.tsx:257,457-464,616-649` | Render with a real pack on a device NOT RUN |
| F-MAP-04 | IMPLEMENTED-UNVERIFIED | `app/(tabs)/chart.tsx:580-614,825-876`; `app/chart/feature/[fid].tsx:28-72` | Lists cap at five objects and four items (`chart.tsx:594,853`) with "zoom in" as the only recourse |
| F-MAP-05 | IMPLEMENTED-UNVERIFIED | `app/chart/search.tsx:14-45` | Device search timing NOT RUN |
| F-MAP-06 | PARTIAL | `app/(tabs)/chart.tsx:148-153,372-379,414-431`; `src/chartControls.ts:80-91` | No stale or expired own-ship symbol (G2); no accuracy ring; only course over ground, no heading |
| F-MAP-07 | IMPLEMENTED-UNVERIFIED | `app/(tabs)/chart.tsx:651-808` | Keyboard and landscape behaviour on a device NOT RUN |
| F-MAP-08 | IMPLEMENTED-UNVERIFIED | `app/chart/clearance.tsx:28-90` | Uses a typed clearance, not the boat's draft (which is `unknown`) |
| F-MAP-09 | PARTIAL | `app/(tabs)/chart.tsx:306-379` (lines by width and colour, points by radius and colour) | No legend; catch and route point share colour; no dashed lines possible (`CLAUDE.md` gotcha) |
| F-MAP-10 | PARTIAL | `app/(tabs)/chart.tsx:269,294-303,391-397,584-588` | No overzoom disclosure (G3) |
| F-RTE-01 | IMPLEMENTED-UNVERIFIED | `app/route/[id].tsx:80-98,170-265`; `README.md` WP-13 row (three-point route on the S22) | Reorder is by up and down buttons only |
| F-RTE-02 | IMPLEMENTED-UNVERIFIED | `app/route/[id].tsx:100-108,148`; `README.md` WP-13 row (immutability INCONCLUSIVE on device) | Device confirmation of revision immutability |
| F-RTE-03 | PARTIAL | `app/route/guidance/[id].tsx:37-46,98-125` | No map; session ends on leaving the screen (G16) |
| F-RTE-04 | IMPLEMENTED-UNVERIFIED | `src/state/Position.tsx:134-152` | Foreground only by design; no rail cue that recording is active |
| F-RTE-05 | IMPLEMENTED-UNVERIFIED | `app/import.tsx:38-58,75-131` | Device file-picker behaviour NOT RUN |
| F-RTE-06 | IMPLEMENTED-UNVERIFIED | `app/(tabs)/library.tsx:99-120`; `app/route/[id].tsx:278-291` | Export-all has no selection step and no share preview |
| F-RTE-07 | PARTIAL | `app/route/guidance/[id].tsx:90-103` (pre-start panel) | No leg mode exists in the editor (`app/route/[id].tsx:231-264`) |
| F-RTE-08 | BLOCKED ON HARDWARE | `README.md` WP-10 row (engine simulator-tested, live execution unavailable); `docs/build/13` §4 WP-08 | Every earlier motor stage |
| F-MTR-01 | READ-ONLY | `app/boat/motor.tsx:153-166,299-309` | Entry label and transport note contradict F-MTR-03 on the same screen (G9) |
| F-MTR-02 | READ-ONLY | `app/boat/motor.tsx:173-243`; `README.md` WP-02 row (S22 session, 0 bytes received) | Lives on the same scroll as a transmitting control |
| F-MTR-03 | IMPLEMENTED-UNVERIFIED | `app/boat/motor.tsx:96-143,245-276`; `wp05c-live-motor-run-2026-10-05.md` (one recorded hardware run) | It transmits; it is not a control transport; labels say read-only; decision D1 |
| F-MTR-04 | FIXTURE-ONLY | `app/boat/motor.tsx:167-172`; `src/ui/IphoneCapabilityPanel.tsx:8-30`; `README.md` WP-03 row | Swift compile and iPhone run NOT RUN |
| F-MTR-05 | READ-ONLY | `app/boat/motor.tsx:279-298`; `src/motor/motorState.ts:16-73` | Belongs with diagnostics, not with boat functions |
| F-MTR-06 | BLOCKED ON HARDWARE | `src/motor/motorState.ts:75-76`; `wp06c-off-frame-hunt-2026-10-05.md`; `wp06b-prop-state-2026-10-05.md` | No separate off frame; prop state not found in telemetry; `docs/build/13` §7 owner authorisations |
| F-MTR-07 | BLOCKED ON HARDWARE | `wp06a-encoder-2026-10-05.md` (offline encoder only); `docs/build/13` §4 WP-06d | F-MTR-06 |
| F-MTR-08 | BLOCKED ON HARDWARE | `docs/build/13` §4 WP-07 | F-MTR-07; what `heading_n` does is unestablished |
| F-MTR-09 | NOT BUILT | no dock in `app/_layout.tsx` or `app/(tabs)/chart.tsx` | Has nothing truthful to show until F-MTR-06 |
| F-FSH-01 | IMPLEMENTED-UNVERIFIED | `app/(tabs)/trips.tsx:47-73,113-163` | Rendered active-trip review NOT RUN |
| F-FSH-02 | IMPLEMENTED-UNVERIFIED | `app/(tabs)/trips.tsx:85-97,134-140` | Only on Trips (G6); wet-hand proxy test NOT RUN |
| F-FSH-03 | IMPLEMENTED-UNVERIFIED | `app/catch/[id].tsx:56-70,86-177`; `README.md` WP-04 row (camera on phones NOT RUN) | Camera and gallery on a device |
| F-FSH-04 | IMPLEMENTED-UNVERIFIED | `app/mark/[id].tsx:53-85`; `app/(tabs)/chart.tsx:219-245` | Hand placement is long-press only |
| F-FSH-05 | IMPLEMENTED-UNVERIFIED | `app/(tabs)/library.tsx:33-97,125-190` | Dates are typed as text; actions sit below the list (G17) |
| F-FSH-06 | IMPLEMENTED-UNVERIFIED | `app/replay/[id].tsx:45-71,95-157` | Device replay NOT RUN |
| F-FSH-07 | PARTIAL | `app/mark/[id].tsx:58-62`; `app/(tabs)/chart.tsx:862-866` | Distance and bearing only; advice needs a saved route of two points (`app/route/guidance/[id].tsx:102`) |
| F-FSH-08 | PARTIAL | `app/catch/[id].tsx:69`; `app/(tabs)/crew.tsx:144`; `CLAUDE.md` (`stripExif` is the only share sanitizer) | No interface shares a catch photo; no share preview; decision D18 |
| F-WEA-01 | IMPLEMENTED-UNVERIFIED | `app/weather.tsx:110-203`; `README.md` WP-13 row (live fetch on the S22) | Comparison against source products NOT RUN |
| F-WEA-02 | IMPLEMENTED-UNVERIFIED | `app/weather.tsx:68-91,117-136` | — |
| F-WEA-03 | IMPLEMENTED-UNVERIFIED | `app/weather.tsx:166-175` | Alerts are not tested against own-ship or a route |
| F-WEA-04 | NOT BUILT | only entry is `app/(tabs)/boat.tsx:73` | Whole feature |
| F-WEA-05 | NOT BUILT | `README.md` WP-06 row ("overlays and departure window NOT BUILT") | Whole feature; see §6 |
| F-VOC-01 | IMPLEMENTED-UNVERIFIED | `app/command.tsx:150-196,212-225` | — |
| F-VOC-02 | IMPLEMENTED-UNVERIFIED | `app/command.tsx:75-117,203-210`; `README.md` WP-13 row (spoken voice NOT RUN) | Spoken test on a device |
| F-VOC-03 | IMPLEMENTED-UNVERIFIED | `app/command.tsx:119-148` | Audio behaviour on a device |
| F-VOC-04 | BLOCKED ON HARDWARE | `app/command.tsx:228` | F-MTR-06 and F-MTR-07 |
| F-PWR-01 | PARTIAL | `app/(tabs)/boat.tsx:17-27,81-93` | Samples are taken only while the Boat tab is mounted (`boat.tsx:21`); eight-hour run NOT RUN |
| F-PWR-02 | PARTIAL | `app/_layout.tsx:64-66`; `src/status/statusModel.ts:103-104` | Reserve shows as the word `LOW` inside the status sheet only; no conserve behaviour found |
| F-PWR-03 | BLOCKED ON HARDWARE | `src/power.ts:80-84`; `app/(tabs)/boat.tsx:92-97` | No transmitting battery monitor on the boat |
| F-CRE-01 | FIXTURE-ONLY | `app/(tabs)/crew.tsx:104-119` | Production identity; decision D12 |
| F-CRE-02 | FIXTURE-ONLY | `app/(tabs)/crew.tsx:120-141` | Same; no audience list is shown |
| F-CRE-03 | FIXTURE-ONLY | `app/(tabs)/crew.tsx:68-96,150-154,165` | Markers are text lines; 30 s publish timer |
| F-CRE-04 | FIXTURE-ONLY | `app/(tabs)/crew.tsx:142-149,155-163,167-171` | Latitude and longitude are typed by hand |
| F-CRE-05 | NOT BUILT | `app/(tabs)/chart.tsx` has no crew source | Whole feature |
| F-DEV-01 | IMPLEMENTED-UNVERIFIED | `app/boat/garmin.tsx:44-49`; `src/status/capability.ts:52-60` | Link-state column; decision D9 |
| F-DEV-02 | FIXTURE-ONLY | `app/boat/garmin.tsx:54-70`; `README.md` WP-11 row | Probe against the real plotter NOT RUN |
| F-DEV-03 | FIXTURE-ONLY | `app/boat/garmin.tsx:72-106`; `app/import.tsx:36,72-74` | Plotter round trip NOT RUN |
| F-DEV-04 | FIXTURE-ONLY | `app/boat/instruments.tsx:18-36` | No feed exists on this boat |
| F-DEV-05 | FIXTURE-ONLY | `app/boat/sonar.tsx:75-133`; `README.md` WP-12 row (all fixtures synthetic) | A real recording |
| F-DEV-06 | NOT BUILT | `app/boat/sonar-live.tsx:19-21` | A real stream endpoint; see §6 |
| F-OPS-01 | IMPLEMENTED-UNVERIFIED | `app/boat/settings.tsx:154-263`; `README.md` WP-04 row (offline restore on the S22 NOT RUN) | Restore on a device |
| F-OPS-02 | PARTIAL | `app/(tabs)/crew.tsx:173` | One sentence, no review interface |
| F-OPS-03 | NOT BUILT | none of the 27 screens offers it | Whole feature |

Totals, counted from the rows above with `awk` (command in `09-GATE.md`): IMPLEMENTED-UNVERIFIED 31 · PARTIAL 12 · FIXTURE-ONLY 9 · READ-ONLY 3 · NOT BUILT 7 · BLOCKED ON HARDWARE 6 = 68.
Nothing in this table is device-qualified for the gates in `docs/build/07` §6; `README.md` states that no iPhone build has run and that the owner has no iPhone.

## 3. Data and permission needs

A permission is requested only from the tap that needs it (rule R13). "Network" names what a feature
requires, not what the app knows: the app has no connectivity source today, and the status sheet's
network row is the literal `unknown` (`src/status/statusModel.ts:111`). Offline is therefore observed
only as a failed request with the age of the last good data (decision D14).

| Features | Local data read or written | OS permission and when | Network |
|---|---|---|---|
| F-FND-01, 02, 04, 05, 06 | settings and last-session rows | none | none |
| F-FND-03 | build mode, last fix, phone power state | none of its own | none |
| F-FND-07 | boat profile, units | none | none |
| F-MAP-01, 06, 07 | marks, routes, drafts, live track; the last fix | foreground location, on `Turn on position` (`app/(tabs)/chart.tsx:545`; `src/state/Position.tsx:94-98`) | none |
| F-MAP-02 | chart pack files and manifest | file picker; no storage permission prompt is coded | none: packs arrive as files (`app/chart/packs.tsx:164-168`) |
| F-MAP-03, 04, 05, 08, 10 | active chart pack style and feature index | none | none |
| F-MAP-09 | none | none | none |
| F-RTE-01, 02 | route drafts and revisions | none; own-ship points need foreground location | none |
| F-RTE-03 | a saved revision; fixes no older than 5 s and no worse than 25 m (`src/routeGuidance.ts:17-22`) | foreground location | none |
| F-RTE-04 | raw track fixes for the active trip | foreground location; no background permission is declared (`app.config.ts:58-62`) | none |
| F-RTE-05, 06 | GPX files in and out; library rows | file picker and share sheet | none |
| F-RTE-07, 08 | saved revision, session journal, motor observations | foreground location; Bluetooth | none |
| F-MTR-01, 05 | constants compiled into the app | none | none |
| F-MTR-02, 03 | bonded-device list, received bytes | Bluetooth, on `Inspect bonded devices` (`app/boat/motor.tsx:175-176`) | none; short-range radio only |
| F-MTR-04 | three capability checks | Bluetooth on iPhone, on tap | none |
| F-MTR-06 to 09 | motor observations, authority epoch | Bluetooth | none; never a server path (`docs/build/02` §2) |
| F-FSH-01, 02, 04, 05, 06, 07 | trips, catches, marks, tracks | foreground location for positions; every one of them works without it | none |
| F-FSH-03 | catch rows, private photo originals | camera on `Take photo`; the system picker for `Choose photo` (`app/catch/[id].tsx:55-62`) | none |
| F-FSH-08 | sanitized copies of photos and records | share sheet | none inside the app; the receiving app decides |
| F-WEA-01, 02, 03 | cached snapshot and station choice | none; a fix is optional for "nearest stations" (`app/weather.tsx:72`) | NWS and NOAA CO-OPS on `Refresh` only |
| F-WEA-04, 05 | the same cache | none | the same |
| F-VOC-01 | library writes after confirmation | none | none |
| F-VOC-02 | transcript text only; audio is not saved (`app/command.tsx:91`) | microphone and speech recognition, on `Listen for a command` (`app/command.tsx:103`) | none: on-device recognition is required (`app/command.tsx:112`) |
| F-VOC-03 | none | none | none |
| F-VOC-04 | authority epoch | microphone, Bluetooth | none |
| F-PWR-01, 02 | phone power samples in memory | none | none |
| F-PWR-03 | bank readings from a monitor | Bluetooth or a boat network, `UNKNOWN` until a monitor is chosen | none |
| F-CRE-01 to 05 | consent, markers, selected items, outbox | foreground location for publishing only | required; a development server today (`app/(tabs)/crew.tsx:15-18`) |
| F-DEV-01 | constants | none | none |
| F-DEV-02 | discovery observations | local network, on `Start discovery` (`app.config.ts:24`) | the plotter's own Wi-Fi only |
| F-DEV-03 | GPX files; an acknowledgement kept for the app session | file picker, share sheet | none |
| F-DEV-04, 05 | pasted or picked fixture data | file picker | none |
| F-DEV-06 | none today | `UNKNOWN` until a stream is found | `UNKNOWN` |
| F-OPS-01 | one backup archive of database, photos and settings | file picker, share sheet | none |
| F-OPS-02 | outbox rows | none | required to retry |
| F-OPS-03 | build, profile and source ages | share sheet | none |

Permissions the app declares and where: location while in use, microphone, speech recognition, camera, photos, local network (`app.config.ts:24,50-75`). No background location, no contacts, no notifications are declared in the lines read. The Android Bluetooth permissions are not in `app.config.ts` (`grep -n -i bluetooth apps/mobile/app.config.ts` returns nothing); they are declared by the diagnostics module (`modules/plotdeck-motor-diagnostics/android/src/main/AndroidManifest.xml:2-4`). The network-diagnostics module declares `ACCESS_NETWORK_STATE` (`modules/plotdeck-network-diagnostics/android/src/main/AndroidManifest.xml:3`), so a connectivity source is permitted on Android but no code feeds it to the status rail.

## 4. Safety class per feature

Classes from `00-CANON.md` §5: **M** moves the motor · **P** asserts a position · **D** asserts a depth · **L** local-only. A feature may hold more than one. The class decides what the interface owes the user.

| Class | What the interface owes | Features |
|---|---|---|
| **M** | Rules R9 and R10. Hidden or disabled-with-reason until its hardware gate is recorded. Target at least 72dp. Never reachable by swipe, long-press, voice alone, crew, weather or import. Always paired with visible motor authority and prop state | F-MTR-06, F-MTR-07, F-MTR-08, F-MTR-09, F-RTE-08, F-VOC-04 |
| **M-adjacent** (transmits, moves nothing) | Rule R11: the screen that holds it is not labelled read-only. Confirmation names the bytes and says there is no stop control | F-MTR-03 |
| **P** | Every position shows its source and, if it is a fix, its accuracy and age. A stale fix carries `STALE` and cannot be saved as a current GPS position without saying so. A hand-placed or typed position says so | F-MAP-06, F-MAP-07, F-RTE-01, F-RTE-03, F-RTE-04, F-FSH-02, F-FSH-04, F-FSH-06, F-FSH-07, F-CRE-03, F-CRE-04, F-CRE-05, F-VOC-02, F-DEV-05 |
| **D** | Every depth shows unit and sounding datum beside it. Charted depth, measured depth and any tide-adjusted figure are never merged (MAP-08). Where the datum is unknown the comparison is refused and the leg reads `unchecked`. No depth is drawn on the plotting sheet | F-MAP-03, F-MAP-04, F-MAP-05, F-MAP-08, F-MAP-10, F-DEV-05, F-DEV-06 |
| **L** | Says where the data lives. A destructive action is recoverable or states the exception before it runs | F-FND-01 to 07, F-MAP-01, F-MAP-02, F-MAP-09, F-RTE-02, F-RTE-05, F-RTE-06, F-RTE-07, F-MTR-01, F-MTR-02, F-MTR-04, F-MTR-05, F-FSH-01, F-FSH-03, F-FSH-05, F-FSH-08, F-WEA-01 to 05, F-VOC-01, F-VOC-03, F-PWR-01 to 03, F-CRE-01, F-CRE-02, F-DEV-01 to 04, F-OPS-01 to 03 |

Notes that change a design:

- F-RTE-07 is **L** while it only records a leg's declared mode. The moment a leg mode can start execution it becomes **M** and inherits everything in that row.
- F-FSH-08 and F-CRE-02 are **L** by motor standards and are the product's main privacy risk: a published position reveals a fishing spot (CRE-05). They carry rule R14 and R15.
- F-WEA features are **L** and carry one fixed sentence wherever a result is shown: no alert response is not an all-clear (already at `app/weather.tsx:139`).
- F-MAP-08 is **D** and advisory: its result words are fixed to `no charted shallow area crossed`, `crosses charted shallow water or land`, and `unchecked — no verified chart basis` (`app/chart/clearance.tsx:10`). It never says safe.

## 5. Staging

The stage-by-feature table at the end of this section is the authority for which feature sits in which stage; the lists under each stage name the main work. Order follows `docs/build/07` §7 and `docs/build/13` §4. A stage closes only on its exit evidence. No stage waits for a later one, and nothing in Stage 0–3 depends on the motor.

**Stage 0 — truth repairs.** No new capability. Removes the places where the present interface contradicts rules R5, R11, R15 or the 12sp floor.

| Work | Features | Gap |
|---|---|---|
| Motor panel entry label, transport note and handshake control tell one story; link diagnostics and capture replay move to screen 28 | F-MTR-01, F-MTR-02, F-MTR-03, F-MTR-05 | G9, decisions D1 and D3 |
| Own-ship symbol changes shape when stale and disappears when expired; `Mark spot` policy on a stale fix | F-MAP-06, F-FSH-04 | G2, decision D2 |
| `NOT AVAILABLE` chip at 12sp | F-MTR-01 | G12 |
| A visible back control on every stack screen | all stack screens | G7 |
| `SHARING` in the status rail while a position is being published | F-FND-03, F-CRE-02 | G8 |

Exit: updated unit tests, plus one emulator screenshot per changed state at 360×780dp, reported as emulator evidence.

**Stage 1 — UX-1, the three core flows.** Applies `03-DESIGN-SYSTEM.md` to shared components, then to Chart and route, active trip and catch, status and Boat.

Features: F-FND-03 (escalation, status sheet rows), F-FND-06 (`PLANNING` and `FISHING`), F-MAP-01, F-MAP-03, F-MAP-06, F-MAP-09, F-MAP-10 (pack strip, tool column, context bar, legend, overzoom line), F-RTE-01, F-RTE-02, F-FSH-01, F-FSH-02 (capture from Chart during a trip), F-MTR-01 (two-column ledger), F-FND-07, F-OPS-01; and the smaller Stage 1 items F-FND-01, F-FND-02, F-MAP-04, F-MAP-07, F-RTE-04, F-FSH-04, F-FSH-05, F-PWR-01 and F-PWR-02 (`PHONE LOW`).

Exit: the gates of `09-GATE.md` hard question H for every touched screen on the S22; the measured chart viewport share recorded; the six task walkthroughs of 07 §6 item 2.

**Stage 2 — UX-2, feature by feature.** Each gets its state matrix, screen-reader review, failure recovery and day and night screenshots before it is called implemented.

Order: F-WEA-04 → F-RTE-03 with a map and F-FSH-07 → F-FSH-08 with share preview → F-CRE-01 to 05 (still on the fixture, redesigned around who sees what) → F-VOC-01 to 03 entry from Chart → F-DEV-01 to 03 → F-OPS-02 → F-FND-06 `UNDERWAY` → F-PWR-02 conserve behaviour.

Exit per feature: its rows in `07-STATES-AND-COPY.md` rendered and screenshotted; its flow in `06-FLOWS.md` walked without coaching.

**Stage 3 — device qualification.** No new interface. Features whose only remaining work is device evidence sit here: F-FND-04, F-FND-05, F-MAP-02, F-MAP-05, F-RTE-05, F-FSH-03, F-MTR-04, and the second stage of F-DEV-02 and F-DEV-03. Chart pack installed on the S22; cold airplane-mode trip; eight-hour drain; plotter probe and round trip; spoken commands in wind; outdoor readability; iPhone only if decision D13 supplies a device.

**Stage 4 — hardware-gated motor.** Strictly in the order of `docs/build/13` §4, each behind the previous stage's recorded hardware gate:

1. Telemetry decode (WP-06b): the Motor panel gains observed rows. No control.
2. F-MTR-06 (WP-06c) with F-MTR-09, the dock that carries it: the first control that may look operative, and only if a stop is proven. If it is not proven the feature ships as takeover instructions and every later item stays disabled.
3. F-MTR-07 (WP-06d), one button at a time, each promoted on its own evidence.
4. F-MTR-08 (WP-07).
5. F-RTE-07 as class M, F-RTE-08, F-VOC-04 (WP-08).

Stage 4 has no date. `docs/build/13` §7 lists two owner authorisations that precede it; they are restated in `08-DECISIONS.md` under what this spec cannot decide.

**Stage by feature.** Every feature in the register has exactly one row. A feature with two stages is listed with both and what happens in each.

| ID | Stage | What that stage does to it |
|---|---|---|
| F-FND-01 | 1 | designed first-run notice on Chart |
| F-FND-02 | 1 | filled primary pinned to the footer; D6 |
| F-FND-03 | 0, then 1 | 0: `SHARING` in the rail. 1: escalation slot and the new status sheet rows |
| F-FND-04 | 3 | no design change; rendered check at 1.4× and 200% |
| F-FND-05 | 3 | no design change; daylight and dusk screenshots |
| F-FND-06 | 1, then 2 | 1: `PLANNING` and `FISHING`. 2: `UNDERWAY` (D7) |
| F-FND-07 | 1 | editable drafts (D10); density setting |
| F-MAP-01 | 1 | pack strip, viewport budget |
| F-MAP-02 | 3 | no design change; pack install on the S22 |
| F-MAP-03 | 1 | tool column; user layers in the layer panel |
| F-MAP-04 | 1 | one scrolling list, uncapped |
| F-MAP-05 | 3 | no design change; search timing on the S22 |
| F-MAP-06 | 0, then 1 | 0: stale and expired own-ship forms. 1: accuracy outline, recenter wording |
| F-MAP-07 | 1 | tools move into the context bar; tap equivalent for placing a mark |
| F-MAP-08 | 2 | clearance prefilled from the hull draft once D10 is taken |
| F-MAP-09 | 1 | circle-and-line symbol set and the legend |
| F-MAP-10 | 1 | overzoom line in the pack strip |
| F-RTE-01 | 1 | one primary action; drafting started from Chart |
| F-RTE-02 | 1 | no design change beyond the editor's footer |
| F-RTE-03 | 2 | map strip; review before start; end-session confirmation |
| F-RTE-04 | 1 | no new surface: the active-trip panel already shows the track-point count (`app/(tabs)/trips.tsx:126`); it stays visible in `FISHING` |
| F-RTE-05 | 3 | no design change; file picker on the S22 |
| F-RTE-06 | 2 | share preview before every export |
| F-RTE-07 | 2, then 4 | 2: review before start, as class L. 4: leg modes that can start execution, as class M |
| F-RTE-08 | 4 | after WP-08 |
| F-MTR-01 | 0, then 1 | 0: labels tell one story (D1); 12sp chip. 1: two-column ledger (D9) |
| F-MTR-02 | 0 | moves to screen 28 (D3) |
| F-MTR-03 | 0 | D1 |
| F-MTR-04 | 3 | needs an iPhone (D13) |
| F-MTR-05 | 0 | moves to screen 28 (D3) |
| F-MTR-06 | 4 | after WP-06c |
| F-MTR-07 | 4 | after WP-06d |
| F-MTR-08 | 4 | after WP-07 |
| F-MTR-09 | 4 | with F-MTR-06 |
| F-FSH-01 | 1 | active-trip layout; end-trip wording |
| F-FSH-02 | 1 | `Mark catch` in the Chart context bar; undo on the feedback strip |
| F-FSH-03 | 3 | no design change beyond the capture panel order; camera on the S22 |
| F-FSH-04 | 0, then 1 | 0: stale-fix policy for `Mark spot` (D2). 1: `Show on chart` |
| F-FSH-05 | 1 | actions above the list; collapsed filters |
| F-FSH-06 | 2 | replay eyebrow and marker distinct from own-ship |
| F-FSH-07 | 2 | `Advice to this mark` |
| F-FSH-08 | 2 | share preview; D18 |
| F-WEA-01 | 2 | panel order with alerts first |
| F-WEA-02 | 2 | picker collapsed until opened |
| F-WEA-03 | 2 | `ALERT` in the escalation slot |
| F-WEA-04 | 2 | weather sheet on Chart |
| F-WEA-05 | not staged | see section 6 |
| F-VOC-01 | 2 | one filled action at a time; confirmation countdown |
| F-VOC-02 | 2 | microphone tool on Chart |
| F-VOC-03 | 2 | no design change; audio on the S22 in Stage 3 |
| F-VOC-04 | 4 | after F-MTR-07 |
| F-PWR-01 | 1 | sampling that does not depend on the Boat tab being open |
| F-PWR-02 | 1, then 2 | 1: `PHONE LOW` in the escalation slot. 2: conserve behaviour |
| F-PWR-03 | not staged | blocked until a battery monitor exists; the unavailable rows stay |
| F-CRE-01 | 2 | session panel; screen 29 (D4); provider is D12 |
| F-CRE-02 | 0, then 2 | 0: publishing visible in the rail. 2: consent layout, share preview, D17 |
| F-CRE-03 | 2 | incoming boats with sample age |
| F-CRE-04 | 2 | positions from own-ship or a mark, not typed |
| F-CRE-05 | 2 | crew markers on Chart |
| F-DEV-01 | 2 | link-state column (D9) |
| F-DEV-02 | 2, then 3 | 2: tier rows and the running line. 3: probe against the plotter |
| F-DEV-03 | 2, then 3 | 2: checklist and round-trip layout. 3: plotter round trip |
| F-DEV-04 | 2 | developer section collapsed; `FIXTURE` label (D5) |
| F-DEV-05 | 2 | `RECORDED` eyebrow and intensity legend |
| F-DEV-06 | not staged | see section 6; one ledger row reading `NOT BUILT` |
| F-OPS-01 | 1 | dimension fields beside backup; progress wording |
| F-OPS-02 | 2 | a review list in place of the one sentence on Crew |
| F-OPS-03 | 2 | last in the stage; a private bundle from Boat settings |

## 6. Explicitly not building

Each item is either outside the product, unsupported by evidence, or not worth its cost at this stage. Listing it here is a decision to draw nothing for it — no placeholder tab, no disabled teaser — except where a designed unavailable state is named.

| Not building | Reason |
|---|---|
| Live sonar or side-scan imagery (F-DEV-06 as a working feature) | No stream endpoint has been found; `app/boat/sonar-live.tsx:20-21` is a disabled boundary. It keeps one ledger row reading `NOT BUILT`. Its separate screen is a fold candidate (D5) |
| Plotter control or a plotter-hosted app | `UNSUPPORTED` in the ledger (`src/status/capability.ts:59`); DEV-06 forbids inferring it from a model match |
| Radar and lightning layers | `docs/build/09` stream C: disabled until a provider and latency contract exist; `app/weather.tsx:202` already says so |
| F-WEA-05 in Stages 0–2 | It turns forecast numbers into a recommendation. Until the forecast-versus-source comparison of Stage 3 has run, a ranked list of departure times would look more certain than its inputs |
| Automatic routing, "safe route" suggestions, obstacle avoidance | MAP-07 forbids the guarantee; corridor screening reports and never proposes |
| A PlotDeck-authored heading or anchor control loop before WP-08 | `docs/build/13` §4: on this motor those are the motor's own functions; the app engages and verifies |
| Background tracking | No background location permission is declared (`app.config.ts:58-62`); `docs/build/09` stream B requires it to be separately permissioned and measured first |
| Boat-bank state of charge inferred from voltage, thrust or phone charge | PWR-03 and PWR-04; the three bank rows stay `unavailable` with the hardware they need (`src/power.ts:80-84`) |
| Public discovery, anonymous tracking links, group audio, nearby offline exchange | CRE-08 marks them later optional work; none has a consent design |
| Personal heatmaps | FSH-05 allows them privately; with a library this young they would be a picture of very little data |
| Conversational explanation layer | VOC-07 marks it optional; ban B5 |
| A "legal to keep" judgement on a catch | FSH-06 forbids it; `app/catch/[id].tsx:178` says so on the screen |
| Accounts, cloud backup, purchase flows | FND-01, OPS-01, ban B13 |
| A tour, a profile step or any screen before the chart on first run | ban B3; `test/rootroute.test.ts:25` pins first run to the Chart tab |
| A sixth tab, a second navigation system or a home screen above the tabs | bans B1 and B2 |
| A STOP, prop or speed control in any unqualified build | ban B8; rule R9 |

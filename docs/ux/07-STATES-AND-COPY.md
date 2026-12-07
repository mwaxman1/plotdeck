# 07 — States and copy

Answers hard question **F** together with the `## States` and `## Copy` parts of every screen in
`05-SCREEN-SPECS.md`, and the copy part of hard question **C**. State codes are from `00-CANON.md` §5.
Paths starting `app/`, `src/` are relative to `apps/mobile/`. A string with a `path:line` exists
today; a string marked NEW is specified here.

## 1. The state matrix

### What each state is, and how the app knows

A state the app cannot observe is not displayed as a fact. The third column is the only permitted source.

| Code | State | The app knows it from | If that source is missing |
|---|---|---|---|
| S01 | first run | no stored last session (`src/bootflow.ts:18-20`) | — |
| S02 | no chart pack | no active pack row (`app/(tabs)/chart.tsx:88,385`) | — |
| S03 | no fix | position off, denied, or on with no sample yet (`src/state/Position.tsx:15-18`) | — |
| S04 | stale fix | age of the latest fix over 30 s; `unknown` over 10 min (`src/status/statusModel.ts:14,16`) | — |
| S05 | offline | **nothing today.** The network row is the literal `unknown` (`src/status/statusModel.ts:111`). Offline is seen only as a failed request | the app says the request failed and gives the age of what it has. It never displays an "offline" or "online" fact it has not observed (decision D14) |
| S06 | permission denied | the OS answer to a request made from a tap (`src/state/Position.tsx:94-98`; `app/command.tsx:103-108`; `app/catch/[id].tsx:57-59`) | — |
| S07 | simulated | the build variant; anything unrecognised is treated as simulated (`src/buildmode.ts:52-56`) | simulated |
| S08 | motor unknown | constants: authority `NONE/UNVERIFIED`, prop `UNKNOWN` (`src/motor/motorState.ts:6-7`). Nothing can change them in this build | unknown |
| S09 | not connected | per capability: no session, no service reply, no feed | `not connected` |
| S10 | unsupported | a capability table row or a platform check (`src/status/capability.ts:59,75-77`) | — |
| S11 | error | a caught failure with its message | — |
| S12 | loading | a request or file operation in flight | — |

### What each state does everywhere

| Code | Banner | Status rail | Map | Disabled, with the reason beside it | Leaves the state by |
|---|---|---|---|---|---|
| S01 | per build | `POS —` | plotting sheet, zoomed out | nothing | any first action; the next launch is not a first run |
| S02 | — | escalation slot empty; a pack that fails to load shows `CHART PROBLEM` | plotting sheet | chart search, clearance comparison, chart layers | activating a verified pack |
| S03 | — | `POS —`, `denied` or `waiting` | no own-ship | `Mark spot`, own-ship route point, live marker, advice | `Turn on position`; the first fix |
| S04 | — | `POS STALE <age>` in `warning`, then `unknown` | own-ship in stale form, then removed | course-up, advice, own-ship route point, publishing; `Mark spot` per decision D2 | a new fix |
| S05 | — | unchanged | unchanged | nothing is disabled; refresh may be tried | a request succeeding |
| S06 | — | `POS denied` for location | no own-ship | only the feature that needed the permission | the user granting it, by tap or in OS settings |
| S07 | `SIMULATED — NO MOTOR CONTROL` | mode slot `SIMULATED` | unchanged | every motor link control; publishing a simulated position | installing a different build |
| S08 | — | `NO CONTROL` | no motor dock | every motor control, as disabled rows | Stage 4 only |
| S09 | — | unchanged | no crew markers | what needs the link | linking, from that capability's screen |
| S10 | — | unchanged | — | the capability, with `UNSUPPORTED` | not by the user |
| S11 | — | `FAILED: <class>` for position only | unchanged | nothing beyond the failed action | `Retry` where one exists, or the next attempt |
| S12 | — | `POS waiting` for position | plotting sheet until a pack opens | the control that started the work | completion or failure |

Per-screen behaviour for all twelve states is in `05-SCREEN-SPECS.md`: 29 screens × 12 rows. A row that says the screen does not change in a state is a designed answer, not an omission: the table above is then the whole of what the user sees.

### Value states inside a screen

The five `UxState` kinds (`src/ui/uxState.ts:8-18`) and their rendering, unchanged:

| Kind | Text | Colour |
|---|---|---|
| loading | the label, or `loading…` | `secondary` |
| unavailable | the reason, or `—` | `secondary` |
| stale | `STALE <age> · <value>` | `warning` |
| failed | `FAILED: <failure>`, with `Retry` when a retry exists | `error` |
| simulated | `SIMULATED · <value>` | `warning` |

## 2. Copy rules

1. **Say what is known, then what is not.** `Catch recorded at <time> with no position (position is off).` follows this pattern (`app/(tabs)/trips.tsx:94`).
2. **Name the source and the age** of anything that came from a sensor, a file or a provider.
3. **State words are fixed and capitalised:** `SIMULATED`, `STALE`, `FAILED`, `UNKNOWN`, `UNAVAILABLE`, `ADVISORY ONLY`, `NOT BUILT`, `UNSUPPORTED`, `NOT AVAILABLE`. One spelling each, everywhere.
4. **A button names the action it performs,** in the imperative: `Stop publishing boat marker`, not a bare toggle.
5. **A disabled control is followed by one sentence:** why, and whether the user can change it.
6. **An error says three things:** what did not happen, what is unchanged, what to do. `Backup refused, nothing on this phone was changed: <reason>` (`app/boat/settings.tsx:188`) is the model.
7. **A completion says only what the app can know.** After a share sheet: `GPX file created`, never "sent" (`app/(tabs)/library.tsx:115-117`).
8. **Advisory things are called advisory** at the point of use, not in a footer.
9. **No reassurance.** The app does not tell the user that things are fine; it shows values and their ages.
10. **Plain words.** "plotting sheet", not "basemap unavailable"; "the remote", not "an alternative control method".
11. **Sentence case** for everything that is not a state word or a micro eyebrow.
12. **No exclamation marks, no emoji, no first person.** The one existing decorative character is the `●` before `TRIP IN PROGRESS` (`app/(tabs)/trips.tsx:117`); it stays, as a shape cue beside a colour.
13. **Numbers carry units** (section 4). A number without a unit is a defect.
14. **Length:** a notice is at most two sentences in `PLANNING`, one in `FISHING`, and a state word with a value in `UNDERWAY`. The shorter forms are cut from the longer, never reworded.

## 3. Exact strings

### Status rail and status sheet

| Element | State | String | Source |
|---|---|---|---|
| mode slot | simulated build | `SIMULATED` | `src/status/statusModel.ts:126` |
| mode slot | development build | `DEV · LOCAL` | same |
| mode slot | local preview build | `LOCAL ONLY` | same |
| position slot | off | `POS —` | `statusModel.ts:46` |
| position slot | denied | `POS denied` | `:48` |
| position slot | waiting for first fix | `POS waiting` | `:50` |
| position slot | current | `POS <age>` | `:55` |
| position slot | stale | `POS STALE <age>` | `:55` |
| position slot | expired, or not a number | `POS unknown` | `:54` |
| position slot | service failure | `POS FAILED: <class>` | `:52` |
| motor slot | every build today | `NO CONTROL` | `:128` |
| escalation slot | publishing a position | `SHARING` | NEW |
| escalation slot | microphone open | `LISTENING` | NEW |
| escalation slot | phone reserve | `PHONE LOW` | NEW; today `LOW` inside the sheet only (`:104`) |
| escalation slot | pack failed to load | `CHART PROBLEM` | NEW |
| escalation slot | active alert in cache | `ALERT` | NEW |
| sheet title | — | `Current status` | `src/ui/StatusRegion.tsx:49` |
| sheet row | build | `BUILD` · `PREVIEW-SIM` / `DEV · LOCAL ONLY` / `LOCAL ONLY` | `statusModel.ts:79-92` |
| sheet row | motor | `MOTOR` · `NONE/UNVERIFIED` | `:109` |
| sheet row | phone | `PHONE` · level, then `CHG`, `SAVER`, `LOW` as they apply | `:103-104` |
| sheet row | network | `NET` · `unknown` | `:111` |
| sheet row | Bluetooth | `BT` · `unknown` | `:112` |
| sheet row | prop (NEW row) | `PROP STATE: UNKNOWN` | value from `src/motor/motorState.ts:7` |
| sheet row | sharing (NEW) | `SHARING` · `not publishing` / `position · <precision> · until <time>` | NEW |
| sheet row | microphone (NEW) | `MIC` · `off` / `listening` | NEW |
| sheet row | chart pack (NEW) | `CHART` · `no pack` / `<pack name> · editions <dates>` / `problem: <text>` | NEW |
| sheet row | alerts (NEW) | `ALERTS` · `no alert data cached` / `<n> active · checked <age> ago` | NEW |
| sheet row | density (NEW) | `CONTROLS` · `standard` / `large (trip active)` / `underway` | NEW |
| sheet footnote | — | the existing two sentences at `src/ui/StatusRegion.tsx:66`, unchanged | existing |
| spoken summary | — | `Status details.` followed by every row's full label and value | `statusModel.ts:130` |

### Motor: every state, including unknown and the unconfirmed stop

Rows marked Stage 4 do not appear in any build until their hardware gate is recorded. Their wording is fixed here so that it is not improvised later; any change belongs to the owner of `docs/build/13`.

| Situation | String | Where | Stage |
|---|---|---|---|
| prop state, always today | `PROP STATE: UNKNOWN` | Motor panel today, as the label `PROP STATE` and the value `UNKNOWN` (`app/boat/motor.tsx:156`). Boat and Restart review show the same value under the label `Prop state` (`app/(tabs)/boat.tsx:79`, `app/review.tsx:26`); NEW: both take the capitalised label, and the status sheet gains the row | now |
| authority, always today | `NONE/UNVERIFIED`; compact `NO CONTROL` | Motor panel, Boat, Restart review, status sheet; status rail | now |
| simulated build | `SIMULATED — NO MOTOR CONTROL` | banner | now |
| a control that does not exist | `<action>` · `NOT AVAILABLE` · the reason sentence | Motor panel disabled rows (`src/motor/motorState.ts:84-110`) | now |
| why there is no stop control | `Stop control is not implemented in this build. A STOP label would not stop anything, so no stop control is shown.` | Motor panel (`motorState.ts:76`) | now |
| a spoken or typed motor request | the existing refusal, quoted in `README.md` WP-13 row: `Motor and navigation commands are not available in this build. Use the physical remote for motor control.` | Local commands | now |
| link states | `NO LINK` · `LINKING` · `LINK UNVERIFIED` · `DISARMED` · `ARMED · MANUAL` · `FOLLOWING ROUTE` · `TAKEOVER REQUIRED` | Motor panel, motor dock | Stage 4 |
| prop observed off | `PROP: OFF · observed <age>` | same | Stage 4 |
| prop observed on | `PROP: ON · observed <age>` | same | Stage 4 |
| prop observation older than its limit | `PROP STATE: UNKNOWN · last observed <age>` | same | Stage 4 |
| arming refused | `Arming is unavailable: the prop state cannot be observed. Use the remote.` | Motor panel | Stage 4 |
| a press sent, not yet seen | `<action>: written — not observed` | motor dock | Stage 4 |
| stop requested | `STOP REQUESTED` | status rail, motor dock | Stage 4 |
| **stop not confirmed** | `STOP NOT CONFIRMED — use the remote or power isolation` | the whole status rail in `error`, every screen, until acknowledged | Stage 4 |
| acknowledging it | button `Confirm takeover by remote` | motor dock | Stage 4 |
| link lost | `MOTOR LINK LOST — state unknown — use the remote` | status rail in `error` | Stage 4 |
| remote takeover | `TAKEOVER — the remote has control` | status rail, motor dock | Stage 4 |
| after a restart with a session open | `A motor session was open when PlotDeck stopped. Motor state is unknown — use the remote.` | Restart review | Stage 4 |

The stop-not-confirmed wording follows the sentence `docs/build/13` §3 quotes from `docs/build/03` §5.

### Chart

| State | String | Source |
|---|---|---|
| no pack, strip | `NO CHART PACK · plotting sheet only` | NEW |
| no pack, detail | `No chart pack installed — plotting sheet only. No coastline, depths, hazards or aids are shown.` | `app/(tabs)/chart.tsx:387` |
| pack active, strip | `<pack name> · editions <dates>` | from `chart.tsx:392,395` |
| outside coverage | `Outside chart pack coverage — no chart data here. The outlined area is what the pack covers.` | `chart.tsx:586` |
| overzoom | `OVERZOOM · detail is enlarged, not added` | NEW |
| pack problem | `CHART PROBLEM` and the problem text | NEW; text from `chart.tsx:387` |
| nothing plotted | `Nothing to plot yet. Turn on position, or add marks and routes from the Library.` | `chart.tsx:450` |
| position off | `Position off — no location permission requested.` | `chart.tsx:814` |
| waiting | `Waiting for the first position fix…` | `chart.tsx:820` |
| stale | `<coordinates> · STALE <age>` | NEW |
| north-up, course unavailable | `North-up · course-up unavailable: <reason>` | `chart.tsx:436` |
| course-up | `Course-up <bearing> (course reported by the latest fix)` | `chart.tsx:435` |
| no objects at tap | `No chart objects at this point.` | `chart.tsx:593` |
| overlap | `<n> items overlap here — choose one:` | `chart.tsx:851` |
| hand-placed mark | `Placed by hand on the sheet — no measured accuracy.` | `chart.tsx:220` |
| drafting | `ROUTE DRAFT · ADVISORY ONLY` | `chart.tsx:504` |

### Capture, crew, conditions

| State | String | Source |
|---|---|---|
| catch saved with a fix | `Catch recorded at <time> · <position> ±<n> m · fix <age> old.` | `app/(tabs)/trips.tsx:95` |
| catch saved without | `Catch recorded at <time> with no position (position is off).` | `trips.tsx:94` |
| spot refused | `Spot not saved: no fresh request-time position fix.` | `app/command.tsx:181` |
| no session | `NOT IN A CREW SESSION` | NEW |
| receive-only | `RECEIVE-ONLY · NOT PUBLISHING` | NEW |
| publishing | `PUBLISHING <categories> · <precision>` | NEW |
| publishing paused | `PUBLISHING PAUSED · fix is STALE <age>` | NEW |
| service unreachable | `NOT CONNECTED TO A CREW SERVICE` | NEW |
| boat sample | `Boat <name>: <position> · <age> old` | from `app/(tabs)/crew.tsx:165` |
| revocation limit | `Revocation stops future delivery. It cannot recall screenshots, exports, or copies already seen.` | `crew.tsx:140` |
| no conditions cached | `No cached conditions yet. Connect to the internet and refresh. No forecast or all-clear is implied.` | `app/weather.tsx:139` |
| refresh failed | `Update failed. <cause> Cached data, if present, remains visible with its age.` | `weather.tsx:62` |
| forecast expired | `Expired <time>; the forecast text is withheld. Refresh for the current product.` | `weather.tsx:151` |
| tide caveat | `High or low water is not slack current.` | `weather.tsx:184` |

## 4. Numbers, units and formatting

| Quantity | Format | Pattern | Source |
|---|---|---|---|
| Position | degrees and decimal minutes to three places, hemisphere letter, latitude then longitude | `DD°MM.mmm′N DDD°MM.mmm′W` | `src/geo.ts:225-237` |
| Position entry | degrees and decimal minutes, degrees-minutes-seconds, or decimal degrees; parsed result previewed before saving | — | `app/(tabs)/chart.tsx:783` |
| Distance | two decimals under 10, one above, then the unit `nm`, `mi` or `km` | `<d.dd> nm`, `<dd.d> nm` | `src/geo.ts:244-247`; units `src/settings.ts:3` |
| Bearing | three digits, true | `<ddd>°T`; unknown `—` | `src/geo.ts:249-251` |
| Accuracy | plus-or-minus, whole metres, always metres | `±<n> m`; not reported: omitted, or `unknown` in a row | `chart.tsx:821`; `app/mark/[id].tsx:55` |
| Age of a fix | seconds under a minute, then minutes, then hours, no decimals | `<n>s`, `<n>m`, `<n>h` | `src/status/statusModel.ts:27-32` |
| Age of provider data | whole minutes, hours or days with the word old | `<n> min old`, `<n> h old`, `<n> d old` | `src/weather/types.ts:35-40` |
| Duration | hours and two-digit minutes | `<h>h <mm>m` | `statusModel.ts:34-37` |
| Provider times | weekday, month, day, 24-hour time and zone abbreviation | — | `src/weather/types.ts:69-74` |
| Local event times | the device's own locale format | — | `trips.tsx:94`; `app/catch/[id].tsx:88` |
| Catch rate | one decimal per hour; `—` when not computable | `<d.d>/h` | `trips.tsx:127`; `statusModel.ts:39-41` |
| Depth | the number with the pack's unit and the sounding datum beside it | — | `chart.tsx:77,395`; `app/chart/feature/[fid].tsx:38-42` |
| Speed | `kn`, `mph` or `kmh` | — | `src/settings.ts:7` |
| File size | binary megabytes, one or two decimals, `MiB` | `<n.n> MiB` | `app/chart/packs.tsx:17` |
| Counts | whole numbers with their noun | `<n> points` | `chart.tsx:506` |

Rules:

- Defaults are nautical miles, feet and knots (`src/settings.ts:45`). The unit setting is presentation only; stored values do not change (`docs/build/02` §4).
- Accuracy, the guidance radii and the clearance field are in metres whatever the unit setting (`src/routeGuidance.ts:19-21`; `app/chart/clearance.tsx:64`). The clearance field's metres beside a depth unit of feet is a known inconsistency: the field gains the user's depth unit and shows the metre equivalent.
- A stale number keeps its format and gains the word and the age. It is never rounded more coarsely to look vaguer.
- A range is shown as a range (`<low> – <high>`, as the runtime row at `app/(tabs)/boat.tsx:86`), never collapsed to a midpoint.
- Nothing is padded with a zero to fill a slot: unknown is `—`.
- An ETA, when one is ever shown, is labelled advisory and states the speed assumed (MAP-06). No screen shows one today.

## 5. What is never said

- **Any affirmative motor claim** — that the motor is linked, armed, under control or stopped — in a build where that has not been observed. The four affirmative cue words named in `00-CANON.md` §8 under B7 are not used as states anywhere in the interface. `test/buildmode.test.ts:50` enforces this for the build-mode labels.
- **"Safe"**, of a route, a depth, a departure time or a condition. Corridor screening has three fixed result phrases and none of them is this word.
- **"All clear"**, of weather. No alert response is not an all-clear.
- **"Sent"**, **"delivered"** or **"imported"** after a handoff the app cannot see. A share sheet closing proves nothing.
- **"Live"**, of anything recorded, cached, replayed or pasted.
- **"Accurate"** or **"precise"**, of a position, without the number.
- **"GPS lock"**, signal bars, or any quality picture not derived from the reported accuracy and age.
- **"Verified"**, except for a chart pack that has passed its hash check, where it means exactly that.
- **"Certified"**, **"for navigation"**, or night-vision claims. Packs are planning packs (`app/chart/packs.tsx:167`).
- **A depth on the plotting sheet.** There is no source for one.
- **A battery figure for the boat.** The three banks read `unavailable`.
- **A count or measurement invented to fill a layout.** The live-sonar idle zeros (`app/boat/sonar-live.tsx:31,38`) are the one present instance and are removed.
- **"Read-only"**, of a screen that can transmit (rule R11).
- **"Nothing is shared"**, anywhere it cannot be guaranteed for the whole app (`app/(tabs)/trips.tsx:42`).
- **Praise or encouragement.** The app does not congratulate a catch or a trip.
- **A legal judgement on a fish** (`app/catch/[id].tsx:178`).

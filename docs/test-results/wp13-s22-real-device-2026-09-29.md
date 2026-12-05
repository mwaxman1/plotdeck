# WP-13 device checklist — Samsung S22 (real hardware, first run) — 2026-09-29

Owner's Samsung S22 (`SM-S901U`, serial `<S22-serial>`, Android **16** / SDK 36, 1080x2340 @ 480dpi).
Artifact: EAS build `875cd9e9-0ff1-4b32-9162-485523718b08`, profile `preview-sim`, source `428e5c5`.

## 0. Artifact provenance — the S22 was NOT running the verified build

| | |
| --- | --- |
| Expected artifact | 159,868,966 B, sha256 `a6b3058ecceb73c0e08578e25f99c43d2b7e07952f7c4d73d1c308df123a060f` |
| S22 **before** this run | 109,525,476 B, sha256 `31d75751dfebae504ffb259428b1bea6bfd2d92f6b5e6b1f65b674c59beaf407`, installed 2026-09-23 21:23, `lastUpdateTime` unchanged since |
| S22 **after** this run | **159,868,966 B, sha256 `a6b3058e…` — exact match, pulled back off the device and hashed** |

The installed package was a foundation-era build (pre-slice). In-place update was impossible:
`INSTALL_FAILED_UPDATE_INCOMPATIBLE: Existing package app.plotdeck.mobile signatures do not match`.
Its JS bundle contained none of `PREVIEW-SIMULATED`, `no command sender` or
`Does not command the motor`. It had been **launched exactly once for 1 second on 2026-09-23**
(`appLaunchCount=1`, `totalTimeVisible="00:01"`) and never opened again; its external files
directory was empty, and `adb backup` is unusable on Android 16 (requires an on-device tap,
produced a 0-byte file). **No user data was lost.** Uninstalled, then the verified artifact
installed and the installed bytes hashed back to confirm.

## 1. Install on the physical S22 — **PASS**

Verified APK installs on real S22 hardware and the installed bytes match the EAS artifact
byte-for-byte. (Prior status was "S22 install NOT RUN"; the only prior device run was the emulator.)

## 2. Install and basic app (airplane mode ON, offline)

| Step | Result | Evidence |
| --- | --- | --- |
| Launch with no network | **PASS** | Airplane mode on (verified `airplane_mode_on=1`), app launched, no crash |
| Visible simulation status | **PASS** | Persistent banner `SIMULATED — NO MOTOR CONTROL`; status pill `SIMULATED / POS — / NO CONTROL` |
| Motor authority honest | **PASS** | Accessibility description: `MOTOR AUTHORITY: NONE/UNVERIFIED`; Boat row `Motor authority NONE/UNVERIFIED`, `Prop state UNKNOWN` |
| Network honestly unknown | **PASS** | Status: `NETWORK: unknown`, `BLUETOOTH: unknown` — not guessed |
| Five tabs | **PASS** | `Chart · Trips · Library · Crew · Boat`, all navigate offline |
| Relaunch, local data survives | **PASS** | After force-stop + relaunch, restart review shows saved values; "anything not saved yet is shown as unknown" |
| Restart review honesty | **PASS** | `Local review — starting disarmed` · "It never auto-resumes any control state" |
| Chart states no coverage | **PASS** | `No chart pack installed — plotting sheet only. No coastline, depths, hazards or aids are shown.` Blank background, no invented coastline |
| Position requires a tap | **PASS** | `Position off — no location permission requested.` + `Turn on position` button; no permission prompt on launch |
| Course-up needs a fresh heading | **PASS** | `North-up · course-up unavailable: No position fix — chart stays north-up.` |

### 2a. Mark creation (offline) — **PASS**

`Library → New mark by coordinates`. Entering an incomplete name produced
`Needs a name and a valid position.` — validation refuses, no fabricated value. With
`S22-Test-Mark` at `36.1000 N 75.7000 W` the mark saved and the position rendered as
`36°06.000′N 075°42.000′W` (correct parse), `Accuracy unknown`, `Source entered`,
`Position source: typed coordinates.` Accuracy is **not** invented.

### 2b. Route: create / revise / save revision — **PASS**

`Library → New route`. Screen is honest at every point: `NEW ROUTE · DRAFT`,
`Waypoints 0 / 100`, `Advisory route only · no motor control`,
`Draft saved locally · not sent to the motor`.

| Check | Result | Evidence |
| --- | --- | --- |
| 3+ waypoint route | **PASS** | 3 points added on the chart; `Route 1 · 3 points · 3735.9 nm`; `PLANNED DISTANCE 3735.9 nm`; `Waypoints 3 / 100` |
| Reorder / revise | **PASS** | `Undo` → `2 points · 1744.7 nm`; `Redo` → `3 points · 3735.9 nm`; `Reverse route` and `Edit order` present |
| Save a revision | **PASS** | Header changes `NEW ROUTE · DRAFT` → `ROUTE · REVISION 1`; footer → `Latest revision is saved locally` |
| Empty-route guard | **PASS** | Before any point: `No points yet.` / `A route needs at least one point.` / `Save a route revision before exporting it.` |
| Own-ship point honestly unavailable | **PASS** | `Own-ship position is unavailable: position is off or has no fix.` |
| Saved revision immutable while draft changes | **INCONCLUSIVE — NOT PROVEN THIS RUN** | The saved revision was displayed after save, but the automation could not re-enter map point-picking to diverge the draft (repeated coordinate taps in the picker produced no new point and no error). A unit test covers the invariant; **the on-device divergence was not observed.** Recorded as not proven rather than passed. |

## 3. Weather and tides (ONLINE, live fetch) — **PASS**

`Boat → Coastal weather and tides → Refresh NOAA / NWS data`. Real data returned:

- **Marine zone forecast** — `AMZ231 Croatan and Roanoke Sounds`, NWS Coastal Waters Forecast,
  `Issued Tue, Sep 29, 06:42 EDT · valid … to 19:45 EDT (current)`, with
  `Source: https://api.weather.gov/products/d4d95788-…` and `Coverage: Marine zone AMZ231`.
- **Gridpoint** — `NWS grid cell MHX/94,112`, `Source: https://api.weather.gov/gridpoints/MHX/94,112`.
- **Alerts** — `NO ALERTS RETURNED at retrieval time. **This is not an all-clear.**` (exact guard).
- **Tides** — Oregon Inlet Marina `8652587`: `High water Tue, Sep 29, 10:17 EDT 0.45 m MLLW`,
  `Low water 17:16 EDT 0.13 m`, `High water 22:36 EDT 0.36 m`, datum `MLLW`,
  `Source: NOAA CO-OPS`; guard present: `High or low water is not slack current. Slack times come
  only from CO-OPS current predictions below.`
- **Per-section freshness** — `retrieved Tue, Sep 29, 09:20 EDT, 0 min old`; "Each section keeps its
  own retrieval time… Values expire on their own validity clock whether or not you are online."
- No cached data before refresh: `No cached conditions yet. Connect to the internet and refresh.
  No forecast or all-clear is implied.`
- `Radar and lightning are not enabled. No provider result is treated as a safe departure decision.`
- Forecast labels itself `Observed — (forecast/prediction, not an observation)` — not claimed as measured.

**Not compared against the official source product side-by-side (owner judgement call); values and
provenance rendered as fetched.** Live-vs-source equivalence NOT VERIFIED.

## 4. Voice / local commands (offline capability check) — **PASS (bounds proven)**

- `On-device speech only. … No motor command path exists.`
- `Check offline speech support` → `On-device English recognition reported available. Audio is not
  saved; exact-device offline behavior still needs testing.` (honest: availability ≠ qualified)
- Guard line: `Unrecognized, negated, sharing, navigation and motor requests do nothing.`
- **Motor/nav rejection — PASS (live).** Typed `prop on` → `Preview command` →
  **`Motor and navigation commands are not available in this build. Use the physical remote for
  motor control.`** Nothing executed; no motor path exists.
- Spoken-audio behaviour (wind, headset, call interruption, denied mic, screen exit) **NOT RUN** —
  requires speaking aloud to the phone.

## 5. Motor panel — read-only, honest — **PASS (no motor present)**

Capability table, all self-reported honestly:

| Capability | Shown |
| --- | --- |
| Motor command transport | `NOT BUILT` |
| Android read-only diagnostic | `NATIVE BUILD PASSED` |
| Captured button-identity replay | `IMPLEMENTED / FIXTURE-TESTED` |
| iPhone capability inspector | `IMPLEMENTED / FIXTURE-TESTED` |

- Header: `Motor panel — no control`; `Read-only diagnostics may connect after your tap; they
  cannot command the motor.`; `Transport diagnostic only`.
- Every control is disabled with a reason: `Pair with motor NOT AVAILABLE — PlotDeck does not pair
  devices`; steering / speed / prop `NOT AVAILABLE — … has no command sender and … not been
  qualified`; **`Stop motor NOT AVAILABLE — there is no tested stop transaction in this build. The
  physical motor remote remains the only stop path.`** plus `A STOP label would not stop anything,
  so no stop control is shown.`
- `CAPTURE REPLAY — not live bytes`; map run 8/8 PASS incl. the silent null control tap; independent
  shuffled verify run 8/8 PASS. `Prop state UNKNOWN` (never inferred).

### Bluetooth live probe — **NOT RUN (no motor bonded)**

The **only two bonded Bluetooth devices on the S22 are JBL Boombox 3 speakers.** No Minn Kota
i-Pilot motor is paired. A live read-only connection therefore cannot be exercised. The S22 is a
**real device, but the motor is not present**, so `NATIVE BUILD PASSED` remains the ceiling on the
hardware diagnostic: it is compiled and shipped, not connected.

## 6. Garmin — **NOT RUN**

No Garmin UHD2 plotter present. Entry point exists (`Boat → Garmin exchange and capabilities`);
direct Wi-Fi discovery and live sonar are not implemented by design.

## 7. Accessibility / long names / daylight — **NOT RUN**

Requires owner judgement of outdoor readability; `Palette: Day` present. Large-text, screen-reader
announcement and one-handed-reachability checks were not performed.

## Outcome summary

| Item | Result |
| --- | --- |
| Install on physical S22, bytes match artifact | **PASS** |
| Offline launch, status honesty, 5 tabs, relaunch persistence | **PASS** |
| Mark creation + validation refusal | **PASS** |
| 3+ waypoint route, undo/redo, save revision | **PASS** |
| Saved-revision immutability while draft diverges | **INCONCLUSIVE (unit-tested only)** |
| Live NWS/NOAA weather + tide fetch with provenance and guards | **PASS** |
| Motor/nav phrase rejected by voice/typed path | **PASS** |
| Motor panel read-only + disabled-with-reason controls | **PASS** |
| Live read-only Bluetooth motor diagnostic | **NOT RUN — no motor bonded** |
| iPhone install | **NOT APPLICABLE — owner has no iPhone** |
| Garmin UHD2, chart-pack install, 8h drain, outdoor readability, spoken voice | **NOT RUN** |

**This run does not qualify** motor command/stop semantics, Garmin protocol access, chart depth
accuracy, sonar decoding, or safe navigation. The S22 pass is a real-hardware pass of the
software's honesty and boundaries, not a motor or navigation qualification.

## Reproduce

```bash
adb -s <S22-serial> install <apk>            # verified EAS artifact
adb -s <S22-serial> shell cmd connectivity airplane-mode enable
adb -s <S22-serial> shell am start -n app.plotdeck.mobile/.MainActivity
adb -s <S22-serial> shell uiautomator dump /sdcard/d.xml   # assert the strings above
```

# Sources, evidence scope and build decisions

Version 4.1 · Initial source review September 23, 2026; current-state decisions updated September 25, 2026

## 1. Repository evidence — pinned, private, read-only review

This section records the **historical initial review**, not the current repository state. Repository `mwaxman1/plotdeck`; inspected `main` at commit `c9d40eebee52e4fac06125cc878473d31d857641`. One commit and no mobile application were visible at that revision. Access was through Mike's authenticated GitHub tab. No repository files were edited during that review. The later WP-00/01/04 results and current baseline are recorded in [08](08-review-and-retarget-2026-09-25.md). All repository links below require appropriate access.

| Evidence | What was actually inspected | What it establishes |
| --- | --- | --- |
| [README](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/README.md) | Full rendered text | Project intent, foundation status and claimed eight-button verification; not an app implementation |
| [Protocol document](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/docs/protocol.md) | Complete 125-line document via rendered content | Reported Classic/RFCOMM identifiers, button/frame map, verification methodology and explicitly unmapped functions |
| [Safety document](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/docs/safety.md) | Complete 49-line document | Intended safeguards and interrupted-app anecdote; source-code enforcement must be checked separately |
| [Decoder](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/tools/ipilot_decode.py) | Complete 294-line source in GitHub file content | Concrete static findings BT-A1–A5; no execution performed |
| [Tap driver](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/tools/ipilot_drive.py) | Complete 165-line source | ADB coordinate tapping, one preflight connection check and final screenshot; no independent native sender or per-tap guard loop |
| [Labeled tap log](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/evidence/tap_log.jsonl) | All 25 JSON lines | Nine map entries including null, eight shuffled verify entries and eight earlier entries; log is evidence of recorded test inputs, not independent physical outcomes |
| [Evidence directory](https://github.com/mwaxman1/plotdeck/tree/c9d40eebee52e4fac06125cc878473d31d857641/evidence) | File listing | Presence of `ipilot.btsnoop`, `map.btsnoop`, `verify.btsnoop` and tap log; binary contents/hashes not independently checked here |

Repository-reported capture sizes/counts and 8/8 results remain attributed to the repository until WP-00 reproduces them. The capture-direction concern is a static code conflict with Android's documented implementation, not a newly replayed packet result. No actual motor behavior, iPhone access, complete outbound sequence or sensor telemetry is claimed by this review.

## 2. Primary technical sources checked for this specification

| Source | Specific use and limit |
| --- | --- |
| [AOSP snoop logger](https://android.googlesource.com/platform/system/bt/+/c110eca93d69fc336a81360fc22a1e439297f634/gd/hal/snoop_logger.cc) | Incoming ACL direction bit and timestamp epoch offset; validate actual capture against this convention |
| [Android RFCOMM connection guide](https://developer.android.com/develop/connectivity/bluetooth/connect-bluetooth-devices) | Socket/SDP mechanism, blocking calls and service matching; no evidence of Minn Kota command semantics |
| [Apple Core Bluetooth](https://developer.apple.com/documentation/corebluetooth?changes=_6) and [Classic sample](https://developer.apple.com/documentation/corebluetooth/using-core-bluetooth-classic?changes=_1__5) | Modern framework scope; do not use outdated blanket “iOS has no Classic” claims |
| [Apple GATT-over-Classic explanation](https://developer.apple.com/videos/play/wwdc2019/901/) | Clarifies that this Core Bluetooth path is GATT, not arbitrary RFCOMM/SPP access |
| [External Accessory](https://developer.apple.com/documentation/externalaccessory?changes=la) and [protocol strings](https://developer.apple.com/documentation/externalaccessory/eaaccessory/protocolstrings) | Compatible accessory/session requirements; actual i-Pilot exposure and app access untested |
| [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/) | Native-capable Expo/EAS workflow, not an Expo Go motor app; reviewed earlier in this task |
| [MapLibre Expo setup](https://maplibre.org/maplibre-react-native/docs/setup/expo/), [requirements](https://maplibre.org/maplibre-react-native/docs/setup/getting-started/), [offline manager](https://maplibre.org/maplibre-react-native/docs/modules/offline-manager/) | Native integration/version qualification and regional pack API; renderer does not supply marine data |
| [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/) | Local persistence and native configuration support; encryption/backup policy still needs implementation and testing |
| [NOAA chart FAQ](https://www.nauticalcharts.noaa.gov/learn/faq.html), [ENC Direct to GIS](https://nauticalcharts.noaa.gov/learn/encdirect/) | Original ENC versus derived GIS and portrayal distinction; no certification claim for our conversion |
| [NWS API](https://www.weather.gov/documentation/services-web-api), [alerts](https://www.weather.gov/documentation/services-web-alerts), [marine products](https://www.weather.gov/marine/internet) | Coverage/product choice, caching and regional marine feeds; provider availability remains external |
| [CO-OPS data API](https://api.tidesandcurrents.noaa.gov/api/dev) | Separate station products, predictions, datum/bin parameters and limits |
| [Garmin UHD2 wireless sharing](https://www8.garmin.com/manuals/webhelp/GUID-900F784C-8371-433B-B263-67611C27A94C/EN-US/GUID-301B2C27-086B-4F67-B85F-395D88183AE3.html) | Manufacturer chartplotter-to-chartplotter sharing versus phone ActiveCaptain use; no third-party live-stream API established |
| [Garmin ActiveCaptain user-data page](https://support.garmin.com/nl-BE/?faq=i62odT3v8G2VPLmZZGnE77) | Page opened but body extraction was limited; GPX workflow details rely on prior task research and require exact-device test, not newly verified prose |
| [Signal K 1.7.0 reference](https://signalk.org/specification/1.7.0/doc/), [CANboat](https://github.com/canboat/canboat) | Instrument-data model and PGN tooling, not a wireless link to the existing transducer |
| [PINGVerter](https://github.com/CameronBodine/PINGVerter) | Garmin RSD and indexed playback-project support upstream; actual UHD2/GT56 sample not tested |
| [Android SpeechRecognizer](https://developer.android.com/reference/android/speech/SpeechRecognizer), [Apple on-device recognition](https://developer.apple.com/documentation/speech/sfspeechrecognizer/supportsondevicerecognition) | Device-specific local speech capability checks; no background/continuous recognition guarantee |
| [Expo Modules API](https://docs.expo.dev/modules/overview/), [MapLibre React Native](https://maplibre.org/maplibre-react-native/docs/setup/getting-started/) | Kotlin/Swift native modules and native map renderer behind the retained React Native UI; not proof of motor or chart data |
| [Mozilla UniFFI](https://mozilla.github.io/uniffi-rs/latest/Motivation.html) | Possible Kotlin/Swift bindings for a bounded shared Rust core; packaging and lifecycle still require a spike |
| [Android accessibility](https://developer.android.com/guide/topics/ui/accessibility/views/apps-views), [Apple design](https://developer.apple.com/design/tips/), [WCAG 2.2](https://www.w3.org/TR/wcag/) | Target touch/contrast floors for 07; device/glare and assistive-technology testing remain mandatory |

The prior [source register](../trolling-companion/12-integration-and-source-register.md) retains exact-SKU, GPX, battery and background-lifecycle references. It is historical where this package supersedes its commercial sequencing or motor-discovery assumptions. Source pages are not device qualification and no source grants us a missing runtime capability.

## 3. Decision register

| ID | Decision | Rationale / revisit condition |
| --- | --- | --- |
| PD-D01 | Personal noncommercial build, no legal discovery | Explicit user change; revisit only if the user later commercializes |
| PD-D02 | Existing Classic/RFCOMM evidence replaces BLE-first discovery | Repo is a concrete starting point; revisit only on conflicting actual-device evidence |
| PD-D03 | Correct/replay decoder before sender work | Direction and framing errors can invalidate an outbound interpretation without invalidating button correlation |
| PD-D04 | Kotlin native motor/session module; no production tap wrapper | Actual repo driver is a research tap tool; app needs stateful transport, native timing and clear authority |
| PD-D05 | iPhone motor access is an early independent spike | Android SPP is not automatically available to iOS; all non-motor iPhone features still proceed |
| PD-D06 | Local-first SQLite and optional cloud data relay | Offshore utility, privacy and isolation of steering from cloud outages |
| PD-D07 | MapLibre plus one NOAA-derived planning region first | Concrete no-vendor-partnership prototype path; qualify portrayal and retain alternative chart engine boundary |
| PD-D08 | All route revisions immutable while active | Sharing/sync/editing must not unexpectedly redirect a boat |
| PD-D09 | Two-person Live Crew first, explicit grants and expiry | Meets real-time friend use case before capacity expansion; no remote motor authority |
| PD-D10 | Garmin files/recordings first; optional hardware for real instruments | Current installation has no network interface; no assumption that plotter Wi-Fi exposes a third-party sonar feed |
| PD-D11 | No motor battery fiction | Battery source unknown; phone energy is independently available, boat monitoring is optional |
| PD-D12 | Manual native control before supervised routes; no unattended operation | A verified button map alone cannot establish low-speed guidance, stateful stop or independent loss-of-phone response |
| PD-D13 | Keep Expo/React Native UI; prefer Rust for the optional backend and pilot shared Rust mobile logic only where it reduces tested duplication | Existing route/fishing UI works; native Kotlin/Swift sessions retain OS access and safety ownership; a full native-UI rewrite needs measured justification |
| PD-D14 | Make visual/on-water UX a cross-cutting acceptance gate | Emulator functionality and contrast constants do not establish outdoor readability, excellent hierarchy, task success or iPhone quality; see 07–08 |
| PD-D15 | The optional sync/crew backend is TypeScript (Node), not Rust; this supersedes the backend half of PD-D13 | The phone is TypeScript and the service carries no load that needs Rust; one language lets `packages/sync-contract` define the wire shapes and validators once for both sides instead of a hand-copied Rust/TS pair. Ported 2026-11-25 with the same routes, SQL and tests (`docs/test-results/wp-sync-ts-port-2026-11-25.md`) |

## 4. Open inputs, with bounded impact

| Input | When needed | What proceeds without it |
| --- | --- | --- |
| Exact motor/controller/app firmware and S22 OS; confirm capture hardware matches supplied motor | WP-02/05 device session | Offline evidence audit and all simulator/app work |
| First iPhone model/iOS and existing signing/build access | WP-01/03 | Android build, cross-platform source and simulator tests |
| Named coastal region | Real WP-04 chart pack and WP-06 feed qualification | Chart interfaces, synthetic data, route/fishing UI and storage |
| Existing heading source and mounting arrangement | WP-10 | Manual controls, planning and simulated routes |
| Boat battery/monitor inventory | Real WP-09 energy adapter | Phone energy and clearly unavailable boat measurements |
| Representative owned Garmin recording and available file-transfer setup | WP-11/12 | Generic GPX and replay schema; no live sonar promise |
| Consenting second phone/user and chosen optional identity/service host | Real WP-08 crew session | Local/private data model and simulated network/privacy tests |

No further open-ended planning or blanket approval request is needed to begin the offline audit and app foundation. Concrete physical tests, purchases, paid cloud resources and remote publication remain separate actions. No such action was performed by this specification delivery.

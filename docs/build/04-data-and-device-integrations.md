# Charts, weather, Garmin, voice and energy integrations

Version 4.0 · Adapter contracts and staged implementation

## 1. Chart strategy: real coastal information, honest portrayal

For the personal prototype, use MapLibre React Native as the renderer and one reproducibly generated regional planning pack from NOAA ENC data. MapLibre is not a marine chart database or a certified ENC portrayal engine. NOAA distributes ENCs as electronic feature databases, not ready-made phone-map tiles. [NOAA chart FAQ](https://www.nauticalcharts.noaa.gov/learn/faq.html)

Start from original current ENC cells and their update chain; retain source feature identifiers/attributes, compilation scale, datum and lineage. Do not substitute the ENC Direct to GIS convenience service and label it an official navigational chart: NOAA specifically describes that derived GIS product as not certified for navigation. Our custom conversion/portrayal also must not inherit a certification claim from its source. [NOAA ENC Direct to GIS](https://nauticalcharts.noaa.gov/learn/encdirect/)

### Regional pipeline

1. Use the Mike-approved OBX/NE-NC pilot and corridor in `specs/wp04b-obx-chart-pack.md`. Synthetic fixtures remain explicitly labeled; do not silently claim any real chart coverage until the original source cells and updates have been processed and verified.
2. Retrieve original ENC catalog/cells/update metadata from the source; archive source edition and hash. Reject missing/out-of-sequence updates.
3. Use a pinned desktop geospatial conversion toolchain with S-57 support, chosen and tested during WP-04. Extract geometry and marine attributes into an intermediate schema; do not flatten depth/datum/quality into unlabeled numbers.
4. Generate vector tiles for portrayal plus an indexed feature/attribute store for inspection and route screening. Carry provenance through every derived object. An optional licensed imagery background must be independently downloadable/usable under its provider's terms; it is not required for the first pack.
5. Apply explicit style rules by scale and object class; test aids, dangers, shallow areas, wrecks, labels and depth units at every supported zoom. Avoid thinning away safety-relevant objects without a documented rule.
6. Package tiles, style, sprites/fonts, feature index, coverage polygon, datum/scale metadata and integrity hashes. Preview sizes and missing data before downloading.
7. Install into a staging pack, verify completeness and airplane-mode queries, then atomically mark active. Retain last-known-good pack; never update an active trip's source underneath an underway review without operator choice.

Proposed `ChartManifest`: ID/version, bounds/coverage polygons, source-cell editions/update numbers, generated time, source retrieval time, schema/style versions, horizontal/vertical reference, supported scales, file hashes/sizes, attribution, portrayal limitations and verification result. Download state is queued/downloading/paused/verifying/ready/failed/obsolete, not a single boolean.

Offline test must include cold restart with internet unavailable, fonts/symbols, object inspection, region edges, search, route corridor and user marks. A successful tile download alone is insufficient. Start with a 5 GiB configurable pack budget and 1 GiB headroom target, adjusting for actual S22 storage; refuse optional downloads rather than evicting active coverage.

For a later richer portrayal, keep a `ChartProvider` boundary capable of a marine SDK or a more complete ENC engine. This is an engineering option, not a prerequisite manufacturer negotiation. No bulk download from public OSM tile servers is assumed. Record basic source permissions/attribution without opening a commercial legal discovery project.

### Depth and position math

Use WGS84 interchange coordinates. Distances/cross-track calculations must use geodesic methods and consistent internal units; Web Mercator screen distance is not nautical distance. Support date-line crossing and coordinate format parsing even if the first coastal region does not exercise them.

Chart depth relative to its chart datum, tide height relative to a station datum, and transducer depth relative to its configured offset are separate measurements. A clearance estimate is available only after matching references and subtracting actual vessel draft plus margin. Uncertain station extrapolation, missing survey quality or unknown offset disables the estimate. Dense-looking bathymetry is not proof of obstacle-free water. Do not generate automatic routes across unchecked cells.

## 2. Weather and tides

Initial U.S. adapters: NWS for applicable forecasts/alerts, NOAA CO-OPS for station-based water levels/tides/currents; add another marine provider only for a concrete missing field/region. NWS coastal marine grid forecasts need the grid-data path rather than assuming the standard point forecast supplies them. [NWS API](https://www.weather.gov/documentation/services-web-api)

`WeatherProvider` returns product kind, geometry/coverage, issue/valid/observed/retrieved times, units, directional convention, values/uncertainty and source reference. Explicitly inventory wind, gusts, wave height/period/direction, swell, visibility and alert support for the chosen region. No invented coverage for offshore grids.

`TideProvider` returns station ID/type, bin where relevant, vertical reference, timezone, prediction/observation flag and requested interval. NOAA's API separates currents, current predictions and water-level products, with product-specific request constraints. [CO-OPS API](https://api.tidesandcurrents.noaa.gov/api/dev)

Store predictions for the trip window and latest observations separately; don't relabel forecast values as historical observations when annotating a catch. Show distance to station and representativeness warning. High water is not a proxy for slack current. Tide overlays and navigation clearance use only compatible datums.

Provisional refresh policy: obey provider expiry/cache headers first; forecasts roughly 30 minutes, alert checks roughly 60 seconds when active/online, station products at their supported cadence. Respect rate limits and jitter/backoff. NWS recommends no more frequent than 30-second alert requests; region/product completeness must still be checked. [NWS alert service](https://www.weather.gov/documentation/services-web-alerts)

After five minutes of failed alert refresh, show an alert-coverage warning. Cached radar older than 15 minutes is explicitly stale; animations carry frame time and missing-frame gaps. These UI thresholds do not make a stale feed safe. Push signals a fetch, not guaranteed warning delivery. Offline expiry of an old alert does not prove an all-clear.

Radar/lightning, advanced wave grids and satellite imagery are optional provider adapters with real source/latency/coverage tests. Leave those layers unavailable until configured; do not fill the UI with fabricated demonstration data outside simulation mode.

## 3. Garmin and other plotters: capability ladder

Current Garmin: ECHOMAP UHD2 92sv, GT56, power/transducer only. Do not connect the transducer directly to the phone or disturb its existing wiring for the app experiment.

Part number `010-02687-00` is the ECHOMAP UHD2 **92sv** without a bundled transducer; the user's GT56 is separately connected. The owner prefers a direct phone connection over exporting files, so **D0 Wi-Fi discovery is the first exact-unit experiment**. PlotDeck must not describe that Wi-Fi association as a sonar or waypoint API. Its result could be no accessible third-party data. GPX file exchange remains an optional fallback, not a prerequisite for attempting D0. [Exact Garmin part](https://www.garmin.com.my/products/onthewater/echomap-uhd2-92sv/) · [UHD2 6/7/9 manual](https://www8.garmin.com/manuals/webhelp/GUID-900F784C-8371-433B-B263-67611C27A94C/EN-US/ECHOMAP_UHD2_6_7_9xsv_%28Touch%29_OM_EN-US.pdf)

| Level | Planned result | Required evidence/hardware |
| --- | --- | --- |
| D0 — direct Wi-Fi discovery | S22 joins the plotter's own network; read-only probe reports network association, reachable plotter endpoint and observed service/data separately | Powered exact UHD2 and S22 at the boat; no claimed API or sonar until packets and decoded fields are verified |
| D1 — files | Import/export waypoints/routes/tracks and verify on the Garmin | Existing supported GPX/ActiveCaptain/card workflow; exact-device round trip and safe merge |
| D2 — numeric instruments | Position, speed/course, numeric depth/temp and real heading if supplied | Added NMEA 2000 network/interface or another documented real feed; sender and source quality established |
| D3 — recordings | Replay supported Garmin RSD, annotate structure/catches, relate ping time to track | Representative user-owned recording; desktop decoder and channel/calibration validation |
| D4 — live imagery | Live sonar/side-scan pane and time-aligned annotations | A demonstrated accessible stream, protocol/decoder and sustainable latency; **not established** by this repo |
| D5 — plotter-hosted/control | App view on plotter or supported settings/route handoff | Exact-model supported interface; no existing implementation or capability assumed |

The current UHD2 manual documents sonar sharing **between compatible chartplotters** and separately phone use through ActiveCaptain. That is not a documented third-party phone sonar stream. Garmin's public ActiveCaptain developer offering covers Community points/reviews, not a live UHD2 sonar SDK. [Garmin wireless sharing](https://www8.garmin.com/manuals/webhelp/GUID-900F784C-8371-433B-B263-67611C27A94C/EN-US/GUID-301B2C27-086B-4F67-B85F-395D88183AE3.html) · [ActiveCaptain developer scope](https://developer.garmin.com/active-captain/mobile/)

### D0 direct Wi-Fi experiment — preferred first test

Only a **local** device can test this. A remote assistant, GitHub build token, or Expo account cannot connect to a plotter at the boat. The S22 (and later iPhone) must be physically in range with the UHD2 powered on. On the UHD2, enable its Wi-Fi network using the documented ActiveCaptain setup; join that SSID from the S22. Do not format a card or modify user data just to probe connectivity. [Garmin ActiveCaptain setup](https://www8.garmin.com/manuals/webhelp/GUID-900F784C-8371-433B-B263-67611C27A94C/EN-US/GUID-CDC5E56B-3D10-43C3-92AC-1C2317FFA651.html)

Implement a dedicated **read-only, user-initiated** diagnostic in a development build: report phone Wi-Fi association and local IP/gateway; contact only the explicitly identified plotter/gateway IP with bounded timeouts; record advertised service names, protocol/version and response metadata without credentials or private chart/user data. No network-range scan, exploit attempt, writes, pairing bypass or guessed command. Keep probe observations local by default and redact SSID, MAC, token and precise location in any shareable report. If discovery needs packet inspection, obtain a separately consented, narrowly scoped capture on the owner's local device; protect it as private evidence, not a checked-in fixture.

Display four distinct states: `Wi-Fi connected`, `plotter endpoint reachable`, `supported read-only data decoded`, `live sonar decoded`. Never promote a lower state into the next one. Record exact model/firmware, phone/OS, network topology, endpoints, service names, fields, source timestamps, disconnect behavior and negative results. Compare any decoded values on the UHD2 screen; a reachable socket without a documented or validated payload is **not** integration. If no usable feed is exposed, stop the Wi-Fi experiment and choose knowingly between an added read-only NMEA interface for numeric data, optional GPX exchange for routes, or keeping the Garmin as the live sonar display. Do not imply the current power+transducer wiring already provides NMEA to the phone.

### D1 optional file workflow

If the owner elects file interoperability after the direct experiment, back up existing Garmin data with `Save All to Card` to a separate private card/file. For third-party waypoints/routes choose `Where To → Manage User Data → Data Transfer → File Type → GPX`; create uniquely named synthetic test data away from private marks; export only the test area where supported. For any return import, review first and choose `Merge from Card`, **never** `Replace from Card` for the experiment. Do not request a Garmin download as a condition of D0. [UHD2 user-data manual](https://www8.garmin.com/manuals/webhelp/GUID-900F784C-8371-433B-B263-67611C27A94C/EN-US/ECHOMAP_UHD2_6_7_9xsv_%28Touch%29_OM_EN-US.pdf)

PlotDeck export -> deliberate share/file selection -> supported ActiveCaptain/card import -> user synchronization -> visually verify on plotter. Reverse flow imports a plotter export into a PlotDeck review inbox. Back up existing user data; merge a clearly named test route, never replace the library. Record lost fields: our thrust bounds, authority, dwell and arrival actions do not become Garmin motor commands.

Test one waypoint and a three-point route, then a track; names, order, coordinate precision, unit display, duplicates and export-back comparison. Direct share-sheet convenience is separately tested on both OSs; use a documented file/card path if app-to-app handoff is unavailable. Opening another app must not background an active controller without a deliberate safe transition. Earlier official GPX research is retained in [the prior integration study](../trolling-companion/06-expo-and-garmin-integration.md); the exact phone/plotter workflow remains an on-device test.

### D2 numeric data with open-source components

Preferred experiment: actual transmitting devices -> properly installed NMEA 2000 backbone/interface -> Signal K server -> read-only phone adapter. CANboat can help decode PGNs; it is tooling, not a phone radio connection or a source of measurements the boat lacks. [Signal K](https://signalk.org/specification/1.7.0/doc/), [CANboat](https://github.com/canboat/canboat)

Candidate inputs to validate: GNSS/position 129029/129025, course/speed 129026, heading 127250, depth 128267 and environmental temperature when actually transmitted. Do not confuse a PGN listed in a manual with a populated, calibrated feed on this installation. Motor-bank energy requires its own transmitting monitor.

`SensorAdapter` exposes value/unit/reference, source identity, acquisition/receipt time, uncertainty/validity and disconnection. Normalize Signal K's units; preserve magnetic/true heading and depth reference. Explicit source selection prevents bouncing between phone/plotter/gateway GPS. On source loss, show a new source/uncertainty only after policy validation; no silent control-source swap mid-route.

Boat-network installation is separate from motor access. No Pi/gateway purchase to implement charting, crew or the Android motor module. If later selected, specify electrical isolation, termination, fusing and secure local connectivity before connecting hardware; disable write/control operations in the phone adapter and upstream gateway configuration where possible.

### D3 recorded sonar and side-scan

Evaluate PINGVerter on an actual UHD2/GT56 recording before committing to a format. Upstream documents Garmin RSD conversion and a synchronized playback project with manifest, ping CSV, frame index, raw samples and channel previews. This is a useful starting point, not proof that every GT56 channel/file version is correctly decoded. [PINGVerter](https://github.com/CameronBodine/PINGVerter)

Prototype conversion runs locally on a desktop, sandboxed and resource-limited; phone imports an indexed bundle. Proposed bundle: source hash, decoder version, channel descriptors/units/range, ping timestamps/positions, chunk index and sample arrays. Validate source timestamps, no-data, byte order, sample widths, transducer offsets, gain interpretation and missing channels against the plotter view. Retain unsupported bytes/metadata for research rather than assigning guessed meanings.

Phone viewer: chart plus waterfall, channel selector, scrub/play/pause, zoom/range, ping readout, annotation and capture export. Each view says Recorded and names recording/time. Mapping a side-scan target requires heading, slant/ground-range assumptions and offsets; without them show a track-associated annotation/uncertainty, not a falsely exact seabed coordinate. Heavy mosaics run later on desktop, not while controlling the motor.

### D4 live imagery experiment

Use the D0 direct Wi-Fi result to decide whether an accessible exact-device live interface exists. If it does, collect a real frame fixture and measure decoding/time alignment before enabling a live pane. Define latest-frame queues, per-channel source time, dropped-frame counters and latency; prioritize motor/status over imagery and pause on thermal/load pressure. If access is absent, retain the native plotter for live sonar; D1 file exchange and D3 recorded playback remain optional independent paths. No indefinite delay of core app delivery.

Other brands implement a `ChartplotterAdapter` with independently tested D1–D5 flags. Shared Wi-Fi, similar files or a related model cannot automatically enable higher integration levels. Never pipe sonar-derived suggestions directly into propulsion.

## 4. Voice implementation

Use a native speech adapter with capability discovery. Android exposes on-device recognition availability; Apple's recognizer exposes on-device support. Verify the installed language/model and airplane-mode behavior on both actual phones. A platform API's existence does not prove a reliable always-listening session. [Android SpeechRecognizer](https://developer.android.com/reference/android/speech/SpeechRecognizer), [Apple on-device support](https://developer.apple.com/documentation/speech/sfspeechrecognizer/supportsondevicerecognition)

Pipeline: explicit listening session/wake mechanism -> local transcription -> constrained intent parse -> disambiguation -> local authorization -> action -> concise TTS. Control requests pass the native arbiter; recognition itself never gets a socket. An optional wake-word engine requires a separate package/accuracy/power choice, not an implied Expo feature. Until qualified, use push-to-talk/headset activation while retaining touch controls.

Bind a confirmation to intent hash, arguments, authority epoch and short expiry; changing route, connection, recipient or audio session invalidates it. Accept stop requests through the fastest available local path without dialogue; do not claim voice is an independent emergency stop. Account for wind, engine noise, Bluetooth headset profiles, calls, TTS echo and accents. Background listening is optional and disabled unless tested; foreground instructions must state that limit.

No ambient recording/archive by default. Voice note recording is a separate deliberate action. If offline recognition is unavailable, explain it and offer touch/text; cloud transcription/conversation requires a separate opt-in and is never essential to stopping or navigation.

## 5. Energy implementation

`PhoneEnergyAdapter`: Expo Battery for supported level/charging/low-power data, native thermal status where available. Store unknown when the OS cannot report a field. Sample gently, observe drain over a stable window, then estimate a broad runtime band. Charging, screen-brightness change, new sonar workload and temperature invalidate simple extrapolation.

Proposed phone alerts: 30% advisory, 20% low, 10% critical, configurable with hysteresis. Qualification may choose stricter reserves. Conservation reduces optional animation/radar/media work; it never silently loosens command/sensor deadlines. Critical power blocks new automated legs and prompts the tested takeover/stop policy while preserving local controls.

`BoatEnergyAdapter`: explicitly configured source/monitor for trolling, house and starting banks. Record voltage/current/SOC, temperature, capacity/chemistry, calibration, sign convention and sample age. If a shunt/BMS is absent, show “Motor battery telemetry unavailable”; allow a manually entered starting estimate only when conspicuously labeled manual/unverified, never as a control-grade measurement.

When reliable inputs exist, estimate energy to a chosen reserve and runtime using representative load with uncertainty. Near-zero load, charging, unknown usable capacity or rapidly changing hold load suppresses confidence. Holding in current may consume substantial power; trolling runtime is not vessel return range. All battery integrations are read-only. Select a monitor only after the user chooses that experiment; the present Bluetooth map does not establish battery telemetry.

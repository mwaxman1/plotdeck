# Product and experience specification

Version 4.1 · Personal coastal/saltwater build · Target requirements; actual implementation status is in the repository README and test reports

## 1. Product promise and scope

PlotDeck combines coastal planning charts, a private fishing library, multi-waypoint routes, trip/catch records, weather/tides, hands-free assistance, power awareness and live friends in one phone app. It adds supervised motor control only on device/profile combinations with demonstrated command and state behavior. It remains useful offline and without a connected motor or Garmin.

Initial equipment: Samsung Galaxy S22, Riptide Terrova MNK-1363708 with i-Pilot app and existing remote, Garmin ECHOMAP UHD2 92sv (010-02687-00) plus GT56. The Garmin has no NMEA 2000 backbone connected. Android and iPhone remain requirements; the first iPhone model remains to be recorded. The selected U.S. coastal pilot is OBX/NE-NC (Oregon Inlet to Cape Hatteras, plus Albemarle/Pamlico sounds). No new hardware purchase is implied.

This iteration is personal and noncommercial. No public social network, payments, sales dashboard, subscriptions, manufacturer marketplace, unattended boat operation, public motor-control API or replacement of the boat's independent navigation equipment. The comprehensive feature scope below is staged, not all required for the first bench build.

## 2. User journeys and information architecture

Primary tabs: **Chart, Trips, Library, Crew, Boat** until task-based findability testing supports a change. A compact persistent status rail prioritizes local/simulated/live mode, position age and motor authority; phone power, network and Bluetooth details are one tap away and escalate when degraded. Weather is a chart sheet plus dedicated detail screen. Qualified motor controls would occupy a collapsible dock on Chart and a full panel under Boat. No screen transition hides an active motor warning or stop/takeover affordance. The visual and on-water quality contract is in [07](07-visual-and-ux-quality.md).

| Screen | Main actions | Required empty/failure behavior |
| --- | --- | --- |
| First run | Local-only start, units, boat profile, permissions when used, simulation tour | No mandatory account, motor pairing, microphone permission or network before exploring |
| Chart | Pan/zoom, north/course orientation, own-ship, layer selector, inspect feature, mark, measure, draft route | Missing coverage, overzoom, stale GPS and simulated position are obvious; no invented ocean depths |
| Route editor | Tap/coordinate entry, reorder, undo, leg types, point actions, preview/save | Invalid coordinates and conflicting edits remain drafts; no motor command from editing |
| Navigation review | Joining leg, corridor, source quality, remaining distance/ETA, arrival settings, authority request | Unsupported execution produces advisory guidance, not a hidden downgrade to button automation |
| Motor panel | Connection profile, manual steering/speed, prop state, hold/heading where supported, stop | Unknown prop state is visible; inability to confirm off produces takeover instructions |
| Trip/catch | Start trip, effort timer, mark/catch, photo/note, end/review/export | Saving remains local and works offline; unknown species/conditions are not guessed |
| Library | Search/filter/folders, routes/marks/catches/tracks, GPX import/export | Import review, explicit duplicate/conflict handling, recoverable user deletion |
| Weather/tides | Time scrubber, stations, wind/wave detail, tide/current plots, marine alerts | Provider, issue/valid time, station/datum and stale/no-coverage state always accessible |
| Crew | Private session, invite/approve, publishing controls, boat markers, selected shares | Joining does not start location publishing; disconnected positions are last-known |
| Boat | Motor, Garmin/files, instrument sources, battery banks, diagnostics | Show actual connection level and missing hardware, never an unsupported “fully integrated” badge |
| Offline manager | Region/zoom selection, size/headroom, resumable download, verification/rollback | A partially downloaded pack never reads “ready”; active trip pack cannot be silently evicted |

### A full fishing day

Before departure: download a chosen coastal region, check chart lineage and coverage, cache tides/weather, build a six-stop trip with separate manual-transit/trolling legs, set phone reserve and optionally start an expiring crew session. On the water: record track, inspect depth sources, mark catches by voice, review a short motor segment before arming, and retain normal vessel navigation/physical control. Afterward: end sharing, review catches against effort and conditions, annotate recorded sonar where available, export selected records and sync only when enabled.

## 3. Functional requirements

IDs below are normative for the build. “Qualified” means demonstrated on the actual hardware/software profile; it is not a commercial certification gate. Detailed contracts live in documents 02–04; tests and work packages are in 05.

### Foundation and boat experience — T-FND

| ID | Requirement |
| --- | --- |
| FND-01 | Launch without an account/internet; distinguish local-only, connected and conspicuously simulated operation throughout the UI |
| FND-02 | Support S22 and iPhone layouts, portrait/landscape, safe areas, scalable text, screen-reader labels, high contrast and color-independent state cues |
| FND-03 | Provide day/night palettes and an optional large-target fishing mode; controls at least 48 logical units, with larger stop/manual controls; no precision swipe required to stop |
| FND-04 | Boat profile stores name, hull draft/air draft, device offsets, units, motor/controller identity, tested profile and independent control method; unknown physical values remain unknown |
| FND-05 | Permission denial/revocation degrades only affected features; preserve local data and navigation context through restart and display an explicit recovery review, never auto-resume motion |
| FND-06 | Use a coherent chart-first visual system with day/night semantics, information hierarchy, honest loading/empty/stale/failure states, and one primary action per screen; validate rendered results on S22 and iPhone rather than only checking style constants |
| FND-07 | Verify key tasks in planning, fishing and review contexts with outdoor readability, large text, screen readers, reduced motion and interruption recovery; record usability defects and retest before trial-ready claims |

### Charts and chartplotting — T-MAP

| ID | Requirement |
| --- | --- |
| MAP-01 | Render coastline, charted depth areas/contours/soundings, hazards, rocks/wrecks, aids, channels and restrictions where the chosen chart source supplies them; inspect object attributes/source |
| MAP-02 | Layer controls for base chart, depth shading, marks/routes/tracks, crew, weather and later sonar-derived layers; overlap selection lists candidates rather than silently picking one |
| MAP-03 | Display chart region, source, edition/update, scale/overzoom, depth unit and vertical datum; coverage gaps and incomplete portrayal are explicit |
| MAP-04 | Download regional packs including style/fonts/sprites/query metadata; estimate size, pause/resume, verify, update atomically, retain rollback and protect active-trip coverage |
| MAP-05 | Own-ship position includes accuracy and age; heading/course are distinct; offer north-up/course-up, recenter, compass, scale bar and units without changing control guidance |
| MAP-06 | Measure distance/bearing, enter coordinates with format preview, display range rings and inspect current/remaining route distance and advisory ETA with stated speed assumptions |
| MAP-07 | Screen planned route geometry for known land/hazards/clearance limits where data are adequate; label unchecked portions; no “safe route” guarantee or automatic ocean routing |
| MAP-08 | Keep charted depth, measured transducer depth and tide-adjusted estimate separate. Disable derived clearance when draft, datum, quality or offset is missing/incompatible |

### Multi-waypoint routes and tracks — T-RTE

| ID | Requirement |
| --- | --- |
| RTE-01 | Build 1–100-point ordered routes with insertion, drag/reorder, reverse draft, undo/redo, duplicate, names, folders, tags and immutable saved revisions |
| RTE-02 | Every leg declares manual/advisory transit or qualified low-speed execution; record target envelope, arrival action/radius and optional dwell. Unsupported actions block arming |
| RTE-03 | Before start/resume/skip, review joining leg, corners, coverage, source freshness and authority. Active geometry is frozen; edits create a new draft |
| RTE-04 | Show next point, cross-track error, distance, progress and quality; use qualified consecutive-fix arrival logic and reject overlapping uncertainty/arrival zones |
| RTE-05 | Record timestamped source-aware tracks; keep raw observations separate from display simplification; track-to-route creates a reviewable draft, not immediate execution |
| RTE-06 | Import/export GPX waypoints/routes/tracks with bounds/unit/order checks, preview, duplicate strategy and metadata-loss report; never silently truncate |
| RTE-07 | Support completion, manual pause, abandonment, recovery and waypoint skip with deliberate confirmation; no automatic resumption after crash, reconnect or cloud change |
| RTE-08 | Shared route snapshots fork into local drafts. Timed departures and weather advice cannot start propulsion; “follow friend” follows the map camera, not the motor |

### Motor control — T-MTR plus T-PRO

| ID | Requirement |
| --- | --- |
| MTR-01 | Pair/select the exact motor, show transport/profile/connection status, and prevent ambiguous wrong-device or competing-controller attachment |
| MTR-02 | Reuse all eight observed button identities through a validated semantic encoder; unsupported transactions remain disabled with a reason |
| MTR-03 | Manual steering has bounded press/release behavior; speed changes respect demonstrated steps/limits; reject stale/duplicate non-idempotent requests |
| MTR-04 | Distinguish requested, queued, written, acknowledged and observed state. A socket write or button event is not proof of current thrust/prop state |
| MTR-05 | Stop cancels route/pending movement immediately and uses only an established off/cancel-mode transaction; never blindly retry a toggle; persist an unconfirmed-stop warning |
| MTR-06 | One local authority owner; physical-remote takeover revokes app motion authority and prevents automatic reassertion. New authority needs local consent |
| MTR-07 | Calls, suspension, lock, Bluetooth loss, stale sensors, native/JS stalls and reconnect have explicit tested behavior; no phone-only claim of motor-side fail-safe |
| MTR-08 | Enable supervised route execution only for a profile with adequate sensing, manual commands, reliable stopping/takeover and demonstrated interruption behavior; otherwise simulator/advisory-only |

### Fishing and private library — T-FSH

| ID | Requirement |
| --- | --- |
| FSH-01 | Trip/effort sessions record boat, chosen crew aliases, target species, method and durations including zero-catch periods; calculate catch-per-effort only from comparable records |
| FSH-02 | One-action/voice catch capture preserves request-time location, accuracy and time; later fields include species/count, size/units, kept/released, bait, rig, technique and notes |
| FSH-03 | Attach photos/audio notes; retain original privately, strip location metadata from shared derivatives, allow edits without replacing original event position/time |
| FSH-04 | Mark structure, bait, productive spots and no-go notes with tags, ratings, depth source and tide relevance; search offline by area/name/tag/species/trip |
| FSH-05 | Trip replay aligns tracks, catches, recorded conditions, energy and optional sonar by original timestamps; private personal heatmaps never become public by default |
| FSH-06 | Export user-owned records and media references in documented formats; archive/recover deletions and backup/restore locally. No AI-derived “legal to keep” determination |

### Weather, tides and coastal conditions — T-WEA

| ID | Requirement |
| --- | --- |
| WEA-01 | Regional wind/gusts, waves/swell/period where available, precipitation, visibility, pressure and temperatures; unavailable variables have explicit no-data states |
| WEA-02 | Preserve observation, forecast issue/valid/retrieval times, provider and coverage; direction conventions show wind/wave “from” versus current “toward” |
| WEA-03 | Plot station-specific tide heights and current predictions separately; distinguish predictions/observations, station/bin, datum, timezone and representativeness |
| WEA-04 | Cache selected forecasts/predictions for the trip; offline banners explain no new warnings/radar. Age each product independently and label stale data |
| WEA-05 | Marine alerts intersect current position and planned route region; handle issue/update/cancel/expiry and coverage gaps; no alert response is not an all-clear |
| WEA-06 | Compare departure windows and advisory limits; optional provider-backed radar/lightning layers state latency/coverage. Weather can warn/propose drafts but never command a motor |

### Voice and hands-free — T-VOC

| ID | Requirement |
| --- | --- |
| VOC-01 | Push-to-talk and a qualified foreground hands-free session with visible listening status, hardware/headset fallback and immediate disable; microphone use is explicit |
| VOC-02 | Local intents mark spot/catch, add note, inspect chart/tide, read status and locate a saved item; bind capture time to the request, not the end of transcription |
| VOC-03 | Motion requests require locally armed authority plus action-specific readback and expiring confirmation. Stop intent preempts queues without a confirmation dialogue |
| VOC-04 | Disambiguate names, units, negation and incomplete phrases; ordinary “yes” cannot confirm an unrelated/stale action; route edits remain drafts |
| VOC-05 | Require tested on-device recognition for offline core commands; if unavailable, show text/touch fallback rather than silently uploading audio |
| VOC-06 | Suppress TTS/crew-message feedback into recognition; audio interruption/headset loss cancels pending motion confirmation and announces degraded listening where possible |
| VOC-07 | Voice sharing reads back audience and location disclosure before transmission; optional conversational assistance may explain/propose but has no raw transport or actuator access |

### Phone and boat energy — T-PWR

| ID | Requirement |
| --- | --- |
| PWR-01 | Phone charge, charging, low-power and available thermal state with source/time; estimate runtime as a range from observed session drain, not a guaranteed return time |
| PWR-02 | Normal/conserving/critical modes reduce optional map animation, media, radar and uploads before essential control; source-loss and reserve alerts have hysteresis |
| PWR-03 | Model separate trolling/house/start banks, chemistry/capacity and actual monitor; unknown motor battery measurements remain unavailable, not inferred from phone charge or thrust |
| PWR-04 | Read validated voltage/current/SOC/temperature/alarms with source freshness; energy-to-reserve/runtime needs trustworthy capacity/load and uncertainty; no lithium SOC from voltage alone |
| PWR-05 | Read-only energy integrations, no BMS/charger/relay writes. Critical power prevents a new automated leg and invokes the qualified takeover policy during activity |

### Sharing with friends — T-CRE

| ID | Requirement |
| --- | --- |
| CRE-01 | Invitation-only authenticated crew sessions; joining does not publish position. Default expiry is trip end or eight hours, whichever comes first; extension is explicit |
| CRE-02 | Each publisher chooses audience, data categories and exact/approximate/delayed position. New members do not silently gain existing publisher access |
| CRE-03 | Show named boat markers with uncertainty/sample age; one nominated publisher per boat; receive-only friends/family supported. Never label these AIS targets |
| CRE-04 | Share selected catches/marks, immutable route snapshots, status/check-ins and rendezvous proposals with pending/accepted/delivered/acknowledged states |
| CRE-05 | Pause/leave/block/revoke, remove live positions after expiry and strip EXIF/private fields. Warn that precise position can reveal fishing spots even when catch coordinates are hidden |
| CRE-06 | Target moving updates about every five seconds, stationary every 15 under healthy conditions; stale/disconnected state is explicit, with no synthetic movement on reconnect |
| CRE-07 | Durable selected shares reauthorize on reconnect; live positions coalesce rather than replay a trail. Internet is required for separated boats; no promised offshore mesh or emergency service |
| CRE-08 | No crew role/message/shared route can steer, arm or mutate an active route. Public discovery, anonymous tracking links, continuous group audio and nearby offline exchange are later optional work |

### Garmin and other marine devices — T-DEV

| ID | Requirement |
| --- | --- |
| DEV-01 | Model capabilities independently: file exchange, live numeric instruments, energy, recorded sonar, live imagery, plotter display/control; qualify each exact model/firmware |
| DEV-02 | Round-trip user-approved Garmin GPX through a supported file/ActiveCaptain workflow, preview merge/order and preserve plotter backups; no overwrite by default |
| DEV-03 | Optional read-only Signal K adapter for real instrument sources; no live NMEA claim with only the current power/GT56 wiring; mark invalid/stale/disconnected feeds |
| DEV-04 | Import representative Garmin RSD through a bounded desktop conversion experiment; playback chart/sonar with channels/time/source and annotation, never label recordings live |
| DEV-05 | Live sonar/side-scan is a separate access-and-performance experiment; split views, backpressure and alignment contracts are specified but disabled without a real stream |
| DEV-06 | Other plotters use the same capability/provider contracts; a brand/model match or shared Wi-Fi alone cannot enable control, imagery or an embedded app |

### Reliability and operations — T-OPS

| ID | Requirement |
| --- | --- |
| OPS-01 | Local transactions/outbox, crash-safe migrations and restore tests; no data or motor dependence on cloud login, live internet or a subscription check |
| OPS-02 | Bounded workloads and source queues; control/recovery remain responsive under map, audio, sonar and media load; background behavior is explicitly qualified |
| OPS-03 | Imports/provider/crew messages are untrusted; bounds, parser limits, authentication/authorization and metadata redaction prevent data injection or control authority transfer |
| OPS-04 | Private diagnostic exports with build/profile/source ages; no raw audio, exact locations, tokens or full phone logs in default analytics; raw Bluetooth evidence stays private |
| OPS-05 | Pin native/dependency versions, separate simulation/live builds, private EAS distribution and rollback; no live-session OTA/reload or remotely altered control policy |

## 4. Voice interaction examples

“Mark a catch” saves a timestamped local event immediately, then asks for species optionally. “How much trolling battery is left?” reports a qualified monitor reading or says it is unavailable. “Take us to Reef Three” creates/selects a draft, reads back its joining leg and requires an armed, supported execution session before a distinct confirmation. “Stop motor” bypasses dialogue but still cannot claim off until observed. “Share this spot with our crew” names the current audience and whether exact coordinates are included before asking to send.

No chat message, quoted speech, weather bulletin or spoken TTS is itself operator intent. Use a finite vocabulary/state machine for control; free-form reasoning is limited to explanatory/advisory output.

## 5. What constitutes a usable personal build

Minimum integrated build: local regional charts, route/library/catch persistence, phone power, voice logging, two-person live sharing when online, and honest connected/simulated motor modes. Add qualified Android manual control as soon as the native protocol contract passes; do not hold the rest for iPhone motor access or Garmin imagery. Multi-waypoint automation is a subsequent supervised capability, not a synonym for route drawing. Richer sonar, radar/lightning, hardware battery monitors and additional plotters expand through the same tested contracts.


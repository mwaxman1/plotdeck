# Bluetooth evidence and motor-control contract

Version 4.0 · Personal build · Reviewed source commit `c9d40eebee52e4fac06125cc878473d31d857641`

Historical evidence review: WP-00 later audited the captures and corrected direction. Read `docs/test-results/protocol-audit.md` and `docs/test-results/protocol-profile.json` for current verified findings; the live send/stop contract and actual Android/iPhone access remain unproven.

## 1. Reuse the mapped foundation

The repository's [protocol document](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/docs/protocol.md) reports eight distinct button codes, reproduced in a shuffled verification run, with a silent null-tap negative control. The [tap log](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/evidence/tap_log.jsonl) contains nine `map` entries including null, eight `verify` entries, and eight earlier `drive-first` entries. Keep the earlier run separate because its coordinates differ.

Treat the repeated mapping as an existing research result to reproduce from its recordings. Do not ask Mike to repeat BLE scanning. This review read source and log text, but did not independently decode the three binary captures or verify physical behavior.

| Item | Repository evidence | Build interpretation |
| --- | --- | --- |
| Phone app | `com.joi.iPilot`; user also confirms i-Pilot | Exact family known; installed numeric app/OS/controller versions still belong in fixture metadata |
| Transport | Classic BR/EDR; RFCOMM PSM `0x0003` | Android native RFCOMM candidate; PSM is not a hard-coded RFCOMM server channel |
| SDP identifiers | SPP `00001101-0000-1000-8000-00805f9b34fb`; vendor `00000000-deca-fade-deca-deafdecacaff` | Inspect advertised service records; establish which service the vendor actually opens |
| Reconnect | Multiple HCI handles observed | Never bind identity to a capture handle; also track handle reuse by connection epoch |
| Button field | Byte index 10 in `dbff1901…` | Existing mapped field; frame direction and full outbound lifecycle still require audit |
| Pairing | Bonded; a capture reports no BR/EDR encryption | Do not generalize to all sessions or disable security to reproduce it; record negotiated security |
| Menu functions | Explicitly not mapped | Cruise, Go To and iTracks are not available capabilities yet |
| Trailer/header | Semantics explicitly not decoded | Do not invent checksum, length, acknowledgements or reliable replay rules |

### Observed button identities

| Repository label | Byte | App semantic, pending send/state validation |
| --- | --- | --- |
| `steer_left` | `0x11` | Left input; determine hold/release and resulting turn behavior |
| `steer_right` | `0x22` | Right input; determine hold/release and resulting turn behavior |
| `speed_up` | `0x33` | Increment input, not an absolute thrust command |
| `speed_down` | `0x44` | Decrement input; step size and limits need measurement |
| `prop_toggle` | `0x55` | Toggle, not unconditional OFF |
| `speed_preset` | `0x69` | Preset input; do not assume its resulting thrust |
| `anchor` | `0x99` | Spot-Lock-related input; engagement/exit/status must be established |
| `heading_n` | `0xbb` | Heading/AutoPilot-related input; **not** evidence of an absolute north-heading command |
| idle/routine | `0xf1` | Reported routine value, not a user movement intent |
| steer modifier | `0xff` | Reported steer-active modifier, not another standalone button |

Reported frame shapes, retained verbatim as research fixtures rather than instructions to transmit:

```text
d9ff6b01 ...                                      reported heartbeat
d9ff0b01 5002 0100 <V> b5                          reported press/state frame
dbff1901 5001 0800 <seq> 15 <C> 0000000000 6f       mapped button frame
```

The document labels the last shape motor-to-phone, but the decoder audit below makes that direction disputed. `V` is reported as values 0–3; the meanings released/pressed/sustained/latched must be independently checked, not inferred from the small number of possible values. Preserve raw bytes, original flags and record offsets in fixtures.

## 2. Concrete source-audit findings

These are implementation work items, not reasons to discard the mapping.

| ID | Finding from inspected code | Required resolution |
| --- | --- | --- |
| BT-A1 | `acl_rows()` uses `host->ctrl if fl & 1 else ctrl->host`. Android's snoop writer sets bit 0 for **incoming** ACL data | Correct/validate labels against capture flags and an independent decoder. If recordings use the standard convention, the current directions are reversed. This may move the mapped button frame to the outbound side; do not declare that proven until replay |
| BT-A2 | `reassemble_l2cap()` has a single pending fragment buffer for a handle, without separating simultaneous directions; disconnect events are not applied to handle lifetimes | Reassembly keyed by connection epoch, handle and direction; track channel state. Test interleaved fragments, reconnects and handle reuse |
| BT-A3 | `rfcomm_frames()` advances over header/payload but does not explicitly consume/check trailing FCS; `rfcomm_payload()` accepts only control `0xEF` and does not interpret credit-based UIH variants | Validate framing against independent dissection. Implement FCS, P/F and credit handling in the **capture decoder** where applicable, rather than silently concatenating malformed frames |
| BT-A4 | Timestamp prose attributes a year-4026 result to Samsung and recommends time-of-day matching. Standard Android snoop adds an epoch offset | First normalize using the actual capture format and timezone. Record any residual device offset; correlate dated windows and monotonic evidence, not time-of-day alone across days |
| BT-A5 | The generic decoder reports frames but has no automated eight-button/null correlation assertion | Add a reproducible verification command with explicit pass/fail, per-tap frame offsets, direction and unexpected-code output |
| BT-A6 | Driver `preflight()` checks connection once. The tap loop does not check foreground or connection before each tap, require a separate arming confirmation, compare post-tap state, or confirm final prop OFF | Do not run it as a guarded controller. Keep it as historical research tooling; if reused, fix those gaps first. The current CLI also lets `--probe` coexist with actuator arguments |
| BT-A7 | Safety prose suggests prop-clear/trailer testing while the driver's opening warning says not to run out of water; prose mentions 80–112 lb whereas the supplied motor SKU was identified as 55 lb | Reconcile against the actual motor and manufacturer operating conditions. Prop-clear alone is not authorization to run dry. Use no-motion inspection until the operator approves the correct setup |

Primary references: [repo decoder](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/tools/ipilot_decode.py), [repo driver](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/tools/ipilot_drive.py), [repo safety](https://github.com/mwaxman1/plotdeck/blob/c9d40eebee52e4fac06125cc878473d31d857641/docs/safety.md), [Android snoop implementation](https://android.googlesource.com/platform/system/bt/+/c110eca93d69fc336a81360fc22a1e439297f634/gd/hal/snoop_logger.cc). The latter establishes incoming-bit and epoch conventions; capture-specific conclusions still need replay.

### Offline reproduction deliverable

1. Pin the repo commit and hash each original capture/log. Originals remain immutable and private.
2. Validate file magic/version/datalink, original/captured lengths, dropped-record metadata and truncation; fail visibly on incomplete evidence.
3. Independently dissect with a pinned Wireshark/TShark version and compare transport, directions and payload bytes to the corrected Python output. No motor connection is required.
4. Reproduce all eight map and verify labels; verify null has zero mapped events in its defined window. Record window boundaries, clock offset and event multiplicity. Do not select only the matching event while ignoring unexpected codes.
5. Include synthetic fixtures for direction 0/1, timestamp rollover, reconnect, interleaved fragments, truncated packets, multiple RFCOMM frames and stream split/coalescing.
6. Export a redacted `protocol-profile.json` and `verification-report.json` with provenance and unresolved fields. The report must distinguish “button identity reproduced” from “independent command execution tested.”

HCI/L2CAP/RFCOMM parsing is for offline research. An Android `BluetoothSocket` provides an RFCOMM **payload byte stream**; the app must not transmit snoop headers, HCI handles or L2CAP wrappers.

## 3. Android transport implementation

Create `modules/plotdeck-motor/android` in Kotlin using the Expo Modules API. One foreground-service/session owner handles the socket, parser, watchdog, authority and bounded write queue; React renders snapshots and sends typed requests. No JavaScript timer is responsible for steering release.

Use normal bonded-device selection and SDP-backed RFCOMM connection. Cancel discovery before connecting; run blocking I/O off the UI thread; support cancellation and a bounded connect deadline. Start with the documented secure connection facility and report pairing/security failures; do not fall back silently to insecure sockets, hidden APIs or a guessed channel. Android documents RFCOMM socket access and service-UUID matching. [Android connection API](https://developer.android.com/develop/connectivity/bluetooth/connect-bluetooth-devices)

The first native build opens a selected connection and records incoming stream boundaries without sending actuator data. If non-actuating session initialization is necessary, add only the evidence-backed initialization profile. Establish version/identity, handshake, keepalive timing, sequence behavior, acknowledgement and teardown before introducing movement writes. Vendor app and PlotDeck must not silently compete for a connection.

Protocol profile fields: `profileId`, capture hashes, tested motor/controller/app/OS versions, selected SDP UUID, frame grammar, maximum frame size, direction evidence, sequence policy, known status fields, safe initialization, keepalive rules, supported intents, release/off behavior and validation results. Unknown fields are absent/unsupported, never permissive defaults.

The encoder accepts only established semantic commands. It may implement relative button pulses after their full press/release transaction is demonstrated. It may not advertise absolute speed, heading or desired mode unless there is a verified mapping and feedback path. Unknown firmware is diagnostic-only until explicitly tested.

## 4. iPhone transport is its own early proof

Apple's Core Bluetooth supports GATT over LE and certain Classic transports; this is not evidence that arbitrary Android RFCOMM/SPP streams are available through that API. External Accessory supports compatible MFi accessories and protocol sessions, subject to the accessory's supported/authorized protocols. [Apple GATT-over-Classic explanation](https://developer.apple.com/videos/play/wwdc2019/901/), [External Accessory](https://developer.apple.com/documentation/externalaccessory?changes=la).

On a real available iPhone, record what the motor exposes through permitted Core Bluetooth discovery and External Accessory enumeration. Do not invent a protocol string from the vendor UUID. If a supported session exists, implement a Swift transport behind the same semantic contract and run the same tests. The manufacturer's iOS app working does not establish that our app has the same access.

Decision outcomes: direct iPhone motor transport demonstrated; iPhone app works but motor controls remain disabled; or a separately approved local gateway experiment. A gateway is not the default and does not solve missing motor semantics. Never represent a cloud relay or a friend's phone as an automatic substitute controller. Both platforms can implement charts, logging, voice information and crew sharing regardless of motor transport outcome.

## 5. Command authority and state

Every motor field is an observation: `{value, source, observedAtMonotonic, age, validity}`. Button events do not prove current prop, thrust, steering angle, hold mode, battery, GPS or heading. Unknown state remains unknown.

```text
DISCONNECTED -> CONNECTING -> CONNECTED_UNVERIFIED -> READY_DISARMED
READY_DISARMED -> ARMED_MANUAL -> EXECUTING_ROUTE
active state -> STOP_REQUESTED -> READY_DISARMED (only after verified outcome)
any connected state -> FAULT_TAKEOVER_REQUIRED (ambiguous outcome/stale safety state)
reconnect -> CONNECTED_UNVERIFIED (never automatic motion resume)
```

Arming is local, explicit and scoped to the current connection epoch, tested profile and operator session. Exactly one source owns motion: manual operator or armed route engine. Voice only submits intents to that owner. A remote takeover cancels our authority and pending commands; the app must not fight the remote. Shared files, weather, AI, friends, server messages and push notifications have no actuator authority.

### Critical semantics

- **Stop:** cancel pending motion and route guidance immediately; send only the qualified off/cancel-mode sequence. A prop toggle cannot be blindly retried or used when prop state is unknown. If safe off cannot be determined, announce “Stop not confirmed—use remote/power isolation,” retain the warning and refuse new motion. Do not display a green stopped state on socket-write success.
- **Steering:** bounded holds with a native expiry and a proven release; pointer cancel, touch-up, audio interruption and authority loss request release. Do not enable indefinite hold until the motor's behavior when release cannot be delivered is understood.
- **Speed:** constrained increments until absolute mapping is proven. One outstanding non-idempotent transaction at a time; no retry after uncertain outcome. Do not queue stale increments behind a congested connection.
- **Anchor/heading:** status-confirmed engagement/exit; holding can produce thrust. These are not stop actions. Do not combine with route steering unless mutual exclusion is established.
- **Navigation:** navigation starts disabled; require valid low-speed position/heading, measured steering/thrust behavior, manual takeover and independent loss-of-phone behavior. Phone heading must be qualified in its actual mount; course-over-ground at rest is inadequate.

Provisional software budgets: dispatch a qualified stop request within 100 ms of accepted intent under healthy local load; expire unconsumed movement intents after 250 ms. These measure local handling only, not physical stopping time. Sensor age, steering-hold maximum and motor timeout thresholds must come from measured profile results before automation is enabled. A phone watchdog cannot guarantee motor shutdown after the phone or radio dies.

## 6. Supervised multi-waypoint execution

Use immutable route revisions with at most 100 ordered points; first water trial is three points in a clear, bounded area. Each segment is advisory transit or qualified low-speed motor execution. Check the joining leg explicitly, never silently start at the nearest point.

A point is reached only with consecutive valid position observations, configured arrival radius and uncertainty small enough for that radius; initial test proposal: three fixes, age at most two seconds, and accuracy radius below half the configured arrival radius. Calibrate rather than claiming universal accuracy. If geometry/uncertainty cannot distinguish adjacent points, require wider spacing or manual confirmation. No waypoint-skip oscillation or return toward passed points.

Compute bearing and signed cross-track error geodesically, handle longitude wrapping and degenerate legs, cap steering/speed using the tested envelope, and record the decision. Turn anticipation cannot cut a corner outside the reviewed corridor. Pause/off is the default final action; hold is available only when its engagement/status are qualified. Dwell does not resume propulsion without the route's explicit prior authorization and continuing valid state.

Sensor loss, stale guidance, phone lock/backgrounding in an unqualified mode, call interruption, excessive cross-track error, implausible position, remote takeover or low critical energy trigger the tested safe transition and operator alert. Do not claim obstacle avoidance or route safety from sparse chart depths. If independent control expiry cannot be established, multi-waypoint execution remains simulator/advisory-only while manual and information features continue.

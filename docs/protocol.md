# Minn Kota i-Pilot — Bluetooth control protocol (reverse-engineered)

**Status:** button map reproduced offline (8/8 map, 8/8 shuffled verify, silent
null; independently cross-checked against TShark — see
`docs/test-results/verification-report.json`). Frame **direction** was
corrected in the WP-00 audit: the mapped frames are **sent by the phone**,
not motor→phone. Nothing is built on top of this map — no automation and no
live sender, by design (see Safety).

Source: HCI snoop of the `com.joi.iPilot` Android app driving a Minn Kota i-Pilot
Control Head. Mapping was established by labeled tapping (one control at a time,
8 s apart) and then REPRODUCED in shuffled order from an independent capture:
8/8 controls emitted their exact code both times.

Nothing in this document is inferred. Every code below was observed on the wire
and confirmed twice. A null tap (empty screen area) produced zero events, which
is the negative control that makes the map causal rather than correlational.

## Link

| Property | Value |
|---|---|
| Transport | Classic BR/EDR (not BLE), dual |
| RFCOMM PSM | 0x03 |
| SPP UUID | 00001101-0000-1000-8000-00805f9b34fb |
| Vendor UUID | 00000000-deca-fade-deca-deafdecacaff |
| CoD | 0x008010 |
| Manufacturer | Johnson Outdoors (OUI F4:60:77) |
| Role | phone = CENTRAL |
| Pairing | bonded, `UNAUTH_COMB`; `bredr_encrypted` was F in one capture |

**Handles are ephemeral.** The motor opens a NEW HCI handle on every reconnect
(2, 6, 8, 11, 13, 15, 17, 19 all observed for the same motor in one 25-minute
window). Never hard-code a handle.

## Frame framing

The `dbff…`/`d9ff…` prefixes are **RFCOMM UIH framing**, not part of the
app payload: address+control (`db`=phone-sent, `d9`=motor-sent, DLCI 54),
length, a credit octet (P/F set) and the trailing FCS (`6f`/`b5`, a CRC-8
over address+control). The app payload inside is a sequence of
`50 <type> <len:le16> <body>` frames. Three observed shapes:

```
button frame    db ff 19 01 | 5001 0800 <seq> 15 <C> 0000000000 | fcs 6f   (phone -> motor, Sent)
state report    d9 ff 0b 01 | 5002 0100 <V>                    | fcs b5   (motor -> phone)
heartbeat       d9 ff 6b 01 | 5003 1400 <20-byte telemetry> <...>          (motor -> phone)
```

* Directions above are the **audited** ones (Android snoop flag bit 0 = 1
  for incoming ACL; the original decoder had it backwards). Every mapped
  button frame in all captures is Sent by the phone; state/heartbeat frames
  are received from the motor.
* `V` in the state report is NOT button identity. Observed values are
  00–04 (04 rare, ~10×/capture). The earlier 00=released/01=pressed/
  02=sustained/03=latched reading is **not verified** and must not be
  relied on.
* **`C` — byte 2 of the type-01 body (byte index 10 if you include the
  RFCOMM header, byte 6 of the UIH payload) — IS the button identity.**
  `0xf1` is the idle/routine value present on every poll; `0xff` accompanies
  `11`/`22` and means "steer active"; `0xf3` is a sparse phone-sent status
  code of unknown meaning.

## Button map

Verified byte 10 codes (all eight distinct, no collisions, reproduced 8/8):

| Control | Code | Notes |
|---|---|---|
| steer_left | `0x11` | emits `11` then `ff` (steer active) |
| steer_right | `0x22` | emits `22` then `ff` (steer active) |
| speed_up | `0x33` | |
| speed_down | `0x44` | |
| prop_toggle | `0x55` | prop on/off |
| speed_preset | `0x69` | |
| anchor | `0x99` | Spot-Lock |
| heading_n | `0xbb` | heading / auto |
| (idle) | `0xf1` | routine poll value, not a button |
| (steer active) | `0xff` | modifier, not a button |

Codes follow a doubling pattern for the 0x11/0x22 pair and are otherwise
opaque IDs — they are identifiers, not arithmetic.

## Screen geometry (1080x2340)

Taps must be blind coordinates: the control wheel is an `android.view.SurfaceView`
and `uiautomator dump` returns 6 nodes with zero controls. Coordinates below are
the centroid of each button's connected bright component, measured with
`scipy.ndimage.label` on a real screenshot. Eyeball/vision estimates were
100–250 px off and every tap missed silently.

```
heading_n     (537,  752)    speed_preset (200,  878)   anchor      (875,  878)
speed_up      (538, 1016)    steer_left   (254, 1297)   prop_toggle (543, 1353)
steer_right   (821, 1298)    speed_down   (538, 1580)   menu        ( 95,  225)
```

## Evidence

| File | What it is |
|---|---|
| `evidence/map.btsnoop` | mapping capture — 12,200,382 bytes, 51,195 records |
| `evidence/verify.btsnoop` | independent capture, shuffled order — 15,283,918 bytes, 64,199 records |
| `evidence/ipilot.btsnoop` | earlier idle capture (connection setup + heartbeat only) |
| `evidence/tap_log.jsonl` | labelled taps, append-only, `run` field identifies each run |
| `tools/ipilot_decode.py` | strict btsnoop -> HCI -> L2CAP -> RFCOMM -> app-frame decoder |
| `tools/verify_protocol.py` | deterministic offline verification: map 8/8, verify 8/8, null, TShark cross-check; fails closed |
| `tools/ipilot_drive.py` | historical coordinate driver; checks the connection once at startup, not per tap — research tooling only, do not run it |

Reproduction from the evidence on disk is automated: run
`tools/verify_protocol.py` (see `docs/test-results/protocol-audit.md`).
Measured per capture: `map` 24 mapped events (16 window-matched + 8
pre-run), `verify` 32 (24 matched + 8 pre-run), `ipilot` 0; the null tap
window contains only `f1` polls. Per-frame agreement with TShark 4.2.2 on
all 6,178/7,906/621 RFCOMM data frames.

## Reversing this yourself

* Log every tap with a timestamp. Do not trust unlabeled captures — an idle
  capture contains only heartbeat and SDP discovery, which is not a protocol.
* btsnoop timestamps are microseconds since 0000-01-01; Android writes
  `unix_us + 0x00dcddb30f2f8000`. Subtracting the constant recovers the
  capture clock. A measured whole-hour residual (~+4 h here, consistent with
  EDT) remains versus the host tap log; the data show the residual and its
  sub-second per-tap spread, but not which clock or writer applied local
  time versus UTC — a timezone-offset explanation is plausible, not
  demonstrated. Derive the residual from the (tap, event) deltas, never
  from time-of-day alone. See `docs/test-results/verification-report.json`
  for the measured offset and per-tap jitter.
* Tap one control at a time with a clear gap so state changes cannot overlap.
* Include a null tap as a negative control.
* Re-run in a different order: a code that only appears "correct" in one
  sequence is an artifact, not an identity.
* **Beware the obvious candidate field.** Here the phone->motor frame changed on
  every press and looked exactly like the command; its variable byte only spanned
  00–03 across eight buttons, so it was press/release state. If a field has fewer
  distinct values than the number of controls pressed, it is not identity.

## Not mapped

Menu-only functions are outside this map and would need their own labelled pass:
cruise control, recorded tracks, Go To, iTracks. The frame trailer (`b5`, `6f`)
and the `50020100` header were not decoded — no structure is claimed for them
beyond what was observed.

## Safety

This is a control protocol for a machine that produces 80–112 lb of thrust.
Decoding and documenting it is legitimate; wiring it to actuate with nobody at
the controls is not. No automation was built on top of this map, by design.
Prop was confirmed OFF in the app's own status bar after every run.

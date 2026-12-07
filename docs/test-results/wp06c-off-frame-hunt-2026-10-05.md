# WP-06c prerequisite — hunting the OFF/cancel frame

**Date:** 2026-10-05
**Method:** offline analysis of all three captures with the audited decoder. **No motor contacted.**
**Result:** **there is no separate OFF frame.** The stop is the **prop toggle** — and that makes it
conditional, which changes the program's order of operations.

---

## The complete outbound vocabulary

Every frame the phone ever sent, across all three captures (`ipilot`, `map`, `verify`):

### Type `0x01` — the control/status family

| byte1 | code | count | what it is |
|---|---|---|---|
| `0x15` | `0xf1` | 7,071 | idle poll (routine) |
| `0xf3` | `0x00` | 21 | status |
| `0x15` | `0xff` | 16 | post-steer modifier |
| `0x15` | `0x55` | 13 | **prop_toggle** |
| `0x15` | `0x11` | 9 | steer_left |
| `0x15` | `0x22` | 7 | steer_right |
| `0x15` | `0x99` | 7 | anchor / Spot-Lock |
| `0x15` | `0x33` | 7 | speed_up |
| `0x15` | `0xbb` | 5 | heading / auto |
| `0x15` | `0x44` | 5 | speed_down |
| `0x15` | `0x69` | 3 | speed_preset |

**Eight button codes. No ninth. Nothing else.** There is no "stop", "cancel", "off" or "menu" code in
the recorded traffic.

### Type `0x04` — the handshake/authentication family

| body | count | what it is |
|---|---|---|
| 0 bytes (empty) | 21 | Frame A — one per connection |
| 20 bytes | 22 | Frame B — the computed digest |

The 21 empty frames match 21 connections. **Nothing in this family is a control or cancel.**

## Conclusion: the vendor app has no Stop button — the prop toggle IS the stop

This is consistent with the vendor app's own control surface, whose mapped geometry in
`docs/protocol.md` is: `heading_n`, `speed_preset`, `anchor`, `speed_up`, `steer_left`,
**`prop_toggle`**, `steer_right`, `speed_down`, `menu` — **eight controls, no separate stop.**

So stopping the prop in the vendor app is done by pressing **`prop_toggle`**. We have that frame, and
`tools/motor_command.py` already encodes it byte-exactly.

## ⚠️ But `0x55` is a TOGGLE — so stop is CONDITIONAL

This is the load-bearing consequence. The phone's outbound byte for a press is **identical** whether
the operator is starting the prop or stopping it:

```
db ff 19 01 | 50 01 08 00 <seq> 15 55 00 00 00 00 00 | <fcs>      <- prop ON  (from off)
db ff 19 01 | 50 01 08 00 <seq> 15 55 00 00 00 00 00 | <fcs>      <- prop OFF (from on)
```

**Byte-for-byte the same.** Which one it does is decided by the **motor's current state**, not by
anything we send. Therefore:

- Pressing `0x55` to stop a prop that is **already off** would **start it** — the exact opposite of
  stopping. `docs/build/03 §5` already warns this: *"A prop toggle cannot be blindly retried or used
  when prop state is unknown."*
- **The stop is only usable if we can first read the motor's prop state.** WP-06b (telemetry decode)
  is therefore a **hard prerequisite** of the stop, not an independent workstream.
- Corollary that matters: **if we cannot decode prop state, we cannot stop** — and a control app that
  cannot stop must not start.

## What this changes

The program's order was wrong in one respect. `03`'s framing implied the stop was a distinct sequence
to be found. Corrected:

| Before | Now |
|---|---|
| WP-06b telemetry decode (parallel) → WP-06c find the off sequence → stop proof | **WP-06b must land first.** Telemetry decode is what makes `0x55` a qualified stop at all. Then the stop proof is: *read state → confirm prop ON → send `0x55` → observe OFF*. |

The stop proof is still the first write, and still the gate. It just depends on the read path.

## Honest status

**Established (offline, byte-exact):** the complete outbound vocabulary; there is no separate off
frame; `prop_toggle` is the only stop mechanism; the encoder already produces it exactly.

**NOT established:**
- Whether the motor's **telemetry contains prop state** at all. The stream is 9 bytes after the
  challenge (and `type 2`/`type 3` frames) — **no field has verified meaning yet.** If prop state is
  not in the telemetry, PlotDeck **cannot provide a stop**, and the program is gated off here.
- Whether `0x55` actually toggles as expected on real hardware. It is a toggle *per the vendor app's
  labels*; the motor's behaviour is unverified.
- Whether the steering hold expires on its own (still unmeasured).
- Whether the phone link and the physical remote can both drive the motor.

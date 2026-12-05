# WP-06b prerequisite — is prop state in the telemetry?

**Date:** 2026-10-05
**Method:** offline analysis of all received frames in `map.btsnoop` (5,942 telemetry frames,
24 button presses) with the audited decoder. **No motor contacted.**
**Result:** **no byte shows a prop-state change — but that is NOT proof prop state is absent.** The
captures cannot distinguish the two explanations, and the honest next step needs no write at all.

---

## The complete received vocabulary

| type | len | count | what it is |
|---|---|---|---|
| `0x02` | 1 | 3,022 | **rolling counter 0–3** — increments on every frame regardless of what was pressed |
| `0x03` | 20 | 5,942 | the bulk telemetry. **Two interleaved classes**, split by byte[0] (`0x09` / `0x02`, 2,971 each) |
| `0x04` | 128 | 10 | the handshake challenge |
| `0x05` | 16 | 10 | **constant** — all 10 bodies byte-identical (`1f02000046050000c6010000f8070000`) |

### What is proven about `0x03`

- **byte[4] in the `0x02` class is a frame counter, not state.** Proven: 1,501 up-steps vs **7**
  down-steps, incrementing **+1 per frame** and wrapping at 255→0. (`53,54,54,55,55,56,…`)
- Bytes that vary a lot — `0x09` class byte[9] (2,273 changes), byte[10] (2,251), byte[14] (2,010),
  byte[3] (1,563) — are **candidates** for sensor data (the motor has GPS, since Spot-Lock needs it),
  but **none is decoded and none is claimed.**

## The prop-state test, and why it is inconclusive

Six `prop_toggle` (`0x55`) presses were recorded in `map.btsnoop`. For each, I compared the telemetry
in the 15 s before against the 15 s after and looked for a byte that **steps and persists** — which is
what a prop state field would do:

| byte | result |
|---|---|
| `0x02` class byte[4] | steps on **6/6** presses — but it is the **frame counter** proven above, so this is coincidence |
| every other byte | **no persistent step on any press** |

### The two explanations, and why I cannot separate them

1. **Prop state is not carried in these frames.**
2. **Prop state is carried, but the prop never actually changed during the capture** — the motor may
   have been off, or the blind-coordinate taps may not have reached the actuator.

**Both are fully consistent with the evidence.** A capture in which prop state never changed cannot
show whether a prop-state field exists. Concluding "prop state is absent" from it would be exactly the
mistake that produced the withdrawn *"no crypto / no key"* claim — a negative from evidence that could
not have shown a positive.

**So: prop state is UNKNOWN, not absent.**

## Why this matters, and the way through it

WP-06c's stop depends on reading prop state (the toggle is conditional — see
`wp06c-off-frame-hunt-2026-10-05.md`). So this looked like a blocker.

**It is not, because the experiment that answers it requires no write from us.**

The operator works the **physical remote** — the manufacturer's own control, already the blessed
authority. Our app **only listens**:

| | |
|---|---|
| PlotDeck connects **read-only** | zero bytes written |
| Operator presses **prop on**, then **prop off** on the **physical remote** | the remote is the authority, not us |
| Operator steers left/right, speed up/down on the remote | same |
| We watch **which bytes move** when state changes | pure observation |

That is a **read-only run with zero writes**. It answers prop state definitively, and it also measures
the steering hold expiry and the remote-takeover behaviour — three open questions, no write, no new
authorisation needed beyond connecting.

It is also the correct order: **learn what the bytes mean while the manufacturer's remote is doing the
driving**, before we ever send a button frame. If the telemetry turns out not to carry prop state,
we learn that safely, and PlotDeck cannot provide a stop — which is a finding, not a failure.

## Honest status

**Established:** the full received vocabulary; `0x02` is a counter; `0x05` is constant; byte[4] of the
`0x02` class is a frame counter; **no byte demonstrated a prop-state change in the existing captures.**

**NOT established:** whether prop state is in the telemetry at all; what any sensor byte means; whether
`0x55` toggles as labelled; the steering hold expiry; remote-takeover behaviour.

**Next step:** read-only run, operator on the physical remote, watch the bytes. **No write.**

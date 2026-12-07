# WP-06 PROGRAM — Motor control and autopilot (the app's actual point)

**Status:** spec (owner review before any dispatch)
**Supersedes:** the read-only posture of WP-02 / WP-05
**Depends on:** WP-05 (handshake proven on hardware 2026-10-05), `tools/motor_digest.py`, `docs/build/03-bluetooth-and-control.md` §3/§5/§6, `docs/safety.md`

---

## 0. The worst case, stated first

This program makes the phone **able to turn a propeller and move a boat by itself.** Concretely the
maximum realistic loss is:

- **A person injured or killed** by an unattended rotating prop (the motor on this boat is rated
  80–112 lb thrust per `safety.md`; the audited SKU was identified as 55 lb).
- **The boat driven somewhere the operator did not intend** — Spot-Lock or heading-hold can apply
  thrust without anyone touching anything.
- **Two writers fighting for one motor.** The vendor app and PlotDeck cannot both own the link; a
  silent handover means commands land on a motor someone else is driving, or vanish while a UI
  claims otherwise.

**Every gate below exists to bound those three.** If any gate cannot be met, the feature stays
disabled — a disabled feature is a valid, shippable outcome.

**Dhandho framing:** the downside here is unbounded in a way money never is. There is no version of
this program that is worth an unattended propeller. So the program is built so that **the first thing
proven on hardware is how to stop**, and nothing moves until that proof exists.

## 1. The architectural decision: speak the protocol, do not tap the vendor app

**Decision: PlotDeck emits protocol frames directly. It does not drive `com.joi.iPilot` by taps.**

Why, with evidence:

| | Tapping the vendor app | Direct protocol |
|---|---|---|
| Target discovery | Blind coordinates on a `SurfaceView`; `uiautomator` returns zero controls (`docs/protocol.md` §"Screen geometry") | Exact device address + SDP UUID, verified before write |
| Failure mode | `input tap` reports success whether or not it hit; identical-byte screenshot means a silent miss (`safety.md` rule 4) | A write either happened or threw |
| Fragility | Foreground state, incoming calls, layout shifts, app updates — "verify before *every single tap*" (`safety.md` rule 3) | One transport, one contract |
| Feedback | Read the vendor UI's rendering | Read the motor's own stream |
| Latency | Tap → app → its own queue | Bounded write queue in our native layer |

`safety.md` currently lists "a headless script that commands the motor directly" as **not
acceptable**, and vendor-app tapping as acceptable. That rule was written when the protocol was
unknown. **It does not ban an attended control app** — rule 1 bans *unattended actuation*, and
"headless" is the operative word. But the document predates the handshake result and its
"drive the vendor's app" guidance is now the wrong architecture. **§7 asks the owner to authorise
the revision; until then no dispatch.**

## 2. The competing-writer hazard (must be handled, not assumed)

Observed: connecting with PlotDeck prompts *"The manufacturer app may disconnect."* That is the
single-link radio telling the truth. Therefore:

- **Exactly one owner of the link at a time.** PlotDeck must detect that the vendor app has grabbed
  the link and treat it as **immediate authority loss**, not as "no data".
- **A lost link is an unknown state, never a retained one.** The last known prop/thrust/steer state
  becomes `unknown` the moment the epoch ends. `docs/build/03 §5` is explicit: reconnect goes to
  `CONNECTED_UNVERIFIED` and **never** auto-resumes motion.
- **The physical remote is the presumed fallback and must not be fought.** A remote takeover cancels
  our authority and pending commands.
- **Whether the i-Pilot remote and the phone link are mutually exclusive is unmeasured.** Treat as
  unknown until tested on hardware; it is a first-class gate, not an assumption.

## 3. Stop before motion — the hard gate

**The first qualified transaction in this program is the cancel/off sequence. Nothing else may be
attempted before it is proven on hardware.**

Rationale: `docs/build/03 §5` — *"If safe off cannot be determined, announce 'Stop not confirmed—use
remote/power isolation', retain the warning and refuse new motion."* A control app whose stop path is
unproven is not a control app; it is a hazard with a UI.

Consequences:
- No steering hold may be enabled until release is **demonstrated**, not inferred.
- `prop_toggle` (`0x55`) is *a toggle*, not an unconditional off. Stop logic must use it only when
  prop state is **known-on from decoded telemetry**, and must never blind-retry it (a retry on an
  unknown state could re-energise the prop).
- **No green "stopped" state may ever be rendered from socket-write success.** Only from decoded motor
  state, or not at all.

## 4. Stage plan

Each stage is a separate dispatch with its own gates. **No stage may begin until the previous stage's
hardware gate is recorded as passing.**

### WP-06a — Offline button-frame encoder (no motor, no radio)

Construct the outbound control frame from the audited shape, entirely offline:

```
db ff 19 01 | 50 01 08 00 <seq> 15 <C> 0000000000 | <fcs>
               ^type 01          ^button identity
```

- Direction is **already resolved** (`protocol-audit.md` BT-A1: confirmed per-frame against TShark
  4.2.2 — mapped button frames are phone→motor; the original `protocol.md` labels were wrong and are
  corrected). Do not re-derive; use the corrected direction.
- **Both unknowns are now SOLVED offline** (2026-10-05, solved from the captures before dispatch — see
  `docs/test-results/wp06-encoder-unknowns-solved-2026-10-05.md`). No guessing was needed:

  | Unknown | Answer | Evidence |
  |---|---|---|
  | Sequence field | **Rolling counter, +1 mod 4 on every sent type-1 frame** | 6,881 sent type-1 frames across `map` + `verify`; only **3** deviations, all on the unrelated `0xf3` status frame |
  | Trailing FCS | **Already implemented** — RFCOMM CRC-8, poly `0x07`, `fcs8()` in `tools/ipilot_decode.py` | The decoder already validates every recorded frame as `fcs_valid=True` |
  | Constant byte 1 | **`0x15` for every button code** (`0xf3` only ever pairs with code `0x00`) | 6,881 frames, two distinct byte-1 values, no overlap |

  So the button frame is fully specified:

  ```
  db ff 19 01 | 50 01 08 00 <seq:0-3> 15 <C> 00 00 00 00 00 | <fcs>
  ```

- **A finding that changes the safety model — steering is ONE frame, not a hold.** Every recorded steer
  press is a **single** frame (`<C>` = `0x11`/`0x22`) followed by the phone's own `0xff` modifier and a
  resumption of `0xf1` polls. **There is no release frame in the protocol.** Any hold is generated by the
  *motor* from one press. Consequences:
  - `03 §5`'s "bounded holds with a native expiry and a proven release" **cannot be implemented as
    written** — there is nothing to send that means "release".
  - The dangerous failure mode is therefore **not** "release not delivered"; it is **"a steer press was
    delivered and the motor holds"**. The only stop is the motor's own timeout (measured, not assumed) or
    a qualifying cancel. **This makes WP-06c (stop proof) even more load-bearing**, and requires steering
    to be tested no-motion until the motor's hold-expiry behaviour is measured.
- **Byte-exact reproduction is still the acceptance test**, against the 6,881 recorded frames — the same
  standard as `motor_digest.py --self-test`. The corpus is large enough to be a real proof.
- Deliverable: `tools/motor_command.py` with `--self-test` reproducing every recorded button frame,
  wired into CI beside the existing two verifiers.
- **No motor is contacted in this stage.**

### WP-06b — Telemetry decode (read path, motor connected, no writes)

Control without feedback is blind. Before any write, decode what the motor already sends (we receive
`type 2` state and `type 3` telemetry after Frame A — 137 bytes observed, 9 of them stream).

- Decode **only fields that can be proven**, against recorded captures, with the same byte-exact
  method. Candidate targets: prop on/off, a speed/thrust indicator, a heading/steer indication —
  **candidates, not assumptions.**
- Anything not proven stays `unknown`. `03 §5`: button events do not prove prop, thrust, steering
  angle, hold mode, battery, GPS or heading.
- Gate: on hardware, the decoded prop state must **change observably** when the operator works the
  physical remote. That is the proof the decode is real and not a coincidence — an independent
  stimulus with a visible response.
- **Still no writes.**

### WP-06c — Stop proof (FIRST WRITE, hardware)

**The gate the whole program hangs on.**

**⚠️ This gate has a prerequisite that must be solved first, and it is not yet solved.** There is
**no identified OFF/cancel frame** in the protocol. The eight mapped identities are all *inputs*
(`0x55` prop_toggle is a **toggle**, not an off). Reading the recorded captures can recover what code
the vendor app sends when the operator **presses Stop** — but that requires identifying that moment in
the captures, and **nobody has done it**. Until an OFF/cancel frame is identified and byte-exactly
reproduced offline (the WP-06a standard), WP-06c **cannot run**: there is nothing proven to send.

If no OFF/cancel frame can be identified that way, the honest outcome is that **PlotDeck cannot
provide stop** and the program is gated off at WP-06c — reported, not improvised.

- Setup, recorded before the run: prop **clear or removed**, on the trailer, a human standing at the
  motor's power or battery disconnect, motor powered, PlotDeck connected, prop state known from
  WP-06b.
- The single write: the qualified cancel/off sequence.
- **Pass criteria:** the operator **observes** the prop stop (or confirms it never started), *and* the
  decoded telemetry agrees, *and* the state is recorded with both. A decoded change alone is not
  enough; a physical observation alone is not enough without the decode agreeing.
- Include the honest negative: **test what happens when the write is not delivered** — kill the link
  and confirm the motor's own timeout behaviour, measured, not assumed.
- If the stop cannot be proven, **the program stops here** and reports. Every later stage is then
  gated off, and that is a legitimate outcome.

### WP-06d — Button control, one at a time (hardware)

Only after WP-06c passes. Replicate the remote's capability, one button at a time, each with its own
recorded run:

- Start with the **least dangerous**: `speed_preset` (`0x69`) and `speed_up`/`speed_down`
  (`0x33`/`0x44`) are increment inputs, not absolute thrust (`03 §1`).
- Steering: `steer_left`/`steer_right` (`0x11`/`0x22`) — **bounded holds with a native expiry and a
  proven release** (`03 §5`). A JS timer must never own a release. Measure the motor's behaviour when
  release is **not** delivered; a hold whose release cannot be delivered stays disabled.
- `prop_toggle` (`0x55`) only with WP-06c's stop proof behind it.
- One outstanding non-idempotent transaction. No retry after an uncertain outcome. Never queue stale
  increments.
- Each button gets: encoder unit test, a recorded hardware run, and an explicit status promotion
  (no button is `IMPLEMENTED` because the frame encodes — only because the motor *responded*).

### WP-07 — Autopilot (the motor's own, not ours)

**This is the milestone that matters.** The critical insight: on this motor, AutoPilot and Spot-Lock
are **the motor's own features**. `heading_n` (`0xbb`) is "Heading/AutoPilot-related input";
`anchor` (`0x99`) is Spot-Lock. Our app's job is to **engage and verify them**, not to fly.

- Do **not** implement our own heading control loop here. Press the button; confirm from telemetry
  that the mode is engaged; show it honestly.
- Both **can apply thrust without anyone touching anything** (`03 §5`: "holding can produce
  thrust"). Engagement is a motion act and gets the same gate as any other motion.
- Exit must be proven as reliably as entry.
- **Never combine** anchor/heading with route steering unless mutual exclusion is established.
- `03 §1` warns `0xbb` is **not** evidence of an absolute north-heading command. Establish what it
  actually does on hardware before naming it in the UI.

### WP-08 — Waypoint following (our loop — the hardest, last)

Only after WP-07, and only if `03 §6`'s conditions can be met. This is where **we** steer, so every
latency, sensor and failure question becomes ours:

- `03 §6`: immutable route revisions, ≤100 points, **first water trial is three points in a clear
  bounded area**; explicit joining-leg check; arrival only on consecutive valid fixes with a
  calibrated uncertainty radius; geodesic bearing and signed cross-track error; pause/off as the
  default final action.
- Requires valid low-speed position/heading, **measured** steering/thrust behaviour, manual takeover,
  and independent loss-of-phone behaviour. `03 §6`: *"If independent control expiry cannot be
  established, multi-waypoint execution remains simulator/advisory-only."*
- Phone heading must be qualified **in its actual mount**; course-over-ground at rest is inadequate.
- Do not claim obstacle avoidance or route safety from sparse chart depths.

## 5. Non-negotiables (apply to every stage)

1. **No unattended actuation.** No cron, no timer, no background path can move the motor.
2. **Native owns the release expiry**, never a JS timer (`03 §3`).
3. **Authority is local, explicit, and scoped to the connection epoch** — re-arm on every reconnect.
4. **One motion owner.** Voice, weather, crew, GPX, route-edit and UI events have **no** actuator
   authority (`arbiter.ts` already encodes this; keep it true).
5. **Proof = decoded motor state + operator observation.** Socket-write success proves nothing.
6. **Unknown stays unknown.** Absent, not permissive.
7. **Every guard mutation-tested** with hash-confirmed restores, as the digest work did.
8. **A blocked gate is a valid deliverable.** Report `BLOCKED at <gate> — measured <what>; proceeding
   is an owner decision and was not taken.`

## 6. What already exists and must be reused, not rebuilt

- **`src/motor/arbiter.ts`** — semantic policy, request IDs, freshness, queue bounds, authority
  epochs, `accepted/written/acknowledged/observed/rejected`, and `NON_AUTHORITY_SOURCES`. Today every
  command resolves `rejected: transport-unqualified`. **This program binds the transport; the policy
  stays.** Do not weaken a single check to make a command land.
- **`docs/build/03` §5 state machine** — `DISCONNECTED → CONNECTING → CONNECTED_UNVERIFIED →
  READY_DISARMED → ARMED_MANUAL → EXECUTING_ROUTE`, with `FAULT_TAKEOVER_REQUIRED`. Implement as
  written.
- **The digest work as the method** — recover from the vendor binary, prove by byte-exact
  reproduction of recorded data, gate it in CI, mutation-test the guards. WP-06a is the same shape.
- **`tools/verify_replay_table.py`, `tools/motor_digest.py --self-test`** — the CI pattern to extend.
- **`docs/safety.md`** — rules 1–6 remain in force verbatim.

## 7. Owner decisions required before dispatch

1. **Revise `docs/safety.md`** to distinguish an **attended operator control app** (allowed, direct
   protocol) from **headless/autonomous actuation** (still banned). The current wording would appear to
   ban direct commanding outright; it must say plainly what is permitted, or the program cannot start.
2. **Authorise the first physical write** (WP-06c) — prop clear/removed, on the trailer, human at the
   power. This is the only irreversible step in the program and it is the owner's to authorise, not a
   spec's.

Until both are answered, **WP-06a (offline encoder) is the only dispatchable stage** and it touches no
motor.

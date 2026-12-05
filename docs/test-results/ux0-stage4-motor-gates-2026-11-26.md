# UX-0 Stage 4 — hardware-gated motor: gate status and the WP-06b run

**Date:** 2026-11-26
**Branch:** `claude/ux-stage3` (base `claude/ux-stage2`)
**Spec:** `docs/ux/02-FEATURE-SET.md` §5 Stage 4; `docs/build/13` §4 and §7
**Result:** **BLOCKED ON HARDWARE. Nothing built.** No motor was contacted and no application code
changed. This file records why Stage 4 cannot start, and the procedure for the one run that can
unblock its first item.

## Why nothing was built

`docs/build/13` §4: "No stage may begin until the previous stage's hardware gate is recorded as
passing." `07-STATES-AND-COPY.md`: Stage 4 rows "do not appear in any build until their hardware gate
is recorded." Building any Stage 4 interface now would put those strings in a build ahead of their gate.

| Stage 4 item | Needs | Status |
|---|---|---|
| 1. Telemetry decode (WP-06b): observed rows on the Motor panel | WP-06b gate: decoded prop state changes observably when the operator works the physical remote | **NOT RUN.** Prop state is UNKNOWN, not absent (`wp06b-prop-state-2026-10-05.md`). No byte of `0x03` is decoded |
| 2. F-MTR-06 stop (WP-06c) with F-MTR-09 dock | item 1's gate; an identified OFF/cancel frame (`wp06c-off-frame-hunt-2026-10-05.md`: not identified); owner authorisations 1 and 2 below | **BLOCKED** |
| 3. F-MTR-07 buttons (WP-06d) | item 2's gate | **BLOCKED** |
| 4. F-MTR-08 autopilot (WP-07) | item 3's gate | **BLOCKED** |
| 5. F-RTE-07 class M, F-RTE-08, F-VOC-04 (WP-08) | item 4's gate | **BLOCKED** |

Owner authorisations that precede all of Stage 4 (`docs/build/13` §7), as of 2026-11-26:

1. Revise `docs/safety.md` to distinguish an attended operator control app from headless actuation:
   **answered by the owner** (attended control allowed; headless, timer, voice and background actuation
   stay banned). The revision is drafted in PR #66 and is not in force until that merges.
2. Authorise the first physical write (WP-06c): **deferred by the owner** until the WP-06b run below
   shows that prop state can be decoded. Not given.

## The WP-06b run — what it is and what it writes

`wp06b-prop-state-2026-10-05.md` proposes a run in which the operator works the **physical remote**
and PlotDeck only listens. It describes that run as "zero bytes written". **That is not quite true of
the app as built, and is stated here so it is decided rather than assumed:**

- Without the WP-05c session handshake the motor sent nothing to the S22: 0 bytes received
  (`wp02-s22-motor-session-2026-09-29.md`).
- With it, the motor streamed type 2 and type 3 frames (`wp05c-live-motor-run-2026-10-05.md`: 28 bytes
  sent, exactly Frame A plus Frame B; 137 received).

So the listening run sends the two fixed handshake frames, once per connection, from Motor link
diagnostics (`app/boat/motor-diagnostics.tsx`, not offered in `preview-sim`). That is the existing,
already-run WP-05c path and the app's only writer; it carries no button or control payload
(`assertNoControlPayload`). It sends no command frame. Whether that counts as "no write" for the
WP-06b gate is the owner's call. It does not need authorisation 2, which covers the first
**command** write.

**Owner decision, 2026-11-27:** the owner (Mike) ruled that the WP-06b listen-only run counts as "no
write" for the gate, although it first sends the fixed 28-byte WP-05c handshake. That covers the
two handshake frames from Motor link diagnostics only, once per connection, and nothing else. Any
other byte sent to the motor is a command write and still needs authorisation 2.

The app keeps its receive transcript in memory only, so the bytes are captured below the app, from
the phone's HCI snoop log, the same way as the earlier captures.

## WP-06b procedure

Setup, recorded before the run:

| Item | Record |
|---|---|
| Motor | on the trailer or tied up, prop clear or removed, a second person at the motor's power or battery disconnect |
| Remote | the Minn Kota physical remote, in the operator's hand; it is the only control used |
| Phone | S22, APK hash and installed-bytes hash as in the Stage 3 report; `preview-live` or development build (the probe is absent in `preview-sim`) |
| Snoop log | Developer options → Enable Bluetooth HCI snoop log; Bluetooth off and on to start a fresh log |
| Clock | phone clock and the operator's log on the same time source; note the offset if any |

Run:

1. Motor link diagnostics → `Inspect bonded devices` → `Connect read-only` → send the handshake once (Frame A, then Frame B on the challenge).
   Confirm `Bytes sent (native)` reads 28 and `Streaming followed (type 2/3)` reads `yes`. If streaming does not follow, stop:
   that is the result.
2. Leave 60 s untouched, as the baseline.
3. The operator, on the remote only, with a written timestamp for each action and a 20 s pause between
   them: prop on; prop off; prop on; prop off. Then steer left and hold 5 s; release; steer right and
   hold 5 s; release. Then speed up three steps; speed down three steps. A second person notes what the
   prop was **seen** doing at each step.
4. 60 s untouched. Disconnect from the app.
5. `adb -s <serial> bugreport bugreport.zip`; decode with
   `python3 tools/ipilot_decode.py --bugreport bugreport.zip` (the independent reader used in
   `wp02-motor-silence-hci-analysis-2026-09-29.md`).
6. Do **not** add the capture to `evidence/` (`CLAUDE.md`: never modify `evidence/`). File it under
   `docs/test-results/` with its sha256, or keep it outside the repository and record the hash.

Never run `tools/ipilot_drive.py` for this or any step.

## What would pass the gate, and what would not

| Outcome | Reading |
|---|---|
| A byte of the `0x03` stream steps and persists at each observed prop change, and only then, across all four presses | candidate prop-state field. The gate in `docs/build/13` §4 passes for that field only, after a second run reproduces it |
| No byte steps with an observed prop change | prop state is not in this stream. PlotDeck cannot observe a stop, and `docs/build/13` §4 WP-06c says the program stops there. A finding, not a failure |
| The prop was not seen to change | inconclusive, as in the earlier captures. Repeat with the prop observed |
| Steering or speed bytes move | candidates only. Recorded, not claimed, until reproduced |

Nothing from this run may appear as an observed row on the Motor panel until the result is recorded
here and reproduced.

## NOT RUN

The WP-06b run. Every Stage 4 item. No motor was contacted for this report.

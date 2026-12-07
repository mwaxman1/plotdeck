# Motor handshake: FIRST LIVE HARDWARE RUN — Frame A works, and the motor streams without a digest

**Date:** 2026-10-01
**Hardware:** Samsung S22 `SM-S901U` (Android 16, arm64) ↔ Minn Kota i-Pilot (`…19:8C`)
**Build:** release APK from `main`, WP-05b bounded handshake probe
**Result:** the empty frame produces a challenge **and streaming begins without any digest**

---

## What happened

With the motor powered and the phone beside it, the read-only diagnostic connected to the
motor at **`scn 27`** and the operator-transmitted session handshake ran. The app's own
transcript, read off the device:

| Field | Value |
|---|---|
| **Bytes sent (native)** | **4** |
| **Bytes received** | **137** |
| **Challenge seen** | **yes — `558bf2626d595396…`, UNMATCHED, no response sent** |
| **Streaming followed (type 2/3)** | **yes** |
| **Sent frames (A/B)** | A sent · **Frame B refused** (challenge matched no recorded entry) |
| Transcript chunks | 2 |

## The two things this settles

### 1. Frame A works. The empty frame is correct.

The phone sent exactly **4 bytes** — `50 04 00 00`, nothing else — and the motor answered with a
**137-byte** response. The empty-frame-first hypothesis, which had only ever been inferred from
capture order, is now confirmed **on live hardware**.

### 2. The motor streams WITHOUT requiring a valid digest

**This is the answer to the question that mattered most.** The app deliberately sent **no Frame B**
— the challenge did not match the recorded table, so the probe refused, exactly as designed. The
motor nevertheless **began streaming `type 2` / `type 3` state and telemetry.**

So the digest is **not a gate on streaming.** The motor does not withhold data until it is
authenticated. The recorded digest exchange appears to be something the vendor app does, not a
condition the motor imposes before it will talk.

**Consequence for the plan:** an app that sends only the empty frame receives motor state and
telemetry. Nothing needs to be captured from another boat, no key needs extracting, and no
per-device provisioning is required. The replay table — and the recovered digest algorithm — are
both now **optional** for the read path.

## Confirmed connection details

```
SDP_SUCCESS ... scn: 27
on_cli_rfc_connect: connected ... scn: 27, app_uid: 10366
BluetoothSocket: connect(), socket connected. mPort=27
```

Target verified before the write: the tapped button belonged to the **i-Pilot row** (`…19:8C`,
`dual · class 8010`), verified programmatically with the button's y-coordinate below its own row's
y-coordinate. An earlier ambiguous tap was **cancelled rather than confirmed** because the target
row could not be proven.

## What is still NOT true

- **No control exists.** `MOTOR AUTHORITY: NONE/UNVERIFIED`, `Motor command transport: NOT BUILT`,
  `PROP STATE: UNKNOWN`. Every steering, speed and prop control remains disabled.
- **No stop path exists.** The physical remote remains the only stop.
- The motor's **willingness to accept a Frame B** is still untested — we sent no digest, because the
  challenge was unmatched and the probe correctly refused rather than guessing.
- Received frames are **not interpreted**. 137 bytes received: 128-byte challenge plus 9 bytes of
  stream. No field in any frame has verified meaning, and the 9 stream bytes were not decoded.
- **n = 1.** One session. The challenge `558bf2626d595396…` is a single sample; whether challenges
  repeat or vary has still only been observed within one session.

## The newly observed challenge

`558bf2626d595396…` was **not** among the 10 recorded challenges — the first novel challenge ever
seen live. With `tools/motor_digest.py` the response to it is now computable, but the probe did not
send one by design (it requires a byte-exact table match). **This is an argument for wiring the
computed digest into the probe**: the reason Frame B was skipped is now obsolete.

## Honest status

| Claim | Status |
|---|---|
| Empty frame is sent first | **confirmed on hardware** (4 bytes out) |
| Motor replies to the empty frame | **confirmed** (137 bytes back) |
| Motor streams without a digest | **confirmed** (type 2/3 followed) |
| Sharing the app needs no key | **strongly supported** — no digest was sent and data flowed |
| Motor accepts our Frame B | **untested** |
| Any control works | **false — nothing is built, nothing is enabled** |

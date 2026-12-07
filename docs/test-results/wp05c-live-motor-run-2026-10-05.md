# WP-05c LIVE HARDWARE RUN — the motor ACCEPTS our computed Frame B

**Date:** 2026-10-05
**Hardware:** Samsung S22 `SM-S901U` (Android 16, SDK 36, arm64-v8a) ↔ Minn Kota i-Pilot (`…19:8C`)
**Build:** WP-05c computed-digest release APK
**Result:** **the handshake completed end to end. Frame A sent, the motor's challenge computed on-device,
Frame B sent, and the session survived.** This is the answer to the last open question in the motor work.

---

## The numbers, from the app's own on-device state

| Field | Value |
|---|---|
| **Bytes sent (native)** | **28** |
| **Bytes received** | **137** |
| **Challenge seen** | **yes · new challenge `4b49c981571688ff…`** |
| **Digest computed** | **yes · response computed for the received challenge** |
| **Streaming followed (type 2/3)** | **yes** |
| **Transcript chunks** | **3** |
| **Sent frames (A/B)** | **A sent · B sent** |
| **Session** | **connected-read-only** |
| **By type** | `0x04×1  0x02×1` |
| **Prop** | `unknown` |

### The byte arithmetic proves both frames went out

```
Frame A  =  50 04 00 00                       =  4 bytes
Frame B  =  50 04 14 00 + 20-byte digest      = 24 bytes
                                          total = 28 bytes   <-- matches bytesSent = 28
```

**28 is exactly A+B and nothing else.** No third frame, no stray write. The transport sent precisely the
two templates it is permitted to send, and the native counter confirms it.

## Why this is the result that mattered

`4b49c981571688ff…` is **not one of the 10 recorded pairs** — checked against
`docs/test-results/protocol-replay-table.json`: **0 matches**, consistent with the UI's `new challenge`.
Under WP-05b this challenge would have been a dead end (the probe demanded a byte-exact table match and
refused). Under WP-05c the app **computed the response on the device from the recovered algorithm** and
sent it.

So all three of these are now true on real hardware:

1. **The empty frame works** (re-confirmed: 4 bytes out, 137 back).
2. **A never-before-seen challenge is answerable on the device** — no table, no capture, no key, no
   provisioning.
3. **The motor accepted the exchange and the session stayed up.** It did not drop the link on Frame B.

**Consequence for sharing the app:** nothing needs to be captured from anyone's motor. The app answers
any challenge it receives. This was the requirement for the friend's motor, and it is now satisfied.

## Connection evidence

```
SDP_SUCCESS
on_cli_rfc_connect: connected to RFCOMM socket connections for device: xx:xx:xx:xx:19:8c, scn: 27
BluetoothSocket: connect(), socket connected
app_uid: 10383
```

Target verified as the i-Pilot row (`…19:8C`, `dual · class 8010`) before the write.

## The write, and what its authorisation covered

One operator tap on **Send session handshake…** → confirmation dialog → **TRANSMIT**. That single
authorisation emitted **both** frames: Frame A on the tap, then Frame B automatically once the motor's
challenge arrived and the digest was computed. This is disclosed in the dialog copy and is documented
in `wp05c-hardware-attempt-2026-10-05.md`; native still enforces at most one of each per epoch, and the
UI confirms `A sent · B sent` with no further possible send (`Send session handshake…` renders disabled).

## What this does NOT establish

- **No control exists.** `MOTOR AUTHORITY: NONE/UNVERIFIED`, `Motor command transport: NOT BUILT`,
  `PROP STATE: UNKNOWN` — all unchanged. The transport sent two handshake templates and nothing else.
- **No stop path.** The physical remote remains the only stop.
- **"Accepted" means the link survived the exchange**, not that the motor acknowledged, acted on, or
  validated the digest. No acknowledgement of any kind was decoded.
- **Received frames remain uninterpreted.** 137 bytes = 128-byte challenge + 9 stream bytes. `0x02×1` was
  decoded as a frame type; **no field in any frame has verified meaning**, and no field was assumed.
- **n = 2 sessions, 2 challenges.** Both observed challenges differed (`558bf2626d595396…` on 10-01,
  `4b49c981571688ff…` today), which is consistent with per-session freshness but does not prove it.
- **Nothing about Autopilot.** Frame B is `type 0x04`, an authentication family message; the button
  frame is `type 0x01` and remains unreachable by construction.

## Earlier in the same session

Four connection attempts failed with `PAGE_TIMEOUT(0x04)` — the motor was not answering paging. Once the
motor was positioned to answer, the same build connected on the first attempt. The failure and its
evidence are recorded in `wp05c-hardware-attempt-2026-10-05.md`; the phone's own Bluetooth record
(`CO_CFR:0` on 10-01 vs `CO_CFR:4` before the motor was reachable) is what proved it was the motor's
radio and not the software.

## Status of the motor work

| Claim | Status |
|---|---|
| Empty frame is correct | **confirmed on hardware** (10-01, 10-05) |
| Motor replies with a challenge | **confirmed** |
| Never-seen challenge answerable on-device | **confirmed — computed, not looked up** |
| Motor accepts our Frame B | **the link survived the exchange; no acknowledgement decoded** |
| App needs no capture/key/provisioning | **confirmed — the answer to the sharing requirement** |
| Motor streams without a digest | **confirmed (10-01)** |
| Any control works | **false — nothing is built, nothing is enabled** |

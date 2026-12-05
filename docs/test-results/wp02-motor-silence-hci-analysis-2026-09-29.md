# WP-02 addendum — why the motor sent 0 bytes (HCI-level ground truth)

Date: 2026-09-29
Method: HCI snoop log bundled from a device bugreport, decoded with
`tools/ipilot_decode.py --bugreport`, **independent of the app's own reader**.
No bytes were sent to the motor.

## What the app reported

`connected-read-only`, `Bytes received 0`, `Frames decoded 0`.

## Ground truth (HCI)

The decode of the snoop log covering the session shows one RFCOMM connection
and the **complete** frame sequence for it — the phone's channel setup, the
motor's acceptance, and then nothing:

```
sent (phone)  fn 9366  dlci 0   SABM      multiplexer open
rcvd (motor)  fn 9368  dlci 0   UA        accepted
sent (phone)  fn 9369  dlci 0   UIH  PN   parameter negotiation
rcvd (motor)  fn 9372  dlci 0   UIH  PN   accepted
sent (phone)  fn 9373  dlci 54  SABM      app channel open  (channel 27)
rcvd (motor)  fn 9376  dlci 54  UA        accepted
sent (phone)  fn 9378  dlci 0   UIH  MSC
rcvd (motor)  fn 9377  dlci 0   UIH  MSC
sent (phone)  fn 9381  dlci 0   UIH  MSC
rcvd (motor)  fn 9385  dlci 0   UIH  MSC
rcvd (motor)  fn 9386  dlci 54  UIH  len 0    <-- empty, then SILENCE
```

Decoder summary: **RFCOMM data frames 1**, `app DLCIs []`, `app frame census {}`.
Span: 2026-09-29T11:34:49Z .. 12:03:54Z. Connection at 11:44:34Z.

So the app's `0 bytes` is **accurate**. This is not an app-side reader bug:
there were no bytes to read. The stack log corroborates the same connect
(`scn: 27, app_uid: 10359`).

## Why this differs from the captures — the motor normally speaks FIRST

In all captures the motor pushes data immediately on connect. From `map.btsnoop`,
which has 7 connections, **every single one begins with a 128-byte `type=4`
frame from the motor**, followed by continuous `type=2` / `type=3` telemetry,
and the phone stays silent for the first 511–2368 app frames:

| conn (handle) | total | motor frames | phone frames | first frame of the connection |
|---|---|---|---|---|
| 2 | 1179 | 883 | 296 | `rcvd type=4 len=128` |
| 8 | 683 | 511 | 172 | `rcvd type=4 len=128` |
| 11 | 503 | 375 | 128 | `rcvd type=4 len=128` |
| 13 | 3159 | 2368 | 791 | `rcvd type=4 len=128` |
| 15 | 11 | 7 | 4 | `rcvd type=4 len=128` |
| 17 | 307 | 229 | 78 | `rcvd type=4 len=128` |

Phone→motor frames in the whole of `ipilot.btsnoop` are only three shapes:
`sent|0x01|8` (283), `sent|0x04|0` (1), `sent|0x04|20` (1). The `0x01` bodies are
`<seq> 15 f1 00 00 00 00 00` — a poll with a rolling sequence counter, and
`type=1` is sent ~1:1 with the motor's `type=2` state reports. So the steady-state
phone traffic is one poll per state report; the motor is not waiting to be asked
before it starts talking.

**Our session is therefore materially different from every captured session:
the motor accepted the channel and then stayed silent.** The delta is not the
channel (both use DLCI 54 / channel 27, the same as the captures) and not a
rejected `require()` (the socket connected).

## Hypotheses, ranked, with what would falsify each

1. **The motor expects a session/identification exchange before it streams.**
   Consistent with all seven captures having the motor speak first *after the
   vendor app had already been running its startup exchange*; the two
   `sent|0x04` frames (empty then a 20-byte payload) appear once per session,
   which is what a handshake looks like.
   *Falsified by:* capturing a session where the motor streams to a phone that
   has sent nothing.
2. **The motor's Bluetooth module was in a low-power/idle state** because the
   motor had been off and was switched on for this test, and it only leaves that
   state after the handshake.
   *Falsified by:* repeating the session after a fresh power-up and seeing the
   motor stream unprompted.
3. **The app's read path is broken** (e.g. `readLoop` never delivers) and the
   motor did send data that the snoop log did not capture.
   *Effectively falsified:* the snoop log is below the app, at the HCI layer,
   and contains no motor data frames at all in this window. The read loop is
   still **UNPROVEN** in the sense that it has never delivered a non-zero byte
   count — but it is not the cause here.

## Consequence for the next step

Distinguishing (1)/(2) from (3), and getting data flowing at all, requires
**sending bytes** — at minimum the `type=4` handshake the vendor app sends. The
build deliberately has no byte sender, and `WP-05` resolves every command to
`rejected: transport-unqualified` until a send/state/safe-off contract is signed.

That is the open decision. Nothing in this addendum promotes any capability:
`Motor command transport` stays **NOT BUILT**, `PROP STATE` stays `UNKNOWN`, and
no stop path exists or is tested.

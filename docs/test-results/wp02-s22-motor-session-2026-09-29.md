# WP-02 · Android RFCOMM diagnostic — real S22 ↔ motor session

Date: 2026-09-29
Device: Samsung S22 `<S22-serial>` (`SM-S901U`), Android 16 / SDK 36, 1080x2340 @480dpi
Build under test: `PREVIEW-SIM`, EAS artifact sha256 `a6b3058e…` (installed bytes hash-verified)
Package: `app.plotdeck.mobile`, `appId=10359`

## Headline

The read-only diagnostic opened a real RFCOMM socket to the physical motor and held a
`connected-read-only` session until explicitly disconnected.

**It received zero bytes and decoded zero frames.** A successful connection is not motor
data. No control was exercised, and motor authority did not change.

## Setup

The motor was already Bluetooth-bonded in Android; PlotDeck does not pair devices and that
remains correct (`Pair with motor` renders `NOT AVAILABLE`).

`android.permission.BLUETOOTH_CONNECT` was **not** granted by default. The manifest declares
it, and the panel states it requests the permission *after* the operator taps Inspect. For
this test it was pre-granted via `pm grant` (reversible) so the diagnostic could run without
a runtime prompt; the app's own prompt path was therefore not observed.

## Motor identity

| Field | Value |
|---|---|
| Name | `i-Pilot` |
| Address | `…19:8C` (partially redacted) |
| Type | `dual` |
| Class | `0x008010` |
| Bond | `bonded`, `BOND_TYPE_PERSISTENT`, `bredr_linkkey_known:T` |
| Cached SDP | 2 services, **2 in the audited set** |

## Session

Channel: **SPP** (serial port). The `vendor` channel is also offered by the UI but did not
open a confirmation dialog on tap; it is unverified and is not claimed here.

Confirmed independently from the Android Bluetooth stack log, not from the app's UI alone:

```
rfc_port_sm_execute: bd_addr:…19:8c, state:RFC_STATE_ORIG_WAIT_SEC_CHECK,
                     event:RFC_PORT_EVENT_SEC_COMPLETE
btif_sock_rfc.cc: on_cli_rfc_connect: connected to RFCOMM socket connections for device:
                     …19:8c, scn: 27, app_uid: 10359, id: 44
BluetoothSocket: connect(), socket connected. mPort=27
```

`app_uid: 10359` is `app.plotdeck.mobile` (`appId=10359`) — the socket was opened by
PlotDeck, not by the manufacturer app or a system component.

Observed in the panel after connecting:

| Field | Value |
|---|---|
| Session | `connected-read-only` |
| Bytes received | `0` |
| Prop | `unknown` |
| Observed epoch | `1 · connected-read-only` |
| Frames decoded | `0 (0 identical repeats)` |
| By type | `none` |

The panel's own caveat is the correct reading: *"Receiving bytes does not establish motor
state, acknowledgement or control."* Frame bodies are not interpreted because no field in a
received frame has verified meaning.

Disconnect was exercised and returned the panel to the device list cleanly.

## Authority did not change

Throughout, and after disconnect:

| Control | State |
|---|---|
| Motor authority | `NONE/UNVERIFIED` |
| PROP STATE | `UNKNOWN` |
| Transport | `diagnostic only` |
| Pair with motor | `NOT AVAILABLE` |
| Steer left / steer right | `NOT AVAILABLE` |
| Speed up / speed down | `NOT AVAILABLE` |
| Prop on / off | `NOT AVAILABLE` |
| Stop motor | `NOT AVAILABLE` |

`Motor command transport` remains **NOT BUILT**. `Live sonar` / D0 `data` / D0 `sonar` are
unchanged. Nothing is promoted by this session.

The capture-replay table on this screen stays labelled `CAPTURE REPLAY — not live bytes`: it
replays the audited WP-00 captures and does not show that PlotDeck can send.

## What this closes, and what it does not

Closes: the open question of whether the read-only diagnostic can reach the physical motor
over RFCOMM from a real device. It can, and the session is observable and terminates.

Does not close:

- Any motor **data** interpretation — 0 bytes received, 0 frames decoded.
- The **vendor channel** — unverified.
- **Command transport** — no byte sender exists by design.
- **Stop** — no tested stop transaction; the physical remote remains the only stop path.
- A **send/state/safe-off contract** — still requires sign-off before any actuation work.

## Incidental discovery

`ECHOMAP UHD2 94sv` is already Bluetooth-bonded to this phone (`LE`, no UUIDs). Relevant to
the Garmin UHD2 round-trip gate, which has not been run.

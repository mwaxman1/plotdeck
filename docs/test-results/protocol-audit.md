# WP-00 protocol audit — offline replay of the i-Pilot captures

Offline, read-only audit of `evidence/map.btsnoop`, `evidence/verify.btsnoop`,
`evidence/ipilot.btsnoop` and `evidence/tap_log.jsonl`, committed at the
pinned hashes in `verification-report.json`. No radio, device, motor or ADB
was touched; `tools/ipilot_drive.py` was not run.

## Reproduced: button identity

- **map run: 8/8** distinct button codes, each in its own non-overlapping
  window; **null tap: 0** mapped events.
- **verify run (shuffled, independent): 8/8**, same codes.
- `drive-first` is historical data: its 8 taps also correlate, but it is
  reported for accounting, not as a third test.
- Every mapped-code event in every capture is either matched to a labeled
  tap window or explicitly listed as pre-run activity in the report (8
  events per session, before the first labeled window). Nothing was
  cherry-picked; all non-idle codes (`f1`, `ff`, `f3`, the 8 mapped codes)
  are counted per window.

## Settled by this audit

| ID | Finding | Resolution |
|---|---|---|
| BT-A1 | Direction bit read backwards | Mapped button frames are **Sent by the phone** (flags bit 0 = 0); `dbff..` frames are phone→motor, `d9ff..` state/heartbeat frames are motor→phone. Confirmed per-frame against TShark 4.2.2. The original `docs/protocol.md` direction labels were wrong and are corrected. |
| BT-A2 | One shared L2CAP fragment buffer, no handle lifetimes | Reassembly keyed by (handle, **connection epoch**, direction); epochs increment on HCI Disconnection Complete. Synthetic tests cover reconnect/handle reuse and interleaved opposite-direction fragments. |
| BT-A3 | RFCOMM FCS/credits not validated | Frame boundaries, 1/2-byte lengths, P/F credit octets and FCS are now validated (UIH FCS over address+control). All vendor-channel frames in all three captures validate; a bad frame is a hard failure. |
| BT-A4 | "Year 4026" epoch prose, time-of-day matching | btsnoop timestamps are µs since 0000-01-01; Android writes `unix_us + 0x00dcddb30f2f8000`. The residual to the tap log is a **measured** ~+4 h with ±0.16 s per-tap jitter, derived from the (tap, event) deltas — never from time-of-day alone. The whole-hour shape is consistent with a local-time-vs-UTC timezone offset in one of the two clocks; the evidence does not show which clock or writer applied which convention, so the cause is a plausible hypothesis, not a demonstrated fact. |
| BT-A5 | No automated correlation | `tools/verify_protocol.py` reproduces the mapping deterministically and fails closed (nonzero exit) on any mismatch, malformed frame, dropped/truncated record or TShark disagreement. |

## Independent cross-check

TShark 4.2.2 (read-only subprocess, 120 s timeout per capture) versus the
native decoder, compared on (frame number, direction, DLCI, length, credits,
FCS, payload) for **every** RFCOMM data frame: `map.btsnoop` 6,178 rows,
`verify.btsnoop` 7,906 rows, `ipilot.btsnoop` 621 rows — **0 mismatches**.
The 16 map-run and 8 verify-run button frames are individually confirmed as
Sent with the exact expected payloads (see `independentFrameChecks`).

## Not proven: independent motor control

This audit reproduces **button identity** on the wire. It does **not**
establish that sending these frames ourselves actuates the motor: no send
contract, acknowledgement policy, session/initialization requirement,
prop-state feedback or stop semantics is known. `prop_toggle` is a toggle
with unobservable state in this evidence; nothing here can confirm a prop
stop. No powered test, no iPhone access, no chart app, and no live sender
exist in this slice. `protocol-profile.json` records
`movementEnabled: false` and an empty `supportedLiveCommands` list.

## Prose corrections made in this slice

`docs/protocol.md` and `README.md` previously claimed the mapped frames were
"motor -> phone", recommended time-of-day-only timestamp matching with a
"year 4026" epoch note, and described the tap driver as guarding foreground
and connection before every tap. All three claims were wrong and are
corrected; the driver (BT-A6) remains historical research tooling.

## Reproduce

```
sha256sum evidence/*.btsnoop evidence/tap_log.jsonl      # must match the pinned hashes
python3 -m unittest discover -s tests -p 'test_*.py' -v
python3 tools/verify_protocol.py --capture-dir evidence \
    --tap-log evidence/tap_log.jsonl \
    --out docs/test-results/verification-report.json \
    --profile-out docs/test-results/protocol-profile.json
```

Exit 0 means the full evidence matched; anything else is a FAIL report with
explicit reasons. The JSON files in this directory are generated test
results, not hand-written claims.

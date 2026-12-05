# WP-05c hardware attempt — motor radio unreachable (PAGE_TIMEOUT)

**Date:** 2026-10-05
**Hardware:** Samsung S22 `SM-S901U` (Android 16, SDK 36, arm64-v8a) ↔ Minn Kota i-Pilot (`…19:8C`)
**Build:** WP-05c computed-digest release APK, installed clean at 13:17 local
**Outcome:** **Frame B was never sent. The motor did not answer Bluetooth paging, so no connection was
established and therefore no bytes left the phone.** The decisive Frame B test remains unrun.

---

## What was attempted

| Step | Result |
|---|---|
| Install WP-05c release APK | Success · `BLUETOOTH_CONNECT: granted=true` |
| App launch, offline, standalone | Alive (pid), no fatal exception |
| Boat → Motor panel | Renders · `MOTOR AUTHORITY: NONE/UNVERIFIED`, `NOT BUILT` intact |
| Bluetooth diagnostics → **Inspect bonded devices** | Success · `inspection-only` |
| Locate i-Pilot in the bonded list | Found · `dual · class 8010 · bonded · 2 services, 2 audited` |
| Connect read-only · vendor (= the scn-27 path that worked 10-01) | **FAILED, four attempts** |

Every attempt produced the same sequence:

```
btsock_connect: device xx:xx:xx:xx:19:8c, type 1, app_uid: 10383
bta_jv_start_discovery: Started service discovery … rfcomm_slot_id: 14/16
actually_create_connection: xx:xx:xx:xx:19:8c EnqueueCommand (classic_link)
OnConnectFail: Connection failed classic remote:xx:xx:xx:xx:19:8c reason:PAGE_TIMEOUT(0x04)   ← ~6.4 s later
bta_jv_start_discovery_cback: … result:tSDP_STATUS::SDP_CFG_FAILED … scn:0
```

Attempts made: 13:30:25, 13:34:13, plus two more. **No variant ever succeeded.**

## The decisive evidence — it is the motor, not the phone

The phone's own Bluetooth connection record for the same remote device, two sessions apart:

```
10-01 13:50:53  RE_NAM:"i-Pilot" RE_OUI:F4:60:77 RE_COD:32784 RE_LTY:1  CO_CFR:0   ← success
10-05 13:34:19  RE_NAM:"i-Pilot" RE_OUI:F4:60:77 RE_COD:32784 RE_LTY:0  CO_CFR:4   ← page timeout
```

`CO_CFR` (connection failure reason) is **0 = success** on 10-01 and **4 = page timeout** today, for the
**same phone, same app, same bonded device**. The only variable is the motor's radio response.

**`PAGE_TIMEOUT(0x04)` is a radio-level fact, not a software one.** The phone transmitted page requests
(`EnqueueCommand (classic_link)`) and received **nothing back** within the page window. It is not a
permission problem, not a service-discovery problem, not an app defect — the link layer never
completed, so SDP never ran (`scn:0`). The phone's radio is proven capable: it connected to this exact
motor on 10-01.

## What was NOT done

- **Frame B was not sent.** It could not be — no connection existed.
- **Frame A was not sent.** Same reason. Zero bytes left the phone.
- **No control frame of any kind.** The write path remains exactly as narrow as before.
- The app behaved correctly throughout: it refused, reported `connect failed: IOException`, and left
  `Session: disconnected`, `Bytes received: 0`. **Nothing was fabricated and nothing was guessed.**

## Corroborating state

- Phone battery 82% (charging, not a power issue).
- Bluetooth `enabled: true, state: ON`.
- Bonded record intact: `i-Pilot`, `00000000-deca-fade-deca-deafdecacaff`, SPP.
- No `ACTION_ACL_CONNECTED` to `…19:8c` occurred **at any point today** — the motor never answered.

## Likely causes, in order

1. **Range / obstruction.** The page never completes; distance or a metal hull between phone and motor
   unit produces exactly this. The 10-01 success was with the phone beside the motor.
2. **Motor BT not awake.** Many trolling-motor controllers only advertise once the system is powered and
   has not idled into a sleep state. "Motor is on" (prop/system power) is not necessarily "motor's
   Bluetooth radio is awake and accepting a new link."
3. **The physical remote may hold the link.** If the i-Pilot remote is powered and actively linked, the
   motor may not accept an additional pager. The 10-01 run may have had the remote off.

Cause 1 is the cheapest to eliminate first and should be tried before anything else.

## Note on the next run — one behaviour worth knowing before tapping Transmit

Reading `apps/mobile/app/boat/motor.tsx` (the WP-05c version), Frame B is now sent by an **automatic
effect**, not a second tap:

```
useEffect(() => { if (!hand.armed || hand.frameBSent || !hand.digestComputed …) return; …
  probe.current.frameBBytes(digest);                       // validated against this epoch
  setDiagnostic(await sendMotorSessionHandshake(address, service, digest)); })
```

So one operator tap on **Send session handshake…** emits Frame A, and once the motor's challenge
arrives and the digest is computed, **Frame B follows automatically without further confirmation.**
This is disclosed in the transmit dialog ("…then computes the 20-byte response … and sends Frame B"),
and native still enforces at most one of each per epoch. It is flagged here because it means the
single operator authorisation covers **both** outbound frames.

## Requirement to finish the test

The motor must answer paging. Concretely: phone within a metre or two of the motor unit, nothing
metal between them, system powered, and — if it still times out — the physical i-Pilot remote powered
**off** so the motor has no existing link. Once a connection reaches `connected-read-only`, the single
tap completes Frame A, and the automatic effect issues Frame B. Only then can we say whether the motor
**accepts** our computed digest, which remains the last open question in the handshake work.

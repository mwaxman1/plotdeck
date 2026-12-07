# Protocol SOLVED: the motor handshake digest is a pure function of the challenge

**Date:** 2026-09-30
**Method:** static analysis of the vendor Android app (`com.joi.iPilot`), done for interoperability; reproduced
**all 10 recorded challenge→response pairs exactly**.
**Verdict:** there is **no secret and no per-device key**. PlotDeck can compute the correct
response to **any** challenge the motor issues, including ones never recorded.

---

## The algorithm's structure

The handshake is: send Frame A (`50 04 00 00`, empty, first); receive one 128-byte challenge;
compute SHA-1 over three segments in order — challenge[79..119], a 32-byte window of a 48-byte
constant (`t0`) starting at offset `(challenge[0] >> 1) & 15`, and challenge[3..48]; XOR each of
the 20 digest bytes with challenge[57 + i]; send Frame B (`50 04 14 00` + the 20 bytes).

`t0` is a 48-byte constant compiled into the vendor app. The constant and the vendor's decompiled
source are not reproduced in this repository.

## Why this is conclusive

`tools/motor_digest.py` implements the structure above and reproduces **10/10** recorded pairs:

```
pair0: MATCH  1b1d071ed59021bc2752c90f6987eff5ff01acc1
pair1: MATCH  0aa0e94b0e54400d9c8e984d0b517e513e536b1f
…
pair9: MATCH  425ef86b18966704802eb93de62a983f13b7992e

10/10 recorded pairs reproduced
```

Ten independent exact hits on 20-byte outputs is not coincidence — a wrong algorithm matches
zero. A byte-flip sensitivity check confirms every input matters:

| mutated | result |
|---|---|
| challenge byte 79 (segment 1 start) | digest changes |
| challenge byte 3 (segment 3 start) | digest changes |
| challenge byte 57 (XOR byte) | digest changes |
| challenge byte 0 (t0 offset selector) | digest changes **for the pairs where the offset shifts** |

The selector `(b[0] >> 1) & 15` takes **8 distinct values** across the 10 recorded pairs
(`0,1,2,5,8,9,10,15`), so it is live rather than incidental — the motor controls which 32-byte
slice of `t0` is mixed in, and our implementation handles that.

## Consequences — this changes the plan

1. **No key exists.** The earlier "no key" claim was reached by a broken scan and withdrew; the
   *replacement* worry ("there is a motor-side secret we cannot obtain") is now also dead, for a
   better reason: the transform is **self-contained in the challenge plus a public constant**.
   The vendor app holds no secret because there is nothing to hold.

2. **The replay table becomes optional.** `tools/motor_digest.py` computes the correct response
   to *any* challenge. A motor that issues a never-before-seen challenge — the expected case,
   since all 10 recorded challenges are distinct — is now answerable rather than a dead end.

3. **The app is shareable.** Sharing with a friend needs no capture from his motor, no
   key-extraction step, and no per-device provisioning. `t0` ships in the app.

4. **Frame A first is confirmed by the vendor's own code**, not just our capture reading:
   the app writes `50 04 00 00` and sends it *before* any read. The empty-frame-first ordering
   is now source-confirmed, independently of the packet captures.

## What is still NOT proven

Solving the digest does **not** mean the motor will accept our frames. The remaining unknowns
are unchanged and must be settled on hardware:

- Whether the motor accepts Frame A and whether it accepts our computed Frame B.
- Whether the motor's session logic requires anything else (device identity, ordering, timing).
- Whether writing to the motor is advisable at all — this remains a **write path to physical
  equipment**, and the same caution applies as before.

**Capability is unchanged:** transport `NOT BUILT`, authority `NONE/UNVERIFIED`, every control
disabled, zero bytes ever sent to the motor.

## Reproducing

```bash
python3 tools/motor_digest.py --self-test                       # 10/10
python3 tools/motor_digest.py --challenge <256 hex chars>       # digest for any challenge
```

`t0` is not distributed with this repository: `tools/motor_digest.py` reads it only from `--t0 <path>`
or `PLOTDECK_T0`, and without it `--self-test` prints SKIP. The 10/10 result above was obtained
with the constant supplied locally.

## Correction trail

This is the third revision of this question, and the honest record matters:

1. "The handshake is unrecoverable" — **wrong** (it was replayable).
2. "No crypto in the vendor app, no key exists" — **wrong**; a broken dot-vs-slash-notation grep
   produced a false negative, and static analysis of the app proved it does run SHA-1.
3. **This document** — the digest is a pure function of the challenge; no key exists, for a
   reason that is now *demonstrated* rather than assumed.

The earlier replay table also shipped 40% wrong (6/10) and was corrected under the same re-audit.

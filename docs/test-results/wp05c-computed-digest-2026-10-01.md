# WP-05c — Computed session digest

**Date:** 2026-10-01
**Slice:** replaces the replay-table lookup with the **computed** digest
**Result:** the app can answer **any** challenge. Whether the motor *accepts* Frame B is still untested.

---

## Why this slice exists

The WP-05b probe could only answer a challenge that byte-matched one of the committed replay
pairs. The first live motor run (2026-10-01) showed that gate was wrong:

- the motor issued a **novel** challenge, `558bf2626d595396…`;
- the probe refused Frame B **by design**;
- the motor **streamed `type 2`/`type 3` anyway** (137 bytes received, 4 sent).

So the only reason Frame B was skipped was obsolete: the digest is computable for any challenge
from the algorithm recovered out of the vendor app.

## What was built

| File | Role |
|---|---|
| `apps/mobile/src/motor/sha1.ts` | Pure-TypeScript SHA-1. **No new dependency** — not `expo-crypto`, not `js-sha1`, not `node:crypto`. |
| `apps/mobile/src/motor/digest.ts` | `computeSessionDigest(challenge)`, an exact port of `tools/motor_digest.py`. |
| `apps/mobile/src/motor/t0.ts` | `t0` is `null`: the 48-byte vendor constant is not distributed with this repository. |
| `apps/mobile/src/motor/handshake.ts` | `frameBBytes` is now an **epoch-bound method**; `challengeMatched` replaced by `digestComputed` + `challengeRecordedMatch` (provenance only). |
| `apps/mobile/app/boat/motor.tsx` | Copy updated: the response is **computed**, not looked up. |
| `apps/mobile/test/motor-handshake.test.ts` | Rewritten for the computed contract. |

## The algorithm in force

```
buf = challenge(128) ++ 0x00                    # 129-byte vendor receive buffer
d   = sha1( buf[79..120) ++ t0[(buf[0]>>1)&15 .. +32] ++ buf[3..49) )
digest[i] = d[i] ^ buf[57 + i]                  # for i in 0..19
Frame B = 50 04 14 00 ++ digest
```

## The guard is now *stricter*, not looser

`frameBBytes(digestHex)` refuses unless the digest is **exactly**
`computeSessionDigest(thisEpochChallenge)`. It also still requires:

- an open session in this epoch,
- Frame A already sent,
- a 128-byte challenge received,
- Frame B not yet sent this epoch.

An invented, derived, guessed, zero-filled or **wrong-challenge** digest cannot reach the wire. The
replay table remains in the repo for provenance and is **no longer a gate**; no send path consults
it.

## Verification (run independently, not taken from the builder)

| Gate | Result |
|---|---|
| `npm run typecheck` | **0 diagnostics** |
| `npm test` | **639/639, 47 files** (baseline 629 → +10) |
| `python3 tools/motor_digest.py --self-test` | **10/10 pairs** |
| `python3 tools/verify_replay_table.py` | **all 10 pairs match** |

**Decisive test:** all **10** recorded pairs reproduce through the TypeScript port.
**SHA-1 vectors:** `""`, `"abc"`, the 448-bit message, and 1,000,000 × `"a"` — all match.
**`t0`:** not distributed; digest-dependent tests are skipped without it and a test asserts Frame B is refused.

### Mutation testing (hash-confirmed restores)

| Mutation | Result |
|---|---|
| force the `t0` offset selector to `0` | **KILLED** — 2 tests fail |
| delete the final XOR loop | **KILLED** — 2 tests fail |
| swap the two SHA-1 segments | **KILLED** — 2 tests fail |

`digest.ts` sha `3d3daa09d27cb4c5` confirmed restored after each mutation.

### New capability test

A **novel** challenge (not in the table) now yields `challengeRecordedMatch === false` **and**
`digestComputed === true`, with `refusalB === null` and a successful `frameBBytes`. That is the
whole point of the slice: an unrecognised challenge is answerable instead of a dead end.

## No control capability was added

- `assertNoControlPayload()` is unchanged and still enforced: only the two templates are
  producible, `frame[1]` must be `0x04`, and no `15 <C>` adjacency can appear.
- **No new send surface** — `frameABytes()` plus the epoch-bound `frameBBytes()`.
- Transport `NOT BUILT`, authority `NONE/UNVERIFIED`, every steering/speed/prop control disabled.
- **No Kotlin changed** (the native one-shot guard is untouched).

## Still NOT proven

- **Whether the motor accepts our Frame B.** That is a hardware question and requires a device
  run. The read path is already proven (Frame A alone yields streaming); this slice only enables
  the experiment.
- The 9 bytes of stream following the challenge remain **uninterpreted**.
- **n = 1 session** — one observed challenge, one session.

## Provenance of the algorithm

Recovered by static analysis of the vendor app (`com.joi.iPilot`), done for interoperability, and
reproducing all 10 recorded pairs exactly. The 48-byte constant and the vendor's decompiled source are
not reproduced in this repository. See `docs/test-results/wp05b-digest-recovered-2026-09-30.md`, which also records the
two earlier wrong answers on this question ("unrecoverable", then "no crypto / no key") and how
each was falsified.

# Motor handshake: correctness re-audit — two defects found and fixed

**Date:** 2026-09-29
**Trigger:** the operator asked "are you sure your solution is correct?" after the motor could
not be reached on air (`PAGE_TIMEOUT`). The question was warranted: **the answer was no.**
**Scope:** re-derive the handshake from the raw captures with the repo's own decoder, and
re-test every load-bearing claim rather than re-asserting it.

---

## Defect 1 — the committed replay table was 40% wrong

`docs/test-results/protocol-replay-table.json` held **8** entries; the captures contain **10**
distinct challenges. Of the 8 committed entries, **2 were missing and 2 had responses attached
to the wrong challenge** — 6/10 correct.

| challenge (first 8B) | committed response | actual response | verdict |
|---|---|---|---|
| `41f24583…` | `1b1d071e…` | `1b1d071e…` | ok |
| `f36ddd9b…` | `0aa0e94b…` | `0aa0e94b…` | ok |
| `01ceccfb…` | `7df95ea2…` | `7df95ea2…` | ok |
| `7f47cf6e…` | `d7cdedaa…` | `d7cdedaa…` | ok |
| `a3fe4256…` | `23ae7b49…` | `23ae7b49…` | ok |
| `71cb869e…` | `2e1392f3…` | `2e1392f3…` | ok |
| `d55cfe05…` | — | `266dbee6…` | **missing** |
| `cb36a146…` | — | `1c10caa6…` | **missing** |
| `55b0356a…` | `266dbee6…` (**wrong**) | `5b40cbda…` | **mismatched** |
| `a5521a3d…` | `1c10caa6…` (**wrong**) | `425ef86b…` | **mismatched** |

**Root cause.** The table was assembled by parsing `sent|0x04|0` / `rcvd|0x04|128` /
`sent|0x04|20` out of the decoder's *aggregate census* (`app_type_census`), which groups frames
by shape and **discards capture order**. With 10 challenges sharing the shape `rcvd|0x04|128`
and 10 responses sharing `sent|0x04|20`, the pairing was positional and drifted. Two entries
also went missing at the tail. The correct procedure sorts `app_frames` by RFCOMM
`frame.frame_number` and walks challenge→response **in order**.

**Why it mattered.** `lookupRecordedResponse()` keys on the **full 128-byte** challenge, so a
wrong entry is not a wrong answer — it is a miss. Two recorded challenges would have returned
`null`, and Frame B would have been refused for the mismatched ones. Fail-closed, therefore not
dangerous, but the fallback was silently weaker than the report claimed.

**Fix.** Table regenerated from the captures in true order: **10/10 correct**, deduplicated by
challenge, with `observed_in` derived from the captures. Conflicts: none (no challenge maps to
two responses).

**Prevention.** `tools/verify_replay_table.py` re-derives every pair from
`evidence/*.btsnoop` and fails non-zero on any wrong, missing or extra entry. It is wired into
CI (`checks` job). Mutation-tested: swapping two responses and truncating a challenge are both
caught (`rc=1`).

## Defect 2 — the "no crypto / no key exists" claim was false

An earlier analysis concluded the vendor app `com.joi.iPilot` had "zero crypto, zero RNG, no
native libs", and therefore that "no key exists". **That was wrong, and it is withdrawn.**

Static analysis of the vendor app shows executable code that computes a digest: it obtains a
SHA-1 `MessageDigest`, calls `update()` three times and then `digest()`.


The response is exactly 20 bytes = SHA-1 length.

**Root cause of the mistake.** The original scan grepped **dot-notation** patterns
(`javax.crypto`, `Mac;`, `Cipher`, `SecretKey`) against dex **slash-notation** symbols
(`javax/crypto`, `Ljava/security/MessageDigest;`). Those patterns can never match a dex string
table, so the scan returned zero and was read as proof of absence. A negative result from a
pattern that cannot match is not evidence.

**What is still true, re-tested:**

- The **empty Frame A comes first.** All 21 handshakes across the three captures run
  `sent len=0 → rcvd len=128 → sent len=20`, and the phone's empty frame is the **first app
  frame of every connection**. Verified independently via ordered `app_frames`, the RFCOMM
  `addr` byte (`0xdb` phone / `0xd9` motor), and the btsnoop `flags & 1` direction bit.
- Frame A bytes are exactly `50 04 00 00`; Frame B is `50 04 14 00` + the 20 digest bytes.
- The response is **not** a window of the challenge, **not** `sha1`/`md5` of the challenge or of
  any single window of it, and **not** an HMAC under any of ~2,558 candidate strings harvested
  from the APK. ~30 hypotheses tested; none reproduce it.
- **n = 1 session.** All three captures begin at the same instant
  (`1790168559780893` µs) — they are one physical motor session recorded three times, not three
  independent sessions. The apparent 3× confirmation is really 1×.
- Challenges are **distinct and high-entropy**: 10/10 unique, 128 bytes, ~7.85 bits/byte, no
  16-byte block shared between handshakes. A per-session derivation is now **expected**, not
  ruled out.

**Consequence for the plan.** The replay table is a **stopgap, not a solved protocol.** Because
challenges are per-session, a live motor will most likely issue a challenge we have never
recorded, and the probe will correctly refuse (fail-closed) rather than guess. Whether the
motor accepts Frame A and streams **without** requiring a digest — the hypothesis that would
make the app shareable without any key at all — remains **unproven and is the single most
valuable thing the next hardware run can settle.**

## Live hardware attempt (this session)

Two connects attempted on the real S22 (`SM-S901U`, Android 16, arm64); both failed at the
radio layer before any byte was sent:

```
OnConnectFail: Connection failed classic remote:…19:8c reason:PAGE_TIMEOUT(0x04)
HCI_ERR_PAGE_TIMEOUT
SDP service discovery failed … tSDP_STATUS::SDP_CFG_FAILED
```

`PAGE_TIMEOUT` = the phone paged the motor and the motor never answered. Corroborated by the
ACL history: the motor's last `ACTION_ACL_CONNECTED` was **11:44**; since **14:39** the phone
has been connecting to the car (`…DC:AD`) instead. No code path is implicated — the same
`createRfcommSocketToServiceRecord(SPP UUID)` succeeded this morning at `scn 27`. **Zero bytes
were sent to the motor.**

## Gates

| Gate | Result |
|---|---|
| `npm run typecheck` | 0 diagnostics |
| `npm test` | 629/629, 47 files |
| `python3 tools/verify_replay_table.py` | all 10 pairs match |
| verifier mutation test (swap / truncate) | both caught, `rc=1` |
| Kotlin source holds no table bytes | passes (guard intact) |

Two tests hard-coded the wrong count (`expect(...).toBe(8)` / `toHaveLength(8)`) and were
changed to derive from the table, so the count can no longer be asserted wrong. The underlying
guard — that no committed challenge or response byte appears in the Kotlin source — is
unchanged and still passes.

## Honest status

- The **table defect is fixed and gated**; it can no longer recur silently.
- The **crypto claim is corrected**; a motor-side secret is plausible again and the derivation
  is **unknown**.
- The **empty-frame-first ordering is solid** (21/21 handshakes) but was never the weak point —
  the weak point is whether the motor accepts Frame A **without** a valid digest.
- **Nothing about motor capability changed.** Transport remains `NOT BUILT`, authority
  `NONE/UNVERIFIED`, every control disabled.

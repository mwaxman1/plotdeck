# WP-05b — session-handshake probe (bounded send), 2026-09-29

Branch: `slice-wp05b-handshake-probe` (this commit). Spec: `~/.hermes/missions/plotdeck-d2d3/spec-wp05b.md`.

## What was added

A bounded, one-shot session-handshake send to the Android diagnostic module plus a JS-side
probe/state layer and an operator affordance on the Motor panel. This exists to test the
corrected WP-02 finding: the phone speaks first (frame number 946 in `ipilot.btsnoop`, an
**empty** `type=4` frame), so the primary hypothesis — *the empty frame alone unblocks the
motor* — can now be tried once per connection. Neither outcome is assumed; the experiment has
NOT RUN yet (see below).

- `apps/mobile/src/motor/handshake.ts` (new): the two frame templates, the loaded committed
  replay table, `lookupRecordedResponse()`, the `assertNoControlPayload()` mutation guard and
  `HandshakeProbe` (per-epoch state + monotonic receive transcript).
- `apps/mobile/modules/plotdeck-motor-diagnostics/android/.../PlotdeckMotorDiagnosticsModule.kt`:
  `sendSessionHandshake(address, service, digestHex?)` — template-only writes, one-shot per
  connection epoch, template+mutation assertion before every write, `sent` event echo.
- `apps/mobile/modules/plotdeck-motor-diagnostics/index.ts`: `sendMotorSessionHandshake()`
  wrapper; the digest is the only non-id parameter (a validated 40-hex string or null).
- `apps/mobile/src/motor/observations.ts`: native `sent` echo type + sent-byte accounting.
- `apps/mobile/app/boat/motor.tsx`: the probe panel, one explicit confirmation before any
  transmission, transcript/outcome rows, auto-replay arming carried by the operator tap.
- Tests: `apps/mobile/test/motor-handshake.test.ts` (new), updated
  `apps/mobile/test/motor-diagnostics.test.ts` boundary assertions.

## The exact bytes this module can emit (complete list)

| Frame | Bytes | When |
|---|---|---|
| Frame A (empty handshake) | `50 04 00 00` | ≤ 1 per connection epoch, after the operator tap |
| Frame B (recorded response) | `50 04 14 00` + one of the 8 committed 20-byte digests | ≤ 1 per epoch, only after Frame A and only for a challenge that byte-for-byte matches one of the committed rows |

Nothing else. No encoder exists in this repository; both templates are constants in
`src/motor/handshake.ts` and `PlotdeckMotorDiagnosticsModule.kt`.

## Where the 20-byte digest comes from

The digest is **loaded, verbatim, from the committed replay table**
(`docs/test-results/protocol-replay-table.json`, challenge→response pairs observed in the
vendor app's own traffic) at JS import time. The Kotlin module holds **no copy** of the table
(a source test fails if any committed challenge/response byte sequence appears in the Kotlin
source) and contains no crypto, hashing, randomness or derivation code. The 20-byte digest is
**not computable from this repository**: an exactly-matching challenge is required to send it,
and any other response (invented, derived, guessed, zero-filled) is refused in both
`frameBBytes()` and the native module.

**CORRECTION (2026-09-29, later analysis).** An earlier version of this report claimed the
vendor app "contains no crypto" and that "no key exists". **That claim was wrong** and is
withdrawn. Static analysis of the vendor app (`com.joi.iPilot`) shows it really does compute a
digest: it obtains a SHA-1 `MessageDigest`, calls `update()` three times and then `digest()`.


The response length (20 bytes) matches SHA-1 exactly. The earlier scan missed this because it
grepped dot-notation (`javax.crypto`, `Mac;`) against dex slash-notation (`javax/crypto`,
`Ljava/security/MessageDigest;`) — a pattern that can never match. Two further facts follow:

- The challenge is **not** constant. All 10 recorded challenges are distinct, 128 bytes, with
  ~7.85 bits/byte entropy and no shared 16-byte blocks between handshakes.
- All three captures begin at the **same instant** (`1790168559780893` µs), so they are one
  physical motor session recorded three times, **not** three independent sessions. We therefore
  have **n = 1 session** of evidence, not three.

So a motor-side secret is now plausible. What remains established: the response is not a
window of the challenge, not a plain SHA-1/MD5 of the challenge or of any single window of it,
not an HMAC under any string in the APK, and not reproducible by any of ~30 tested
hypotheses. **The derivation is unknown, and an unknown stays unknown.** The replay table is a
stopgap, not a solved protocol.

## Guards (each with a test that fails without it)

1. **Template-only writes.** The native module can produce only `FRAME_A` / `FRAME_B_HEAD +
   validated digest`; `assertHandshakeTemplate()` refuses any other buffer shape. JS mirrors
   this with `assertNoControlPayload()`, run in both producers, and again on every native
   `sent` echo.
2. **One-shot per connection epoch.** `frameAEpoch`/`frameBEpoch` are set at most once per
   epoch and reset on the next connect; a second call in the same epoch is refused, not queued.
   Frame B additionally requires Frame A to have been sent in the same epoch.
3. **Digest validation.** Frame B without a digest → Frame A. A digest that is absent, not 20
   bytes, not hex, or not one of the eight committed responses → refused, nothing transmitted.
4. **Mutation guard.** No outbound buffer may contain the `15 <code>` (`15 f1`) button/poll
   body adjacency, and the frame type must be `0x04`; checked in Kotlin and in JS.
5. **Surface.** No method accepts arbitrary bytes: no `outputStream` accessor, no generic
   write, no byte-array parameter anywhere in the JS wrapper or native signatures.
6. **Capability freeze.** `Motor command transport` stays `NOT BUILT`, `PROP STATE` stays
   `UNKNOWN`; the UI still renders every disabled control; no stop path was added.

## Operator confirmation copy (verbatim from `app/boat/motor.tsx`)

"This transmits bytes to the motor. It sends the 4-byte empty handshake frame (50 04 00 00),
and, only if the motor replies with a 128-byte challenge that byte-for-byte matches one of the
8 recorded challenges, replays that challenge's recorded 20-byte response from the committed
replay table. Nothing else is sent, and each frame at most once per connection. This is the
first non-read-only action in this build: until now PlotDeck has only read. There is still no
stop control; the physical motor remote remains the only stop path."

## Mutation results

`test/motor-handshake.test.ts` mutates each guard at the test level; every mutation fails:

| Mutation | Result |
|---|---|
| Any button frame (`50 01 08 00 <seq> 15 <11/22/33/44/55/69/99/bb> …`) through the producer | REFUSED (test: "every button frame shape … is refused") |
| `15 f1` poll body anywhere in an outbound buffer | REFUSED (template refusal first; the adjacency clause is exercised on template-shaped buffers) |
| Digest absent / 19 / 21 / non-hex / zero-filled / invented bytes | Frame B refused, nothing sent |
| Second Frame A or Frame B in the same epoch | Refused, not queued; fresh epoch grants exactly one more |
| Caller supplies arbitrary bytes | Impossible by surface (no byte-array parameter); asserted by test |
| Committed digests through the guard | All 8 pass (no false positive) |

The JS guard and the Kotlin guard check the same shape + adjacency rules; the eight committed
responses were verified to contain no `15 <button|f1>` adjacency, so the guard can never
false-positive on legitimate replay data.

## Capability and boundary status (unchanged)

- `src/status/capability.ts` untouched: `Motor command transport` = `NOT BUILT`.
- `src/motor/motorState.ts` untouched: `PROP_STATE = 'UNKNOWN'`; all
  `DISABLED_MOTOR_CONTROLS` (pair, steer, speed, prop, stop) remain disabled.
- No stop path; no steering/speed/prop control; no existing disabled control enabled.

## Gates

| Gate | Result |
|---|---|
| `npm test` (repo root) | **PASS — 629 tests, 47 files (includes 24 motor/WP-05b tests)** |
| `npm run typecheck` (repo root) | **PASS — 0 diagnostics** |

An unrelated pre-existing environment flake was touched minimally and disclosed:
`test/chartpack.test.ts` ("installs every member byte-for-byte, then activates") needs
~6.5–7 s on this machine and hit vitest's default 5 s timeout — failing identically on the
clean HEAD of this branch (verified with `git stash`). The test passes given time; an explicit
`20000` ms timeout argument (measured value noted in the test) was added to that one test so
the root gate is deterministic on slower machines. No test logic changed.

## Not run / unknown (nothing invented)

- **Physical runs: NOT RUN.** No S22 or motor was connected in this environment; the probe has
  never transmitted on air. Whether the motor unblocks on Frame A alone, challenges, matches
  the table, or streams afterwards is **unknown until a supervised device run**.
- Android native build (`gradle assembleRelease`): NOT RUN (no Android SDK here). Kotlin was
  reviewed against the module's existing compile-green structure and boundary tests.
- Whether the vendor app re-derives per-session digests: **likely yes, and still unknown.**
  CORRECTED 2026-09-29: the vendor app **does** run `MessageDigest.getInstance("SHA-1")` with
  three `update()` calls and `digest()` (static-analysis finding in the section above), and all 10
  recorded challenges are distinct — so a per-session derivation is now expected, not ruled
  out. The committed pairs remain opaque recorded bytes and the derivation is unsolved.
- No challenge outside the committed table has been observed live; if one arrives in a future
  device run, it is recorded and the probe stops — never a guess. Given the challenges are
  distinct per handshake, a novel challenge is the *expected* live outcome; the replay table is
  a fallback for the recorded ones only.

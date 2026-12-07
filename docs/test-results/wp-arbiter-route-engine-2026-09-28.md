# Slice 21 — Command arbiter and supervised route engine (fail-closed, no transport)

September 28, 2026. Branch `slice21-arbiter`, based on `main` at `111837c`. Policy layer and
simulator only.

## Plain statement

- **Transport is unqualified. No transport is bound.** There is no send call, byte producer,
  output stream or wireless write anywhere in this slice.
- **All commands fail closed.** Every request to the arbiter resolves
  `status: 'rejected', reason: 'transport-unqualified'`, whatever its transaction, source,
  epoch or link state.
- **The route engine is a simulator only.** It reports `simulator-only, live execution
  unavailable` and has no path to the arbiter's `submit`, a transport or native code.
- **No physical test was performed.** No phone, motor or radio was used.
- **WP-05 movement remains gated** on a verified send/state/safe-off contract and supervised
  physical tests. Nothing here qualifies any capability.
- `tools/ipilot_drive.py` was not run. `evidence/` was not modified.

## Built

| Component | Files | Tests |
| --- | --- | --- |
| Versioned capability profile (`ARBITER_PROFILE` v1: transport and `observeProp`, `safeOff`, `release`, `takeover`, `sensing`, `interruptionOutcome`, `independentExpiry` all `unqualified`; 250 ms intent expiry; one outstanding transaction; hold maximum `null` = unmeasured) | `apps/mobile/src/motor/arbiter.ts` | `test/arbiter.test.ts` › *arbiter fails closed* |
| Semantic policy `evaluate()`: request IDs, duplicate IDs, freshness/expiry (also future-dated), queue bound, authority epochs, link not ready, latched fault, unknown transactions, source authority, hold limit/bounds. Transport is checked first; every violation is recorded | `src/motor/arbiter.ts` | *arbiter policy guards* (each guard isolated against a hypothetical qualified profile inside the pure function only) |
| `CommandArbiter`: authority epoch (bumped by `newAuthorityEpoch`, and by every link change), disconnect/fault states with fault latch until `clearFault`, bounded journal, declared native-owned `releaseDeadline` for holds (no JS timer). Result states `accepted/written/acknowledged/observed/rejected` declared; only `rejected` is produced | `src/motor/arbiter.ts` | *arbiter fails closed*, *arbiter policy guards* |
| Negative tests: voice, weather, crew/sync, GPX import, route editing, UI events — each is a separate test: the source is rejected with `source-has-no-authority` for all eight transactions (and still `transport-unqualified`), and its modules/screens do not import the arbiter or engine | `test/arbiter.test.ts` › *inputs with no actuator authority* | 6 tests |
| No-bytes guard: new files contain no typed arrays/buffers, writes, streams, `send*`/`encode`/`serialize`, hex literals, frame/native/network imports; export surfaces pinned; every arbiter output deep-scanned for byte-shaped data | `test/arbiter.test.ts` › *no-bytes guard* | 3 tests |
| Deterministic route engine: fixed frozen revision; reviewed joining leg required; bounded segments (≤ 5 km incl. join) and ≤ 100 points; adjacent waypoints closer than 2 × arrival radius refused; GNSS stale/inaccurate/out-of-order/jump (> 15 m/s implied) pause; arrival = 3 consecutive in-radius fixes each with accuracy < radius/2; geodesic cross-track (off-track pauses); pause / explicit skip / completion with simulated pause/off; no auto-resume; revision conflict pauses; every input journaled with its decision; `simulate()` harness | `apps/mobile/src/routeEngine.ts` (reuses `geo.ts` Vincenty and `routeGuidance.ts` `fixProblem`/`legAdvice`, now exported) | `test/routeEngine.test.ts` (21 tests) |

Policy defaults are the 03 §5/§6 provisional proposals, not measured values.

## Fail-closed evidence

From `test/arbiter.test.ts` › *even a request that passes every other guard is rejected for the
transport alone*: an operator `stop` on a connected link, current epoch, fresh, unique ID,
resolves to

```json
{ "requestId": "r1", "status": "rejected", "reason": "transport-unqualified",
  "violations": ["transport-unqualified"], "authorityEpoch": 2, "decidedAtMs": 1050,
  "releaseDeadline": null }
```

The sweep test submits 8 known transactions plus `prop-toggle`, `raw-bytes` and an empty
transaction, from 9 sources (including `cloud`), over 3 link states (297 requests): all
`rejected: transport-unqualified`.

## Checks

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | PASS (exit 0) |
| Mobile tests | `npm test` | PASS — 578 tests in 43 files (46 new: 25 in `test/arbiter.test.ts`, 21 in `test/routeEngine.test.ts`; baseline 532) |
| Protocol tools | `python3 -m unittest discover -s tests -p 'test_*.py'` | PASS — 52/52 |
| Five-tab pin | `test/routes.test.ts` (part of `npm test`) | PASS |
| Mutation check | local script: 41 single-line mutations applied one at a time, then `npx vitest run test/arbiter.test.ts test/routeEngine.test.ts test/local-intent.test.ts`, source restored | 41/41 KILLED |

Mutations killed: removing the transport check; returning `accepted`; removing each of the
unknown-transaction, source-authority, duplicate-ID, expiry (and future-date), epoch, queue,
fault, hold-unmeasured and hold-bound guards; granting `voice` authority; dropping the fault
latch, the link-change epoch bump or the epoch increment; adding a byte array to a result, an
`encodeFrame` export, a `sendBytes` method, a `setTimeout`; removing "motor" from the voice
refusal grammar; importing the arbiter/engine from weather, crew, GPX, route editing and the
chart tab; importing `motor/frames` into the engine; making live execution available; and
removing the reviewed-join, segment-bound, adjacent-ambiguity, jump, out-of-order, stale,
no-auto-resume, revision-conflict, arrival-accuracy, cross-track, resume-freshness,
skip-needs-pause and frozen-revision guards.

## NOT RUN

- CI — GitHub Actions is blocked by the billing cycle limit until October 1; all checks above
  are local only.
- Any native build, APK, device, S22 or iPhone run. No APK hash exists for this slice; the
  change is TypeScript only and is not wired to any screen.
- Any motor connection, transmission or physical/supervised test.
- On-water or recorded-GNSS replay: simulator inputs are synthetic (Vincenty direct offsets).

## NOT DONE

- A transport, encoder or native command module (WP-05, gated).
- UI for the route engine; the advisory guidance screen still uses `routeGuidance.ts`.
- Recorded-track fixtures for the simulator.
- Measured profile values (hold maximum, sensor age, speed envelope).

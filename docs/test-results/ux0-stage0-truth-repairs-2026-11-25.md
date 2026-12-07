# UX-0 Stage 0 — truth repairs

**Date:** 2026-11-25
**Branch:** `claude/ux-stage0` (base `main` at `027dcec`)
**Spec:** `docs/ux/02-FEATURE-SET.md` §5 Stage 0; decisions D1, D2, D3 and D8 in `docs/ux/08-DECISIONS.md`
**Device evidence:** **NOT RUN.** No emulator could start on this host (`emulator -accel-check`: `/dev/kvm is not found`; `/proc/cpuinfo` shows no `vmx`/`svm`). No S22 was attached. Nothing below is an emulator or S22 result.

## Decisions applied

The owner did not answer these one by one. Each follows the recommendation labelled in `08-DECISIONS.md`.

| Decision | Option taken | Effect |
|---|---|---|
| D1 handshake vs read-only wording | B, plus A's wording for the builds that keep it | `BuildModePresentation.handshakeProbe` is `false` for `preview-sim`. The probe is not rendered there and every send path returns first. Development and preview-live motor lines, `MOTOR_TRANSPORT_STATUS`, `CLAUDE.md` and `README.md` now say that the session handshake is the only thing that can be sent |
| D2 `Mark spot` on a stale fix | A | Disabled when the fix is older than 30 s, with the reason beside it. Re-checked at the tap. Catches unchanged |
| D3 split Motor link diagnostics | A | New route `app/boat/motor-diagnostics.tsx`. The Motor panel imports no link or send function |
| D8 `statusRows` | A | Function and its two tests removed. Nothing else read it |

## Work done

| Stage 0 item | Gap | Commit |
|---|---|---|
| Back row on every stack screen, naming where it returns (from navigation history; canonical parent on a cold deep link) | G7 | `82468bd` |
| Motor panel transmits nothing; handshake, link inspection and capture replay on screen 28; not in preview-sim | G9 | `2c3b618` |
| `NOT AVAILABLE` chip at 12sp; a test fails on any literal font size under 12 in `app/` or `src/` | G12 | `489b0ff` |
| Stale own-ship drawn as a thinner `warning` ring, expired own-ship not drawn; position line `<coordinates> · STALE <age>`; `Mark spot` refuses a stale fix | G2 | `a38bec6` |
| Escalation slot in the status rail: `SHARING` while a position is published (`PHONE LOW` also shown, from the existing reserve alert); `SHARING` row in the status sheet | G8 | `8cf21e0` |

## Commands and results

| Command | Result |
|---|---|
| `npm run typecheck` | PASS, no output |
| `npx vitest run --maxWorkers=4` (in `apps/mobile`) | PASS, 50 files, 683 tests |
| `npm test` (default workers) | 682 passed, 1 failed: `test/gpx.test.ts` "rejects an over-limit track whole" timed out at 6.2 s against the 5 s limit. Load average was 27 on 8 cores, from a headless Godot process and five Postgres containers unrelated to this work. The same test passes alone in 3.1 s, 3 runs out of 3, and passes in the 4-worker run. Not changed by this branch |
| `npx expo export --platform android` | PASS: Hermes bundle 4.2 MB. This proves the JS resolves and bundles. It does not prove it renders |

Mutation checks. Each guard was removed once and its test failed, then the guard was restored:

| Guard | Test that failed |
|---|---|
| `if (!mode.handshakeProbe) return;` in the Frame B effect | `test/motor-split.test.ts` |
| `!mode.handshakeProbe \|\|` in the probe panel's render condition | `test/motor-split.test.ts` |
| `<BackRow>` removed from `app/weather.tsx` | `test/backrow.test.ts` |
| chip font size restored to 10 | `test/a11y.test.ts` |
| `spotFix` accepting a stale fix | `test/ownship.test.ts` |
| `return () => setSharing(null)` removed from Crew | `test/status.test.ts` |

## NOT RUN

- Emulator screenshots at 360×780dp for each changed state (the Stage 0 exit evidence). Blocked: no hardware acceleration on this host.
- S22: back row reachability and TalkBack order; stale own-ship ring legibility in daylight; rail wrapping with the escalation slot at 1.4× and 200% font scale.
- Native behaviour of the diagnostics screen. No motor was contacted, and no Bluetooth call was made.

# On-device voice completion — 2026-09-28

## Feature verification

| Feature | Files | Tests and result | Status |
|---|---|---|---|
| Exact local parser; negation, corrections, quotes, noise, ambiguous text, motor/navigation and stop refusal | `apps/mobile/src/voice/localIntent.ts` | `apps/mobile/test/local-intent.test.ts`: corpus and explicit refusal reasons PASS | FIXTURE-TESTED |
| Preview/confirmation expiry and argument hash | `apps/mobile/src/voice/confirmation.ts` | `apps/mobile/test/confirmation.test.ts`: changed phrase, kind, fix and stale confirmation PASS | FIXTURE-TESTED |
| Tap-only listening, TTS echo suppression, interruption, denied mic, typed fallback and no network call in the voice source | `apps/mobile/src/voice/session.ts`, `apps/mobile/app/command.tsx`, `apps/mobile/app/(tabs)/trips.tsx` | `apps/mobile/test/voice-session.test.ts`, `apps/mobile/test/confirmation.test.ts`: PASS; native callback behavior on phones NOT RUN | CODE/FIXTURE-TESTED |
| Optional local TTS readback; Android chooses an installed embedded `en-US` voice or stays silent | `apps/mobile/modules/plotdeck-local-speech/`, `apps/mobile/app/command.tsx`, `apps/mobile/package.json`, `package-lock.json`, `apps/mobile/test/deps.test.ts`, `.github/workflows/ci.yml` | Android module autolinking and `:plotdeck-local-speech:compileDebugKotlin` PASS; pinned dependency and source guards PASS | COMPILED/FIXTURE-TESTED |
| Five-tab route pin and status truth | `apps/mobile/app/(tabs)/_layout.tsx`, `README.md` | `apps/mobile/test/routes.test.ts`: five tabs PASS; README status updated | PASS |

## Commands and results

- `npm run typecheck` — PASS, exit 0.
- `npm test` — PASS, 438/438 tests in 35 files.
- `python -m unittest discover -s tests -p 'test_*.py'` — PASS, 52 tests; printed FAIL examples are rejection fixtures.
- `APP_ENV=preview-sim EXPO_NO_TELEMETRY=1 npx expo prebuild --platform android --no-install` — PASS.
- `./gradlew :plotdeck-local-speech:compileDebugKotlin --no-daemon --max-workers=2` — PASS with the local Android SDK configured; no generated native files are committed.
- `EXPO_NO_TELEMETRY=1 npx expo export --platform android` and `--platform ios` — PASS.
- Guard mutation checks — 17/17 killed: negation, motion phrases, argument hash, expiry, listening phase, TTS echo, app interruption, screen exit, denied mic, permission race, offline recognition flag, optional TTS, network call, embedded/installed voice filters, voice binding and Android offline voice gate.
- Five-tab pin — PASS: `chart`, `trips`, `library`, `crew`, `boat`; no new tab route.
- CI on PR #19 — PASS: `checks`, `chartpack`, and `android-native`. The native job compiled the local speech module.

## NOT RUN — device gate, checklist item 7

- S22 and iPhone: offline `en-US` recognizer in airplane mode, with explicit missing-model behavior.
- S22 and iPhone: TTS readback and echo with installed offline voice, wind/noise and headset use.
- S22 and iPhone: incoming call, lock, screen exit, and microphone permission denied/recovery.
- Physical native install and iOS native build. JS exports and Android module compilation do not establish these results.

Status: changed, committed and pushed to `slice13-voice`; device gate unfinished.

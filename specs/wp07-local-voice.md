# WP-07 — Local voice workflow (hands-on-deck capture)

Implement the voice half of WP-07 per `docs/build/05` (WP-07 section) and
`docs/build/04` §4 (Voice implementation). Read both before building. This is a
real, scope-bounded change to an Expo/React Native/TypeScript-strict repo.
Follow every ground rule in the repo CLAUDE.md. Do NOT commit or push. Stay
strictly inside the file set below — if a change beyond that scope is needed,
STOP and report it instead of making it.

## Ground rules (hard)

1. **Local-only.** No cloud STT/TTS, no network calls from the voice path. If a
   model bundle must be downloaded to the device, that download is a
   user-initiated, one-time, hash-verified pack install — the runtime path
   itself stays offline.
2. **Nothing invented.** Transcription confidence, language support and
   hardware behavior come from real measurements recorded in the test report.
   Unknowns stay `—`.
3. **Every guard gets a test that fails when the guard is removed**
   (mutation-check it).
4. Honest report appended at `docs/test-results/wp07-voice.md` with actual
   commands, device/emulator used, and NOT RUN / NOT DONE sections.

## What to build

1. **Voice capture UI** (`apps/mobile/app/(tabs)/` existing trips/catch
   surfaces + `apps/mobile/src/voice/`): a hands-free logging mode for trips
   and catches — hold-to-talk button + wake phrase optional, big touch targets
   (48 dp min, existing `src/ui/Blocks.tsx` controls). Works one-handed on a
   rocking boat: no multi-step dialogs for a catch log entry.
2. **Local speech recognition** (`apps/mobile/src/voice/stt.ts`): integrate an
   on-device STT engine compatible with Expo native builds (e.g.
   `expo-speech-recognition` on Android using the OS recognizer, or a bundled
   local model — whichever is REAL and testable in this environment; no
   fabricated API). Document the exact engine, languages available on the test
   device, and whether it is always-on-device or falls back to a cloud path —
   if the OS engine can fall back to network, that fallback must be DISABLED
   or surfaced, per ground rule 1.
3. **Catch/trip voice schema** (`apps/mobile/src/voice/parse.ts`): parse the
   transcript into catch-log fields (species, count, time, position note,
   free-text note) with an explicit, visible parse preview before commit —
   the user sees what will be written and confirms with one tap. Ambiguous
   parses keep the text and mark the field unresolved (`—`), never a guess.
   Position: attach the current fix if fresh (<30 s), else `unknown` — no
   invented coordinates.
4. **Voice replay for trips** (`apps/mobile/src/voice/tts.ts` + trip screen):
   optional local TTS read-back of the active trip's log (species/count/time
   sequence) using an on-device TTS engine (e.g. `expo-speech` with an
   installed local voice — verify no network path; if expo-speech uses the OS
   TTS, confirm the voice is local and record which one).
5. **Storage + privacy** (`apps/mobile/src/db/` migrations): transcripts are
   stored locally only, deletable, never leave the device; a settings toggle
   disables voice entirely. No transcript appears in logs or test fixtures
   with real personal data.
6. **Tests** (`apps/mobile/test/voice.test.ts`): parser table tests (species
   with count, corrections, noise), parse-preview commit flow, transcript
   deletion removes rows (mutation-checked), airplane-mode operation, and a
   guard test that fails if any network module is imported from the voice
   path.

## File set (touch nothing else)

- `apps/mobile/src/voice/**` (new)
- Edits to the trips tab / catch capture screens to mount the voice UI
- `apps/mobile/src/db/` migrations (transcript tables)
- `apps/mobile/test/voice.test.ts` (+ fixtures)
- `docs/test-results/wp07-voice.md` (honest report)
- `README.md` work-package status row for WP-07 only

## Verification checklist (each numbered item: run it, record actual output)

1. Voice capture round-trip on the Android 14 emulator at S22 geometry:
   tap → speak → transcript appears → parse preview shows → confirm → catch
   row written with the parsed fields.
2. Airplane mode on for the entire flow (record it was on).
3. Parser tests: "three spanish mackerel", noise input, correction flow.
4. Transcript delete removes all rows (mutation-check the guard).
5. Network guard test passes and fails when the guard is removed.
6. `npm run typecheck` and `npm test` pass.
7. `npx expo export --platform android` bundles without error.
8. Report file exists with NOT RUN / NOT DONE filled honestly (real-device
   microphone quality is NOT RUN without an S22 run).
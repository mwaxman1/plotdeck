# WP-07 on-device speech first slice — 2026-09-27

## Implemented

- One pinned native Expo speech module (57.1.0) configured for microphone access in internal builds.
- Speech support is checked explicitly. Android requires an installed English (US) offline locale; iOS requires reported on-device support. A missing model leaves the typed workflow available.
- Listening begins only from a tap after microphone permission. Recognition is requested with `requiresOnDeviceRecognition: true`, one-shot mode, no recording persistence and no network fallback. Leaving the screen aborts recognition.
- Final transcripts populate an editable field but do not execute. Text and speech use the same inert preview and separate 15-second confirmation gate. Catch/spot use the request-time fix; changed or expired previews are invalidated. Motor/navigation utterances are rejected.

Module behavior and configuration are based on the [expo-speech-recognition project documentation](https://github.com/jamsch/expo-speech-recognition#readme). Its native availability, model inventory and offline behavior must still be validated on each exact phone.

## Automated checks

- Local `npm run typecheck`: PASS.
- Local `npm test`: 186/186 PASS (including command confirmation and pinned on-device call-site guards).
- `npx expo config --json`: resolves the existing EAS project and speech config plugin.
- Android Kotlin/iOS Swift app build and install for this source revision: NOT RUN at report time.

## Not tested / not done

- S22 and iPhone offline-mode audio, wind/headset/call interruptions, recognition accuracy and microphone permission recovery: NOT RUN.
- Spoken readback/TTS, wake-word, entirely hands-free confirmation and motor voice control: NOT BUILT. Motor voice remains disallowed until the independent control safety gate is qualified.


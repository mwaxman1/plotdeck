# WP-07 first slice — offline local command layer

September 25, 2026. Local source snapshot only. This is a text fallback and command grammar, not a voice-recognition implementation.

Built: Trips → Local text commands accepts exact catch, spot and status requests. Catch saves time and a current measured fix (or no position), then offers optional details. Spot requires a fresh fix. Negated, ambiguous, sharing, navigation and motor text executes nothing. The screen prominently says it is not listening; no microphone permission, speech SDK, transport or motor sender was added.

Verification: TypeScript typecheck PASS; 160 mobile tests in 18 files PASS, including grammar refusal and stale/future-fix guards. The existing protocol-tool suite also passed (52 tests, 1 skipped; its printed `FAIL` examples are intentional rejection fixtures). Android and iOS JavaScript bundle exports PASS; native linking and installation NOT RUN. Speech recognition, TTS, wind/noise, interruption/headset, S22 and iPhone tests are NOT RUN. The native on-device recognizer choice and offline capability must be qualified on the actual phones before a microphone button is enabled.

This slice does not satisfy WP-07 or the hands-free product requirement by itself.

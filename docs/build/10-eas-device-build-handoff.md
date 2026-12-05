# EAS installable build and device handoff

Updated September 27, 2026. Expo EAS is the installable-build path; GitHub CI is the code/native-module gate. Neither a green GitHub job nor an EAS submission proves a finished APK, installation, motor safety or Garmin integration.

## Verified repository state

- Expo project `@mwaxman1/plotdeck` is linked to project ID `43b1bef8-1106-40b2-8a7e-23dd19a47fb0` in app config. GitHub Actions has `EXPO_TOKEN` and `EAS_PROJECT_ID` as secret names; the workflow successfully validated the Expo project without disclosing their values.
- `apps/mobile/eas.json` has `development`, `preview-sim`, and `preview-live` internal profiles. Android `preview-sim` emits an APK. `APP_ENV` visibly distinguishes preview modes. There is no motor actuator sender.
- [Integrated PR #5](https://github.com/mwaxman1/plotdeck/pull/5) merged to `main` at `e57ea56b247ca439023675187f036dfbce6f3f63`. Its [CI run](https://github.com/mwaxman1/plotdeck/actions/runs/36365247898) passed clean install, typecheck, tests, Android/iOS JS exports, and targeted Android Kotlin compilation of motor diagnostics and on-device speech.
- [Android EAS run #3](https://github.com/mwaxman1/plotdeck/actions/runs/36365916978) successfully submitted [build a15f90f0](https://expo.dev/accounts/mwaxman1/projects/plotdeck/builds/a15f90f0-cb1a-48af-b110-b7e727648b03) from that source. Expo reports **SUCCEEDED** and offers an internal-distribution APK for that integrated source. S22 install is **NOT RUN**; the GitHub workflow used `--no-wait`. The earlier [Android APK](https://expo.dev/accounts/mwaxman1/projects/plotdeck/builds/9857cdc8-cdaf-451d-8ba9-3f12174d64fc) succeeded but predates PR #5.
- The previous GitHub iOS submission failed because non-interactive Apple signing was not configured. The iOS `preview-sim` profile now uses `credentialsSource: local`; a GitHub runner cannot access the owner's untracked local `credentials.json`. Hermes/owner must submit the iOS build from a trusted checkout with the registered iPhone and local Apple credentials, or deliberately migrate to EAS remote credentials. Do not commit or paste credentials.
- Generated NOAA chart tiles are **not** bundled in a fresh clone or preview APK. The chart pack must be built and installed separately; until then, blank/no-coverage UI is expected.

## Clean local checkout

On the development machine, pull `main` and record the commit SHA. From repository root run `npm ci`, `npm run typecheck`, and `npm test`. Confirm the SHA contains PR #5 and this handoff before interpreting phone results. For an EAS preview APK, install the artifact for that exact source/build ID; it is standalone and does not require Metro. A local development client is a different build profile.

For a new Android EAS build, use GitHub Actions → **EAS internal preview** → Run workflow → `main` / `android`, or from `apps/mobile` use `npx eas-cli@24.8.0 build --platform android --profile preview-sim` under the owner's Expo login. Wait for Expo's final result; Actions green means only accepted submission.

For iPhone, Hermes/owner first prepares `apps/mobile/credentials.json` and referenced signing files **outside Git**, registers the test iPhone for ad hoc distribution, then from `apps/mobile` runs `npx eas-cli@24.8.0 build --platform ios --profile preview-sim`. Do not dispatch iOS from the current GitHub workflow while it uses local credentials. Build only after the owner has reviewed any Apple signing/export-compliance prompts.

## Device gate

Follow [the phone-test checklist](11-phone-test-checklist.md). Record build URL/ID, source SHA, phone model/OS, exact pass/fail observations and screenshots/logs with secrets and precise private locations removed. `NATIVE BUILD PASSED`, `DEVICE-TESTED` and `PHYSICALLY QUALIFIED` are separate statuses. There is no store submission in this workflow.

[Expo internal distribution](https://docs.expo.dev/build/internal-distribution/) · [EAS Build overview](https://docs.expo.dev/build/introduction/)

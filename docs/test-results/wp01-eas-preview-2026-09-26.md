# WP-01 EAS internal preview — first GitHub runs

September 26, 2026. Source: `main` at `f187bed348c5747e4824656b79fcf6391b367414` (before the later integrated-app merge). Profile: `preview-sim`. No motor actuation was attempted.

## Configuration evidence

- GitHub Actions repository secret **names** `EXPO_TOKEN` and `EAS_PROJECT_ID` were visible in repository settings. Their values were not read or printed.
- The [manual EAS workflow](https://github.com/mwaxman1/plotdeck/blob/main/.github/workflows/eas-preview.yml) checks that the secret project ID matches app config, validates Expo access, runs typecheck/tests, then calls EAS Build with `--non-interactive --no-wait`. A green GitHub job confirms only that EAS accepted the remote build request.

## Results

| Platform | GitHub run | EAS result | Device result |
| --- | --- | --- | --- |
| Android | [Run #1](https://github.com/mwaxman1/plotdeck/actions/runs/36277766998): job succeeded; project validation, typecheck and tests passed | [Build 9857cdc8](https://expo.dev/accounts/mwaxman1/projects/plotdeck/builds/9857cdc8-cdaf-451d-8ba9-3f12174d64fc): **SUCCEEDED**; Expo displays an internal-distribution APK. This artifact predates PR #5 and is not the latest source to test. | S22 install and physical tests **NOT RUN** |
| iOS | [Run #2](https://github.com/mwaxman1/plotdeck/actions/runs/36277967017): project validation, typecheck and tests passed; EAS trigger failed | No iOS build was created. EAS reported: “couldn't find any credentials suitable for internal distribution” in non-interactive mode. One-time Apple signing/ad hoc provisioning is required. | iPhone install and physical tests **NOT RUN** |

The iOS log also warned that `ios.infoPlist.ITSAppUsesNonExemptEncryption` was unset and the profile named an update channel without `expo-updates`. The latter dependency was added to the integrated mainline after this first-run report. Neither warning was the signing failure. Export-compliance configuration still needs owner review.

## Later source/build gate

PR #5 merged the integrated app to `main` at `e57ea56b247ca439023675187f036dfbce6f3f63`. [Android EAS run #3](https://github.com/mwaxman1/plotdeck/actions/runs/36365916978) passed and submitted [new build a15f90f0](https://expo.dev/accounts/mwaxman1/projects/plotdeck/builds/a15f90f0-cb1a-48af-b110-b7e727648b03). Expo now reports **SUCCEEDED** and exposes an Android internal-distribution APK for this integrated source. S22 installation and physical tests remain **NOT RUN**. The earlier successful APK does not validate the integrated source.

The owner is handling local Apple credentials and device registration. `preview-sim` currently specifies `credentialsSource: local` for iOS, so a GitHub-hosted non-interactive iOS build cannot use that private local `credentials.json`. A local EAS build submission with the registered test iPhone, or a deliberate switch to EAS remote credentials, must precede an iPhone artifact. Do not put Apple credentials or Expo tokens in the repository or this report.

A remote build success is `NATIVE BUILD PASSED`, not `DEVICE-TESTED`; motor and Garmin capabilities remain unqualified.

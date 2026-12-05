# WP-22 EAS internal builds — Android and iOS both NATIVE BUILD PASSED

September 28, 2026 · Source: `main` at `428e5c597e32f8ac7abf4ad660da34c88ea19405` · Profile: `preview-sim`
No motor actuation was attempted. No device install was performed by this work package.

## Result summary

| Platform | EAS build ID | Terminal state | Artifact | Device result |
| --- | --- | --- | --- | --- |
| Android | `875cd9e9-0ff1-4b32-9162-485523718b08` | **FINISHED** | APK, 159,868,966 B, sha256 `a6b3058e…` | S22 install **NOT RUN** |
| iOS | `a3082bf8-9df7-486d-a15d-39e55fd8904c` | **FINISHED** | IPA, 21,075,390 B, sha256 `d7b6a568…` | iPhone install **NOT RUN** |

Both artifacts were downloaded and verified as real signed packages, not merely
read from a status field. `NATIVE BUILD PASSED` is the strongest claim an EAS
success supports. It is not `DEVICE-TESTED` and not `PHYSICALLY QUALIFIED`.

## iOS — how it was unblocked (root cause, established by measurement)

Seven earlier iOS builds all failed in EAS's **Prepare credentials** phase with
`UNKNOWN_ERROR`. The phase log is served as newline-delimited JSON and was read
with `curl -s --compressed -H "Accept-Encoding: identity"`, which produced the
real error:

```
[PREPARE_CREDENTIALS] macOS could not verify the PKCS#12 MAC.
Check the certificate password and PKCS#12 export format;
this error does not prove that the password is wrong.
```

The local `dist.p12` was a **SHA-256 MAC / PBES2 AES-256-CBC** export. macOS
`security import` on the build worker could not verify that MAC. The
EAS-generated certificates for the working apps (`obx-captain`, `pitchlink`)
use a **SHA-1 MAC** p12. Confirmed by inspecting both:

| p12 | MAC | Size |
| --- | --- | --- |
| plotdeck (failed) | `sha256`, 32-byte MAC | 3326 B |
| plotdeck (EAS-managed, works) | `sha1`, 20-byte MAC | 3058 B |

**The fix was not a new certificate.** The same distribution certificate
(`3A:E8:1C:95:…`, serial `D01F8A32D67EBECAD193415C0146338`, shared with
obx-captain and pitchlink) is correct; only its PKCS#12 container was wrong.
`eas credentials -p ios` → *Download credentials from EAS to credentials.json*
wrote the EAS-managed p12 and password back to `ios/certs/dist.p12` and
`credentials.json`, and the next build reached `IN_PROGRESS` and `FINISHED`.

No Apple ID or password was entered at any point: the certificate was reused
(`Reuse this distribution certificate?` → yes), the Apple Team was selected as
`Individual` / `6M5G96XW2T`, and both registered devices were included in the
ad-hoc profile. Apple-side state was already complete and verified through the
App Store Connect API:

- bundle id `app.plotdeck.mobile` registered (`49ZVT3Y4DP`)
- two devices `ENABLED`
- distribution certificate valid to 2027-09-27
- `[plotdeck] app.plotdeck.mobile AdHoc` profile `ACTIVE`

## iOS artifact verification

```
Payload/PlotDeck.app/            (code-signed; _CodeSignature/CodeResources present)
Payload/PlotDeck.app/PlotDeck    9,628,192 B Mach-O
Payload/PlotDeck.app/main.jsbundle 3,860,141 B
embedded.mobileprovision:  *[expo] app.plotdeck.mobile AdHoc 1790641063482
                           application-identifier 6M5G96XW2T.app.plotdeck.mobile
                           expires 2027-02-27
                           devices: 2 (00008030-000268AC26D2402E, 00008140-00100D8022EB801C)
```

Read-only boundary re-checked inside the shipped binary: the only `write`
symbols are Swift stdlib generics (`TextOutputStream`), with no motor
send/write surface. `PlotdeckMotorDiagnostics` is present, and the JS bundle
carries `PREVIEW-SIMULATED`, `no command sender`, `Does not command the motor`
and `UNSUPPORTED`.

## Android

Submitted from the owner's Expo account with remote Expo-managed credentials
(keystore `gjzVhzEC3o`), profile `preview-sim`, build type APK:

```
cd apps/mobile
npx eas-cli@latest build --platform android --profile preview-sim --non-interactive --no-wait
```

Expo accepted the submission and uploaded the archive (13.3 MB). Android uses
`credentialsSource` = remote (Expo server), so the signing material does not
travel in the archive. The Android path is unaffected by the GitHub Actions
billing cycle limit that blocks CI runners.

Prior successful Android build for comparison: `a15f90f0-cb1a-48af-b110-b7e727648b03`
(source `e57ea56`, FINISHED, APK artifact published).

## What was ruled out before the real cause was found

Recorded because each one was a real measurement, and because the actual cause
was in none of them:

| Hypothesis | Method | Result |
| --- | --- | --- |
| Expired distribution certificate | `openssl pkcs12 … -clcerts -dates` | Not the cause — valid to **2027-09-27** |
| Expired provisioning profile | profile plist `ExpirationDate` | Not the cause — expires **2027-09-27** |
| Certificate does not match the profile | SHA-1 fingerprint of the `.p12` cert vs the profile's `DeveloperCertificates` entry | Not the cause — **identical** `3A:E8:1C:95:…` |
| Wrong bundle identifier | app config vs profile `application-identifier` | Not the cause — both `app.plotdeck.mobile` |
| Wrong team identifier | app config vs profile `team-identifier` | Not the cause — both `6M5G96XW2T` |
| Test iPhone not registered | profile `ProvisionedDevices` | Not the cause — 2 UDIDs registered |
| Wrong EAS CLI version | `eas-cli@latest` vs `@24.8.0` | Not the cause — identical error on both |
| Signing files excluded from the archive | created an `.easignore` re-including `ios/certs/**` (at `apps/mobile/`, then at the repo root) | Not the cause — no change; **both files reverted** |
| Relative certificate paths unresolvable in a workspace | set absolute paths in `credentials.json` | Not the cause — no change; **reverted** |
| No credentials registered on EAS | GraphQL `iosAppCredentials` query | Real gap (`[]`), fixed, but **still not sufficient** on its own |
| **PKCS#12 MAC algorithm incompatible with macOS** | read the phase log; compared p12 formats | **THE CAUSE** — see above |

Two earlier conclusions in this report were wrong and are corrected here: the
claim that the signing material was wholly correct (its *certificate* was; its
*container* was not), and the claim that the phase log was unretrievable (it is
newline-delimited JSON once `curl --compressed -H "Accept-Encoding: identity"`
is used). The lesson is worth keeping: "the log is encrypted" was an assumption
that survived two rounds of debugging and cost six wasted build submissions.

## NOT RUN

- S22 install and the phone-test checklist (slice 23; owner-run).
- iPhone install and the phone-test checklist — the artifact exists, but no
  device install was performed by this work package.
- Any motor, Garmin or sonar device gate.
- CI: GitHub Actions is blocked by the account billing cycle limit until 2026-10-01.

## Not claimed

Both artifacts were downloaded and their contents inspected; neither was
installed on a device. `NATIVE BUILD PASSED` for both platforms is the whole of
the claim. No motor, Garmin or sonar capability moves on the strength of a build.

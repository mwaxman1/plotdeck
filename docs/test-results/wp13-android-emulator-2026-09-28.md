# WP-13 Android emulator acceptance — install, launch, offline, safety surfaces

September 28, 2026. Source: `main` at `f4203f3bb3a6c151d6506811179ed07a0abca4e7`,
artifact EAS build `875cd9e9-0ff1-4b32-9162-485523718b08`.

**This is an EMULATOR result, not an S22 result.** Per the repository's own rule,
a simulator or emulator pass is never an S22 pass. Everything below is
`DEVICE-TESTED (emulator)` and the physical S22/UHD2/motor gates remain
**NOT RUN**.

## What was tested

| Field | Value |
| --- | --- |
| Device | Android emulator, AVD `plotdeck_verify` |
| OS | Android 14 (`ro.build.version.release=14`) |
| Physical size | 1080x2400 (S22-class geometry) |
| Artifact | `plotdeck-slice22.apk` from EAS `875cd9e9` |
| Artifact sha256 | `a6b3058ecceb73c0e08578e25f99c43d` (159,868,966 bytes) |
| Installed APK sha256 | **`a6b3058ecceb73c0e08578e25f99c43d` — identical to the artifact** |
| versionName / versionCode | `0.1.0` / `1` (minSdk 24, targetSdk 36) |
| Command | `adb install plotdeck-slice22.apk` → `Success` |

The on-device hash was read back from the installed `base.apk`, so the thing
launched is provably the artifact built from `main`.

## Results

| # | Check | Result | Observation |
| --- | --- | --- | --- |
| 1 | Install | **PASS** | `Success` after removing a prior build whose signature differed (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) |
| 2 | Cold launch | **PASS** | `MainActivity` resumed, process alive (pid 4614), no `FATAL` / `AndroidRuntime` / `ReactNativeJS` error in logcat |
| 3 | Restart survival | **PASS** | force-stop → relaunch → process alive (pid 5299); no auto-resume of any control state |
| 4 | Five-tab contract | **PASS** | Chart · Trips · Library · Crew · Boat all render |
| 5 | Simulated/live labelling | **PASS** | `SIMULATED — NO MOTOR CONTROL` banner and `SIMULATED` chip present on every screen sampled |
| 6 | Motor authority state | **PASS** | `Motor authority: NONE/UNVERIFIED`, `Prop state: unknown`, `NO CONTROL` — no invented values |
| 7 | No auto-resume | **PASS** | Restart screen states: *"It never auto-resumes any control state."* / *"Motor authority and prop state never carry over between launches in this build."* |
| 8 | No motor affordance | **PASS** | Every motor string in the live UI is a status readout, not a control. No prop/steer/throttle/anchor control exists to tap |
| 9 | Honest no-chart state | **PASS** | *"Nothing to plot yet. Turn on position, or add marks and routes from the Library."* — no invented coastline or depths |
| 10 | Course-up honesty | **PASS** | `North-up · course-up unavailable: No position fix — chart stays north-up.` |
| 11 | Location permission | **PASS** | *"Position off — no location permission requested."* — requested only from a user tap, as specified |
| 12 | Offline operation | **PASS** | WiFi and mobile data disabled; app remained running and rendering |

## What this does NOT establish

- **S22 physical behaviour.** Emulator only; the real phone, its Bluetooth stack
  and its GPS are different hardware.
- **Motor connection of any kind.** No motor was present. The read-only
  diagnostics were not exercised against real hardware.
- **iPhone.** This is the Android artifact. The iOS `.ipa` was built and
  content-verified but not installed on a device.
- **Chart pack install.** The NOAA tiles are not in the APK by design; the
  on-phone pack install and rollback remain NOT RUN.
- **Weather against live sources.** No live-versus-source comparison was done.
- **Any on-water or movement test.** None was attempted and none is authorised.

## Safety statement

No motor command was sent, no motor was connected, and no actuation surface
exists in the shipped UI. The install-and-launch evidence above confirms the
read-only posture holds in a running app, not only in unit tests: motor
authority reports `NONE/UNVERIFIED`, prop state reports `unknown`, and the
restart path explicitly refuses to carry control state forward.

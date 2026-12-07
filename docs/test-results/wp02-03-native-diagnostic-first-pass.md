# WP-02/03 first code pass — non-actuating native diagnostics

September 25–26, 2026. The Android diagnostic module now compiles in CI. This is **not** a full installable Android/iOS build, Bluetooth connection or motor-control result.

## Built

- Local Expo module with Android Kotlin inspection of already bonded devices and their advertised UUIDs. Only the audited SPP/vendor UUID candidates may be selected. It can open and read an RFCOMM socket and reports connection epoch and byte count. It cannot write bytes, pair, steer, change speed or toggle the prop. Backgrounding/destroying the module closes the socket.
- iOS Swift module inspects connected External Accessories and reports motor transport unsupported until a compatible protocol/service is actually demonstrated. It does not fabricate an SPP bridge.
- Motor screen exposes explicit inspection, selected-device read-only connection, status refresh and disconnect. Bluetooth permission is requested only after the user's Inspect tap. Physical remote remains the fallback.

## Checks

| Check | Result |
| --- | --- |
| TypeScript typecheck | PASS |
| Mobile tests | PASS — 169 tests in 20 files, including four no-write/permission/capability guards |
| Expo autolinking Android | PASS — local module/class found |
| Expo autolinking iOS | PASS — local podspec/module found |
| Expo Android prebuild | PASS — native project generated locally; this is not a Kotlin compile |
| Android JavaScript export | PASS |
| iOS JavaScript export | PASS |
| Android Kotlin compile | PASS — targeted `:plotdeck-motor-diagnostics:compileDebugKotlin` in CI [run #6](https://github.com/mwaxman1/plotdeck/actions/runs/36257351041). It compiles the local module, **not** the full app/APK. The earlier [run #4](https://github.com/mwaxman1/plotdeck/actions/runs/36215073988) attempted a full APK but exhausted runner disk before a compiler result; no local Android SDK/JDK on this host. |
| iOS Swift compile | NOT RUN — no macOS/Xcode on this host |
| EAS native builds | NOT RUN at the time of this report. Addendum 2026-09-28: Android EAS build `a15f90f0` (source `e57ea56`, module autolinked) SUCCEEDED — NATIVE BUILD PASSED; iOS still NOT RUN |
| S22 bonded-device / RFCOMM read-only connection | NOT RUN — hardware unavailable |
| iPhone capability inspection | NOT RUN — hardware unavailable |
| Any movement, safe-off, takeover or route execution | NOT RUN / NOT ENABLED |

No incoming byte type is interpreted as prop or speed state. RFCOMM service choice and connection behavior are hypotheses pending exact-device observation. The byte count is diagnostic only; even a connected socket is not a motor-control pass.


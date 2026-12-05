# Slice 20 — iPhone capability inspection

September 28, 2026. Branch `slice20-iphone`, based on `main` at `66ad94d`. Read-only
inspection only: no pairing, no connection, no session, no writer on iOS.

## Built

- `apps/mobile/modules/plotdeck-motor-diagnostics/ios/PlotdeckMotorDiagnosticsModule.swift`:
  new `inspectCapability` returning three independent results, each `{ outcome, at, evidence }`
  with its own ISO 8601 timestamp:
  - **Core Bluetooth permission** — static `CBManager.authorization` read (`allowedAlways` →
    `available`, `notDetermined` → `not-determined`, `denied`/`restricted` → `permission-denied`,
    unknown case → `unexpected`). No `CBCentralManager` is created, so there is no prompt and
    the radio power state is not read (the app declares no `NSBluetoothAlwaysUsageDescription`).
  - **External Accessory** — `EAAccessoryManager.shared().connectedAccessories` count, names and
    protocol strings, plus the number of protocols this app declares. No `EASession` is opened.
    `available` here means only that the framework answered; it is not a motor transport.
  - **Classic SPP** — `#if canImport(IOBluetooth)` (false on iOS) and the app's declared
    `UISupportedExternalAccessoryProtocols` (none). Both absent → `unsupported`; anything else →
    `unexpected` for review. There is no code path that returns `available`.
  Podspec links `CoreBluetooth` alongside `ExternalAccessory`.
- `apps/mobile/src/motor/iphoneCapability.ts`: outcome enum `available | not-determined |
  permission-denied | unavailable | unsupported | unexpected`; `parseIphoneCapability` turns any
  malformed/untimed check into `unexpected` and a classic-SPP `available` into `unexpected`.
- `apps/mobile/modules/plotdeck-motor-diagnostics/index.ts`: `inspectIphoneCapability()` —
  no native inspector → every check `unavailable` (time `null`); native throw → `unexpected`.
- `apps/mobile/src/status/capability.ts`: `iphoneOutcomeStatus` maps only `unsupported` to the
  09 §1 word `UNSUPPORTED`; other outcomes render as their own text, never promoted. New motor
  table row `iPhone capability inspector` = `IMPLEMENTED / FIXTURE-TESTED`.
- `apps/mobile/src/ui/IphoneCapabilityPanel.tsx` + `app/boat/motor.tsx`: on iOS, an
  "Inspect iPhone capability" button (user tap) and a panel showing each check, its time and
  evidence, and "A framework being present does not make a motor connection possible." The
  result gates nothing: no other screen imports it and the motor screen disables nothing on it.

## Checks

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | PASS (exit 0) |
| Mobile tests | `npm test` | PASS — 532 tests in 41 files (31 new in `test/iphone-capability.test.tsx`) |
| Five-tab pin | `test/routes.test.ts` (in `npm test`) | PASS |
| Mutation check | 14 mutants against the new guards (Swift `EASession`/`CBCentralManager` added, constant SPP result, `canImport` removed, parser accepting SPP `available`/bad time/unknown outcome, `available` promoted to `DEVICE-TESTED`, panel disclaimer/evidence removed, wrapper catch removed, wrapper guessing when absent, a tab importing the panel, motor screen gating on the outcome) | all 14 killed |
| iOS Swift compile | — | NOT RUN — no macOS/Xcode on this Linux host, and every CI job is `ubuntu-latest` (no macOS runner). GitHub Actions is also blocked by the billing limit until Oct 1, so no CI run of any kind |
| CI | — | NOT RUN — Actions billing limit |
| iPhone inspector result (device gate) | — | NOT RUN — needs the slice 22 iOS build and an iPhone |
| Any motor connection, pairing or movement | — | NOT RUN / NOT ENABLED |

## Test coverage

| Outcome | Fixture/test |
| --- | --- |
| each of the 6 outcomes × each of the 3 checks (18) | panel renders outcome, time, evidence and disclaimer; no device/physical/native-build word, no "connected"/"control enabled" |
| `unsupported` | renders the word `UNSUPPORTED` through `capabilityBadge` |
| `unavailable` | wrapper with no native module |
| `unexpected` | wrapper when native throws; parser on malformed, untimed, unknown outcome, SPP `available` |
| no-send guard | every `ios/*.swift` in the module scanned for `EASession`, output streams, `write`, `writeValue`, Bluetooth managers, `scanForPeripherals`, `connect(`, L2CAP, accessory picker, `requestAccess`; guard pattern self-test on planted lines |
| rest of app usable | only `app/boat/motor.tsx` and the panel reference the inspector; the motor screen reads no outcome to disable anything |

The exact iPhone result (expected: Core Bluetooth `not-determined`, External Accessory
`available` with 0 declared protocols, classic SPP `UNSUPPORTED`) is a hypothesis until run on a device.

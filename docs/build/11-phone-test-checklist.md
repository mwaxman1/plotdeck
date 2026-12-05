# PlotDeck phone-test checklist — private preview

Use this on the Samsung S22 and then the registered iPhone. Test each platform's own `preview-sim` EAS artifact, never an old APK with newer source assumptions. Start on land; no motor actuation or on-water navigation is authorized by this checklist.

## Record before testing

| Field | Result |
| --- | --- |
| Git commit SHA / EAS build URL and ID / profile | |
| Phone model, OS version, app version | |
| Motor exact model/firmware, Garmin exact model/firmware if present | |
| Date, tester, network/offline conditions | |

Capture pass/fail/inconclusive and an observation for each step. Redact precise private fishing locations, Bluetooth captures and any credentials from shared reports.

## Install and basic app

1. Confirm the Expo build page says **Succeeded** and offers an Android APK or iPhone internal install. Install that exact artifact; record crash/install errors.
2. Launch without internet, check the visible `preview-sim` / no-live-control status, tab navigation, permissions and empty states. Relaunch and confirm saved local data survives.
3. Create a mark, catch, trip and 3+ waypoint route. Reorder and revise the route; verify the saved revision remains fixed while the draft changes. Export/import a synthetic GPX and review duplicate/field-loss messages.
4. Open foreground guidance on a saved route. Check missing GPS permission/fix, stale fix, pause, resume, skip and completion. It must remain advisory and send **no** motor command. Do not interpret route guidance as a safe autonomous pilot.
5. Test offline chart UI without a pack: it must state no coverage, not invent coastline/depth. The generated NOAA pack is not included in the APK. A later pack-install test needs the built pack, provenance and separate install/rollback record.
6. Online, open Weather; compare forecast, alert and Oregon Inlet tide provenance/time labels to the official source. Disable network and confirm cached/stale/partial states remain explicit. Do not infer slack current from tide highs/lows.
7. Open voice commands. On-device `en-US` availability must be explicit. If available, grant microphone access on Listen, try catch/spot/status phrases, edit the transcript, preview, then confirm. Try a navigation/motor phrase: it must be rejected. In airplane mode, no cloud fallback may silently activate. Repeat with denied mic, interruption and screen exit.
8. Check long names, large text, daylight/night palette, keyboard, screen-reader announcements and one-handed reachability. Record any clipped control or unreadable status.

## Hardware-facing read-only checks

- Motor: use the independent manufacturer's remote as the safety authority. Open Boat → Motor and inspect bonded-device/capability diagnostics with the prop kept off and no movement test. The app is diagnostic-only: no sender, no inferred safe-off, no automatic route execution. If a read-only connection is ambiguous, stop and record that state.
- Garmin UHD2/GT56: Boat → Garmin currently describes capabilities and offers optional selected GPX file exchange. Direct Wi-Fi discovery and live sonar are **not implemented/qualified**; merely joining the plotter's Wi-Fi is not a successful data connection. Do not alter wiring or firmware to force a result. A GPX round-trip needs a plotter backup and explicit owner choice.
- iPhone: record whether the native accessory inspector reports unsupported classic SPP access. The rest of the fishing companion should still function. Do not assume Android motor support implies iOS motor support.

## Outcome

For each item record `PASS`, `FAIL`, `INCONCLUSIVE`, or `NOT RUN`, with build/source and evidence. File bugs with reproduction steps. Phone installation and UX results do not qualify motor command/stop semantics, Garmin protocol access, chart depth accuracy, sonar decoding, or safe navigation.

The software/device gates and remaining features are listed in [full-feature implementation contract](09-full-feature-implementation.md).

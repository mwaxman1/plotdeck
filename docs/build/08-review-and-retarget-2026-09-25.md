# Current-state review and retarget

September 25, 2026 · Baseline `da4e753a7ea490bbccc02519caa6d9da7c043199` · Code/spec review, not a physical-device design review

## Evidence boundary

Reviewed the repository README, `docs/build/01`–`06`, WP-00/01/04 reports, follow-up specs, mobile route/screens/components/theme/status code, package/config and tests. The baseline typechecks and its 133 mobile tests pass locally; the protocol suite and Android emulator evidence are reported in the repository. The source was downloaded as a snapshot into this workspace, not cloned with write credentials. This review changed planning documents locally; it did not push a commit, run an S22/iPhone visual test, connect to the motor or Garmin, or validate a real chart pack.

## Decisions retained

- Keep Expo/React Native as the shared app UI for now. This preserves the built route/fishing slice and EAS path. Put Bluetooth session ownership, bounded control and platform APIs in Kotlin/Swift; React never owns a safety timer or arbitrary motor bytes. A native-only UI pivot requires measured React Native limitations and a separate migration decision.
- Prefer Rust for the optional sync/crew backend when WP-08 starts. A Rust shared mobile core is a bounded experiment for genuinely shared parsers/navigation rules, not a prerequisite for WP-02 or a rewrite of verified Python evidence tools. Rust does not supply iPhone accessory privileges.
- Keep data and safety boundaries: no remote motor endpoint, no guessed chart coverage/telemetry, no automatic route execution from the button map, no claim of Garmin live sonar with the current wiring.
- Preserve the current five tabs while testing discoverability; avoid speculative renaming. Current UI is a functional prototype, not a finished design.

## Findings and retargeting

| Priority | Finding from baseline | Change or gate |
| --- | --- | --- |
| P0 | WP-00 is audited, WP-01 and WP-04 run on emulator, but old spec intros still describe the app as unimplemented. | Keep historical reports; update current build-spec index and README to distinguish built, emulator-tested, device-tested and not built. |
| P0 | The eight-button map is offline verified, but there is no independent motor session/send/stop contract. | WP-02 remains connection-only first; WP-05 stays blocked on actual state and safe-off evidence. No UI polish may imply motor availability. |
| P0 | Plotting sheet has no chart pack, coastline, depths or hazards. | Name one coastal region, build/verify chart pack and coverage/source UI before any “chartplotter ready” language or on-water chart task. |
| P0 | No S22 or iPhone install/visual/field test is recorded; Garmin GPX fixture is synthetic. | Physical-device, outdoor-visibility, iOS and actual plotter round-trip gates remain open even though code tests pass. |
| P1 | App is built from generic cards/rows and lengthy persistent status copy; no explicit visual-quality contract exists. | Add `07-visual-and-ux-quality.md` and UX-0/1/2 gates; prototype map-first hierarchy and compact prioritized status before feature expansion. |
| P1 | Two-row status and simulated banner can compete with the small map viewport; the current exact-two-row test is a historical fix, not an ideal final layout. | Measure viewport and legibility on rendered phones; retain mode/position/motor warnings, move lower-priority details into a one-tap status sheet. Do not change safety cues based on mockups alone. |
| P1 | Trips and Library duplicate trip access; Crew is currently a placeholder tab. | Run navigation-findability tasks before renaming/hiding tabs. Preserve stable routes and user data while evaluating IA. |
| P1 | Prior UX checks reached 1.4× text on emulator, not full platform accessibility/field conditions. | Add 200%/display-zoom, TalkBack/VoiceOver, portrait/landscape, glare, wet/glove proxy, reduced-motion and failure-state screenshot gates. |
| P1 | Backend language in `02` was TypeScript/Fastify despite the current Rust preference; no backend exists. | Specify a Rust backend at WP-08, with framework selection at implementation and shared wire/schema contracts. No migration is needed. |
| P2 | WP-04 has route/log/GPX core but lacks layer tools, backup, photos/audio, background track and track import. | Complete after UX-0 and chart-pack pipeline in user-task order; do not delay a useful offline trial for optional media/background work. |
| P2 | Weather, voice, live crew, phone drain, Garmin integration and sonar remain not built or partial. | Keep independent work packages and honest unavailable states; make each pass the same UX/state/recovery gate before WP-13. |

## Revised next milestones

1. **Design foundation and source truth:** UX-0 screen/state inventory, visual direction, high-fidelity Chart/route and Trips/catch flows, compact status prototype; update current-status language. In parallel, implement WP-02 connection-only Android diagnostic and WP-03 iPhone capability spike with no actuation.
2. **Useful local fishing trial:** one chosen NOAA-derived planning region with verified coverage/source/datum, UX-1 implementation, S22 outdoor/readability and offline route/trip/catch/restart/backup checks. An iPhone build must be tested before a cross-platform claim.
3. **Connected features:** weather/tides and Garmin GPX round-trip first; optional Rust crew/sync backend after consent/service choice; local voice logging and phone energy. Each passes UX-2.
4. **Motor control and supervised routes:** only after WP-02/03 device results and WP-05 physical safety evidence. A blocked motor path does not block the fishing companion. The physical remote remains the independent fallback.

The order is about reducing user-visible and safety risk, not a completion percentage or date promise. Critical-path external inputs are a named coastal region, access to the unlocked S22 near the motor for a non-actuating session, and an iPhone/signing path for actual iOS qualification. Other work can proceed without those inputs.

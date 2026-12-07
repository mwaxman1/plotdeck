# PlotDeck — comprehensive build specification

Version 4.1 · September 25, 2026 · Personal, noncommercial build

**Build PlotDeck as a phone-first coastal fishing companion, starting on the Samsung S22 and retaining iPhone as a first-class app target. Use the existing protocol evidence, not a fresh BLE-discovery project.**

Initial specification review used commit [`c9d40eebee52e4fac06125cc878473d31d857641`](https://github.com/mwaxman1/plotdeck/commit/c9d40eebee52e4fac06125cc878473d31d857641). The current retarget reviewed a downloaded source snapshot at [`da4e753a7ea490bbccc02519caa6d9da7c043199`](https://github.com/mwaxman1/plotdeck/commit/da4e753a7ea490bbccc02519caa6d9da7c043199), its code, reports and specs. This workspace copy is not an authenticated Git checkout and these edits have not been pushed. No motor command was sent.

## Current evidence and remaining gates

- WP-00's offline audit corrected frame direction and reproduced the eight-button map. This is **not** a demonstrated independent sender or live motor-control path. WP-02 Android connection-only diagnostics and WP-03 iPhone capability inspection are next transport gates.
- WP-01 and the first WP-04 slice provide an offline Android-emulator prototype: plotting sheet, route editor, trips/catches, marks/tracks, library and GPX. No coastal chart pack exists yet; S22 and iPhone runs remain unperformed. See [actual reports](../test-results/).
- The UX is functional, not yet visually or physically qualified. [07](07-visual-and-ux-quality.md) sets the visual/on-water design gate, and [08](08-review-and-retarget-2026-09-25.md) records the audit and revised priorities. Work on that foundation begins now, before adding more placeholder-heavy feature screens.
- The optional sync/crew server is TypeScript (Node) and shares one wire contract with the phone (PD-D15). Expo/React Native remains the shared UI; Kotlin/Swift own platform motor sessions. A shared Rust mobile core is a bounded experiment, not a blanket rewrite.
- Patent discovery, sales, subscriptions, commercial qualification and manufacturer outreach remain outside this personal iteration. Data permissions and physical safeguards still apply.

## The specification package

| Document | Use |
| --- | --- |
| [01 — Product and experience](01-product-and-experience.md) | Screens, functional requirements, personal prototype scope and full feature backlog |
| [02 — Architecture and data contracts](02-architecture-and-data.md) | Concrete stack, native boundaries, repository layout, database, APIs, cloud isolation, security and performance |
| [03 — Bluetooth evidence and motor contract](03-bluetooth-and-control.md) | Actual repo findings, protocol correction tasks, Android/iPhone transport branches, authority and fault handling |
| [04 — Charts, weather, Garmin and energy](04-data-and-device-integrations.md) | Regional chart pipeline, marine conditions, optional instrument network, sonar replay and energy inputs |
| [05 — Build sequence and acceptance](05-build-plan-and-tests.md) | Dependency-ordered work packages, completion criteria, fault tests, on-device checks and bounded research decisions |
| [06 — Sources and decisions](06-sources-and-decisions.md) | Commit-pinned evidence, current platform sources and unresolved decisions |
| [07 — Visual and UX quality](07-visual-and-ux-quality.md) | Visual direction, screen interactions, on-water accessibility and measurable quality gates |
| [08 — Current-state review](08-review-and-retarget-2026-09-25.md) | Verified baseline, findings and retargeted milestone order |
| [09 — Full-feature implementation](09-full-feature-implementation.md) | Work contract for every remaining stream, status vocabulary and device gates |
| [10 — EAS device-build handoff](10-eas-device-build-handoff.md) | Linked Expo project, build results and how to produce Android/iPhone preview builds |
| [11 — Phone-test checklist](11-phone-test-checklist.md) | S22/iPhone private-preview checklist; records PASS/FAIL/INCONCLUSIVE/NOT RUN |
| [12 — Slice plan 2026-09-28](12-slice-plan-2026-09-28.md) | Test-first, independently mergeable slices for the remaining software |

Read 03 before writing any motor encoder. Read 01, 02 and 07 before expanding screens or storage. Use 05 as the implementation backlog and 08 for current-state interpretation; historical work-package reports are evidence, not automatically revised by this plan.

The files in `specs/` are historical, slice-specific build instructions; they are not an alternative source of current project status. Where an older instruction conflicts with 07–08 or a later measured test report, use the newer decision and preserve the old record as history.

## Working decisions

| Area | Decision |
| --- | --- |
| Mobile | Expo/React Native/TypeScript, Expo Router, EAS development and private-preview builds; real native builds, not Expo Go |
| Experience | Chart-first, visually restrained and highly legible; physical S22/iPhone design gate, not style constants or emulator screenshots alone |
| Motor | Kotlin native RFCOMM module on Android; one socket owner and one command arbiter; no screen automation in runtime |
| iPhone | Same app/features; an early Swift transport spike determines supported direct motor access. Android RFCOMM success does not imply iOS access |
| Maps | MapLibre React Native; one NOAA-ENC-derived coastal planning region first, with explicit portrayal/source limitations; offline region manifests |
| Persistence | SQLite local-first; transactions, immutable route revisions, explicit exports and a transactional sync outbox |
| Voice | Local constrained intents; push-to-talk first, qualified foreground hands-free next; cloud conversation never controls the motor |
| Friends | Private live crews; two-phone proof first, 20-member/10-publishing-boat target later; explicit consent and fresh/stale markers |
| Backend | Optional TypeScript authenticated data/sync service and presence relay; no cloud motor endpoints or remotely armed commands |
| Garmin | Direct UHD2 Wi-Fi discovery is the preferred first hardware experiment but the read-only probe is not yet built or device-tested. Selected-item GPX export and reviewed waypoint/route/one-segment-track import are implemented as an optional fallback; exact UHD2 round-trip remains untested. Optional Signal K instruments require added network hardware; live sonar has no established third-party feed. |
| Hardware | Use existing S22, motor/remote and UHD2/GT56. No Pi, gateway, battery monitor or subscription purchase assumed |

## Next trial milestone

A private S22 build that opens offline, displays one verified coastal planning region with source/coverage/datum, edits and saves a multi-waypoint route, records a trip/catch, shows phone power and retains an honest simulated/read-only motor panel. It must pass the new visual, task and accessibility gate on real phones. The corrected protocol report already exists; Android connection-only and iPhone transport results remain separate open gates. Real manual motor commands follow only after the send contract is established; supervised route execution follows measured manual control and interruption behavior.

This package describes target behavior and tracks work already built. A requirement is not a pass until its report records execution on the relevant device and conditions. The previous `outputs/trolling-companion` documents remain background research where their sequencing or assumptions differ.

# 11 — What remains for the MVP

This is an audit. It changes no app code and no other doc. It lists what still stands between PlotDeck as built and the **usable personal build** defined in `docs/build/01-product-and-experience.md` §5. It goes feature by feature and stage by stage, checked against the code as it is now.

It does not repeat the demo report. Demo-readiness is answered in `docs/ux/10-DEMO-GAP-REPORT.md`. Where the two overlap, this file cites 10 by item number (B1–B5, C1–C4, P1–P2).

## 0. Basis

| Item | Value |
|---|---|
| Code audited | `origin/main` @ `e70a665` (#72). All `app/…`, `src/…` and `test/…` paths are relative to `apps/mobile/`. Line numbers are at `e70a665` |
| `claude/ux-stage2` | `git rev-list --left-right --count origin/main...origin/claude/ux-stage2` returns `22 0`. **The branch holds no commits that are not in main.** It merged as #63. The same command shows `claude/ux-stage3` (`17 0`) and `claude/ux-s22-layout` (`12 0`) are also fully in main. So "more UX work on ux-stage2" is not true at this date. The only remote branch with an unmerged commit is `claude/project-thread-nxg4kc` (`87 1`). That commit is `0445787`, the `docs/safety.md` attended-control revision, which is docs only |
| Contract | `docs/ux/02-FEATURE-SET.md`, written at `aabbe4b`; `docs/ux/00-CANON.md` §5 (the six class words); `docs/ux/09-GATE.md` H1–H15 (exit evidence); `docs/build/12-slice-plan-2026-09-28.md`; `docs/build/13` §4 and §7 |
| Stage evidence read | `docs/test-results/ux0-stage0-truth-repairs-2026-11-25.md`, `ux0-stage1-core-flows-2026-11-25.md`, `ux0-stage2-features-2026-11-25.md`, `ux0-stage3-device-qualification-2026-11-26.md`, `ux0-stage4-motor-gates-2026-11-26.md`, `wp-map-ux-slice1-2026-11-27.md` (#69) |
| Device | None attached during this audit. Anything that needs a phone in hand is **DEVICE-UNVERIFIED** unless a dated S22 record exists, and that record is cited |

Gates I ran on `e70a665`, in a fresh worktree after `npm ci`:

| Command | Result |
|---|---|
| `npx tsc --noEmit -p .` (in `apps/mobile`) | **exit 0** |
| `npx vitest run --maxWorkers=4 --testTimeout=60000 --hookTimeout=60000` | **70 files, 1000/1000 passed**, exit 0. Load average was about 6 |
| sync service tests (`services/sync`) | NOT RUN. They need a disposable Postgres |
| Kotlin gate, Gradle build | NOT RUN |

This closes 10's B1 at HEAD. The tsc failure in 10 §0 was an unlinked workspace package, and a clean `npm ci` resolves it. The vitest failures in 10 §0 were timeouts on a loaded host, and none appear here.

---

## 1. The MVP cut

### What `docs/build/01` §5 requires

The usable personal build is defined as: "local regional charts, route/library/catch persistence, phone power, voice logging, two-person live sharing when online, and honest connected/simulated motor modes."

Two clauses follow that definition:

- "Add qualified Android manual control as soon as the native protocol contract passes." This is additive and conditional on a hardware result. It is not part of the minimum.
- "Do not hold the rest for iPhone motor access or Garmin imagery."

Each clause maps onto the register like this (tier **R** = required for MVP):

| 01 §5 clause | Features that carry it (tier R) |
|---|---|
| Local regional charts | F-MAP-01, F-MAP-02, F-MAP-03, F-MAP-06 |
| Route / library / catch persistence | F-RTE-01, F-RTE-02, F-RTE-04, F-FSH-01, F-FSH-02, F-FSH-03, F-FSH-04, F-FSH-05, F-OPS-01, F-FND-01, F-FND-02 |
| Phone power | F-PWR-01, F-PWR-02 |
| Voice logging | F-VOC-01, F-VOC-02, F-VOC-03 |
| Two-person live sharing when online | F-CRE-01, F-CRE-02, F-CRE-03, F-CRE-05, F-FND-03 (`SHARING` in the rail) |
| Honest connected/simulated motor modes | F-FND-04, F-MTR-01, F-MTR-02 |

That is **28 features** in tier R. The list has no weather row: 01 §5 does not name weather, so F-WEA-01 to 04 are supporting, not required.

### Supporting (tier S): 30 features

These features ship in the MVP build because they are already built and staged in Stages 0–3. Their open evidence does **not** block the MVP:

- F-FND-05, F-FND-06, F-FND-07
- F-MAP-04, F-MAP-05, F-MAP-07, F-MAP-08, F-MAP-09, F-MAP-10
- F-RTE-03, F-RTE-05, F-RTE-06, F-RTE-07 (class L part only)
- F-MTR-03, F-MTR-05
- F-FSH-06, F-FSH-07, F-FSH-08
- F-WEA-01, F-WEA-02, F-WEA-03, F-WEA-04
- F-CRE-04
- F-DEV-01, F-DEV-02, F-DEV-03, F-DEV-04, F-DEV-05
- F-OPS-02, F-OPS-03

### Deferred past MVP (tier D): 10 features

| Feature | Why it is legitimately out of scope |
|---|---|
| F-MTR-04 iPhone capability inspection | 01 §5: "do not hold the rest for iPhone motor access". The owner has no iPhone (decision D13, recommendation B) |
| F-MTR-06, F-MTR-07, F-MTR-08, F-MTR-09 | Stage 4. They sit behind the WP-06b → 06c → 06d → WP-07 hardware gates (`docs/build/13` §4). Android manual control is a "subsequent" addition in 01 §5 |
| F-RTE-08 supervised route execution | 01 §5: "Multi-waypoint automation is a subsequent supervised capability" |
| F-RTE-07 as class M (leg modes that start execution) | Stage 4, WP-08 |
| F-VOC-04 motion voice intents | Stage 4, WP-08 |
| F-WEA-05 departure-window comparison | Not staged (02 §5); 02 §6 excludes it from Stages 0–2 |
| F-PWR-03 boat battery banks | Not staged; 01 §5 lists "hardware battery monitors" as later expansion |
| F-DEV-06 live sonar | Not staged; 02 §6 says not building; 01 §5 says do not hold for "Garmin imagery" |

The Stage 4 motor work is out of MVP scope by the contract's own words. `02-FEATURE-SET.md` §5 says: "No stage waits for a later one, and nothing in Stage 0–3 depends on the motor." Stage 4 "has no date" (§5). This audit found nothing in the Stage 0–3 code that imports a motor send path:

- `grep -rn -E "sendCommand|writeFrame|write\(" src/motor app` returns nothing.
- The only transmit path is the fixed handshake. It is gated by `mode.handshakeProbe` (`app/boat/motor-diagnostics.tsx:85,97,112`), and that flag is `false` in preview-sim (`src/buildmode.ts:39`).

"Honest connected/simulated motor modes" means the app tells the truth about the link and the build. It does not mean control.

---

## 2. Remaining by stage

Sizes: **S** is under half a session, **M** is one session, **L** is more than one session. Each open item says whether closing it is **code**, **device** evidence, **data**, **decision** (Mike alone), or **hardware**.

### Stage 0 — truth repairs: 5 closed / 1 open

| Work item (02 §5) | Status | Evidence |
|---|---|---|
| Motor panel, transport note and handshake tell one story; diagnostics and capture replay moved to screen 28 (G9, D1, D3) | **closed** in #60 (`2c3b618`) | `app/boat/motor.tsx:35,47` ("Motor panel — no control"); link entry `:91-94`; `app/boat/motor-diagnostics.tsx:142` notice by mode |
| Stale and expired own-ship; `Mark spot` refuses a stale fix (G2, D2) | **closed** in #60 (`a38bec6`) | `app/(tabs)/chart.tsx:633` (stale ring), `:785` (`Mark spot` disabled on `!spot.ok`), `:1448` (`STALE <age>`) |
| `NOT AVAILABLE` chip at 12sp (G12) | **closed** in #60 (`489b0ff`); the 2.0× layout was fixed in #67 (`ca8d45d`) and passed on the S22 | `ux0-stage3-…` "Third S22 re-check: PASS" |
| Back row on every stack screen (G7) | **closed** in #60 (`82468bd`) | `src/ui/BackRow.tsx:14`. `grep -L BackRow` over the stack screens lists only `app/review.tsx`, which is a root destination (`src/bootflow.ts:14`) |
| `SHARING` in the rail (G8) | **closed** in #60 (`8cf21e0`) | `src/status/statusModel.ts:150,204` |
| **Exit evidence:** one screenshot per changed state | **open**: device, S | `ux0-stage0-…` NOT RUN. The S22 Session A record covers banner and rail only. **DEVICE-UNVERIFIED** for the back row, the stale ring and the escalation slot |

### Stage 1 — UX-1 core flows: 22 closed / 4 open (23 features: 22 have their Stage 1 code; 4 open items remain)

Twenty-two of the 23 Stage 1 features have their Stage 1 code at HEAD; F-FND-01 does not.

| Feature | Evidence |
|---|---|
| F-FND-02 | `src/bootflow.ts:37-38` (D6 B) |
| F-FND-03 | `statusModel.ts:199-208` |
| F-FND-06 | `src/ui/density.ts:8,28-30` |
| F-FND-07 | `src/db/migrations.ts:287-288`; `app/boat/settings.tsx:169-173` |
| F-MAP-01 and F-MAP-10 | `src/chart/chartUi.ts:25,30` |
| F-MAP-03 | tool column, `src/chart/ui/ChartChrome.tsx` |
| F-MAP-04 | uncapped in the UI, `chart.tsx:1047-1050`. Hits are still bounded at 30 by `featuresAt(…, limit = 30)` in `src/chart/featureIndex.ts:173` |
| F-MAP-06 | `chart.tsx:234-236,618-619` |
| F-MAP-07 | `chart.tsx:1264-1268` |
| F-MAP-09 | `chartUi.ts:197`; `chart.tsx:732-736` |
| F-RTE-01 and F-RTE-02 | `app/route/[id].tsx:112` |
| F-RTE-04 | `src/state/Position.tsx:130-142` |
| F-FSH-01 and F-FSH-02 | `chart.tsx:391,919`; `app/(tabs)/trips.tsx:145` |
| F-FSH-04 and F-FSH-05 | — |
| F-MTR-01 | two-column ledger, `src/status/capability.ts:62-77` |
| F-OPS-01 | — |
| F-PWR-01 and F-PWR-02 | `app/_layout.tsx:48`; `statusModel.ts:206` |

The four open Stage 1 items:

| Open | Feature | Evidence | Size | Type |
|---|---|---|---|---|
| Designed first-run notice on Chart (02 §5 Stage 1 row) | F-FND-01 | `ux0-stage1-…`: "First run unchanged (Chart, no tour)". `grep -rn -i "first.?run" app src/chart` returns nothing outside `src/bootflow.ts` | S | code |
| Landscape two-column layouts for Trips, Review, Trip, Mark and Library | F-FSH-01, F-FND-02, F-FSH-04, F-FSH-05 | `ux0-stage1-…` NOT RUN: "not built". `grep -rln useWindowDimensions\|landscape app` finds only `chart.tsx`, `boat.tsx` and `(tabs)/_layout.tsx` | M | code |
| H1–H14 on every touched screen | all Stage 1 | Done on the S22: A10 viewport **PASS 0.548** after #67; A12 Chart targets **PASS**; A13 **PASS**; A1 and A2 **PASS** after the re-checks. Not run: A9, A11 and A14, plus Trips, Boat and Crew targets beyond Chart. **DEVICE-UNVERIFIED** | L | device |
| Six task walkthroughs (07 §6 item 2) | all Stage 1 | NOT RUN in any report | M | device |

### Stage 2 — UX-2 feature by feature: 28 closed in code / 28 open on exit evidence

All 28 Stage 2 features have the Stage 2 work 02 §5 describes, with these anchors:

| Feature | Evidence |
|---|---|
| F-WEA-04 | `src/chart/weatherSheet.ts:34`; `chart.tsx:743-746` |
| F-RTE-03 | `app/route/guidance/[id].tsx:9,114` (map strip); `:47-54` (end confirm) |
| F-FSH-07 | `src/markAdvice.ts:6,24` |
| F-RTE-06 and F-FSH-08 | `app/(tabs)/library.tsx:103` (share preview) |
| F-CRE-01 to 05 | `app/(tabs)/crew.tsx:124,182`; `src/chart/crewLayer.ts:19,33`; `chart.tsx:567` |
| F-VOC-01 and 02 | `app/command.tsx:218,235`; mic entry `chart.tsx:759` |
| F-DEV-01 to 05 | `capability.ts:62-67,90-93`; `app/boat/garmin.tsx:63`; `app/boat/sonar.tsx:103`; `app/boat/instruments.tsx:22` |
| F-OPS-02 | `crew.tsx:299-307` |
| F-OPS-03 | `app/boat/settings.tsx:7-8,150` |
| F-MAP-08 | `app/chart/clearance.tsx:23` |
| F-FND-06 UNDERWAY | `density.ts:30` |
| F-PWR-02 conserve | `src/ui/motion.ts:10`; `src/state/CrewSession.tsx:72`; `statusModel.ts:154` |

Stage 2's exit criterion is that each feature's 07 states are rendered and screenshotted and its 06 flow is walked uncoached. That evidence is NOT RUN for all 28 (`ux0-stage2-…` NOT RUN).

Open items that matter for MVP:

| Open | Feature | Evidence | Size | Type |
|---|---|---|---|---|
| **Crew identity provider (D12).** The only identity is a dev HMAC token, minted in-process ("There is no HTTP issuer"). The service refuses it outside `APP_ENV=development` | F-CRE-01 to 05 | `services/sync/src/state.ts:24-31,46-47,53` | S | decision |
| Production identity and invite or token issuance a phone can use | F-CRE-01 to 05 | follows D12; nothing in git mints a token outside tests (`grep -rn devToken` returns only `state.ts:47`) | L | code |
| Crew service reachable over HTTPS. It listens on loopback only and has no deploy config in git | F-CRE-01 to 05 | `services/sync/src/main.ts:27` (`listen(3000, '127.0.0.1')`); `:5-6` (`DATABASE_URL` required). `git ls-files` shows no Dockerfile or deploy config apart from `docker-compose.dev-db.yml`, which is loopback PostGIS (#70). The client refuses non-HTTPS outside 127.0.0.1 (`src/sync/crew.ts:80`). This is 10's C1 | M | devops |
| Publish cadence: 30 s, conserve 120 s, against CRE-06's "about every five seconds" while moving | F-CRE-03 | `src/crew/model.ts:175-176` | S | decision, then code S |
| Two-person session on two phones over the internet | F-CRE-01, 02, 03, 05 | NOT RUN anywhere. **DEVICE-UNVERIFIED** | M | device |
| Stage 2 rendered states and walkthroughs for the tier-R features (crew, voice entry, conserve) | as listed | NOT RUN | L | device |

These are open but not MVP-blocking:

- Alerts are not intersected with own-ship or route (WEA-05; F-WEA-03 stays PARTIAL; `src/weather/alerts.ts:6-40` takes no position input). Weather is tier S.
- Library export has no selection step (`library.tsx:107` exports `libraryGpxData(lib)`).

### Stage 3 — device qualification: 1 closed / 9 open (plus F-MTR-04 deferred)

| Item | Feature | Status | Evidence | Size | Type |
|---|---|---|---|---|---|
| Build-mode labels at 1.4× and 200% | F-FND-04 | **closed (Android)** | `ux0-stage3-…` A1 PASS; A2 banner PASS, with the rail reflow accepted against H4; the follow-up defects were fixed and re-checked PASS (2026-11-27) | — | — |
| Daylight and dusk | F-FND-05 | open (A8 PARTIAL; B3 NOT RUN) | Night captured at 1.0× only, with no contrast or greyscale check | M | device |
| Pack install, verify, activate, roll back; bad-pack refusal | F-MAP-02 | open (A3, A4 NOT RUN) | Code: `app/chart/packs.tsx:99,134`. **Data:** no `.plotpack` in git (`git ls-files chartpacks`) or in the main checkout's `chartpacks/` (`find … -name '*.plotpack'` returns nothing); the only copies found are test archives under `/tmp/plotdeck-chartpack-test-*` (10 B3). The pipeline fetches NOAA ENC live (`tools/chartpack/pipeline.py:3-7,36`). The pack is 196 cells and 209,220,675 B (`chartpacks/obx-ne-nc/manifest.json`) | S data + M device | data, device |
| Search timing | F-MAP-05 | open (A5 NOT RUN) | Needs the A3 pack. Note that #69 changed its design (see §5) | S | device |
| GPX import on the phone | F-RTE-05 | open (A6 NOT RUN) | `app/import.tsx` | S | device |
| Camera and gallery | F-FSH-03 | open (A7 NOT RUN) | `app/catch/[id].tsx:124` | S | device |
| Audio confirmation; spoken commands in wind | F-VOC-02, F-VOC-03 | open (B4 NOT RUN) | Needs an on-device recogniser: `command.tsx:85` refuses without `supportsOnDeviceRecognition()`, and `:120` sets `requiresOnDeviceRecognition: true`. 10's C2 | S check + M session | device |
| Cold airplane-mode trip; restart mid-trip | F-FND-01, F-FND-02, persistence | open (B1, B2 NOT RUN) | — | M | device |
| Eight-hour drain | F-PWR-01, F-PWR-02 | open (C1 NOT RUN) | The app-level sampler (`_layout.tsx:48`) has never run on a phone | M | device |
| Plotter probe and round trip | F-DEV-02, F-DEV-03 (second stage) | open (D1, D2 NOT RUN) | tier S, so not MVP-blocking | M | device + hardware (UHD2) |
| iPhone inspector | F-MTR-04 | **deferred** (D13 B) | — | — | hardware |

One more MVP evidence item is not in 02 §5 Stage 3, but 01 §5 requires it:

| Item | Feature | Status | Evidence | Size | Type |
|---|---|---|---|---|---|
| **"Honest connected mode" on a phone.** A `preview-live` build on the S22 shows the link truthfully: Motor panel "no control", and diagnostics reaching `LINK UNVERIFIED` with a bonded motor | F-MTR-01, F-MTR-02, F-FND-04 | open | Every Stage 3 S22 run used `preview-sim` (`ux0-stage3-…` run records). README WP-13 says "no motor is bonded to the S22 — only two JBL speakers" (`README.md:155`). This can share a session with the WP-06b listen-only run, which the owner ruled "no write" on 2026-11-27 (`ux0-stage4-…`). The MVP needs only the honest-label part, not the decode | M | device; motor present, no command write |

### Stage 4 — hardware-gated motor: out of MVP

All five items are BLOCKED (`ux0-stage4-…`). Owner authorisation 1 is answered but not in force: the revision sits on the unmerged `0445787` (`claude/project-thread-nxg4kc`). Authorisation 2 is deferred. Nothing in this file schedules Stage 4.

---

## 3. Per-feature table

Columns:

- **Stage** is the stage from the 02 §5 table.
- **Class @HEAD** is my verdict at `e70a665`, in the `00-CANON.md` §5 vocabulary.
- **Tier** is R, S or D from §1.
- **Close by** is the kind of work: code, device, data, hardware, or decision.

**IU** = IMPLEMENTED-UNVERIFIED. Wherever IU appears, the device part is DEVICE-UNVERIFIED unless a Stage 3 record is cited.

| ID | Stage | Class @HEAD | Tier | What still stands between it and done | Close by | Evidence |
|---|---|---|---|---|---|---|
| F-FND-01 | 1 | IU | R | First-run notice (code S); cold airplane-mode launch B1 | code, device | `src/bootflow.ts:37`; Stage 1 report |
| F-FND-02 | 1 | IU | R | Restart mid-trip B2; landscape layout | device, code | `bootflow.ts:37-38` |
| F-FND-03 | 0, 1 | IU | R | NET and BT rows are literal `unknown`, with no source (`statusModel.ts:158-159`); rail at 200% reflows to two rows (accepted) | device (code M if a network source is wanted) | `statusModel.ts:150,199-208` |
| F-FND-04 | 3 | IU (S22 1.4× and 200% PASS recorded) | R | Nothing on Android; `preview-live` labels never rendered on a phone | device | `buildmode.ts:35-48`; Stage 3 A1, A2 |
| F-FND-05 | 3 | IU | S | Daylight B3; dusk with contrast and greyscale | device | Stage 3 A8 PARTIAL |
| F-FND-06 | 1, 2 | IU | S | Rendered sizes (H1, H7) | device | `density.ts:8,28-30` |
| F-FND-07 | 1 | IU | S | Rendered | device | `migrations.ts:287-288` |
| F-MAP-01 | 1 | IU | R | H checks; viewport PASS 0.548 recorded | device | `chartUi.ts:25-30`; Stage 3 A10 |
| F-MAP-02 | 3 | IU | R | **A pack (data)**; then A3 and A4 on the S22 | data, device | `packs.tsx:99,134` |
| F-MAP-03 | 1 | IU | R | Render with a real pack on the S22; #69 online base layers never rendered | data, device | `chart.tsx:420-423`; `src/map/baseLayers.ts` |
| F-MAP-04 | 1 | IU | S | Rendered; 30-hit bound | device | `chart.tsx:1047-1050`; `featureIndex.ts:173` |
| F-MAP-05 | 3 | IU | S | A5 timing; Photon online search NOT RUN from the app | device | `src/map/mapSearch.ts`; #69 report |
| F-MAP-06 | 0, 1 | IU | R | Heading is course over ground only, never compass (`src/chartControls.ts:108-110`); rendered stale ring | device | `chart.tsx:234-236,618-619,633` |
| F-MAP-07 | 1 | IU | S | Rendered | device | `chart.tsx:1264-1268` |
| F-MAP-08 | 2 | IU | S | Rendered | device | `clearance.tsx:23` |
| F-MAP-09 | 1 | IU | S | Contrast against a real pack | device | `chartUi.ts:197` |
| F-MAP-10 | 1 | IU | S | Rendered overzoom line | device | `chartUi.ts:30` |
| F-RTE-01 | 1 | IU | R | Rendered; reorder is by buttons | device | `route/[id].tsx:112` |
| F-RTE-02 | 1 | IU | R | Immutability on device (INCONCLUSIVE, `README.md:155`) | device | `route/[id].tsx:112,121` |
| F-RTE-03 | 2 | IU | S | Outdoor run, because the guidance refusals are ±25 m and 5 s (10 B4, C4) | device | `guidance/[id].tsx:9,47-54,114` |
| F-RTE-04 | 1 | IU | R | No movement filter, so a stationary phone records a dot-cloud (10 B5); no rail cue | device (code S if filtered) | `Position.tsx:130-142` |
| F-RTE-05 | 3 | IU | S | A6 | device | `app/import.tsx` |
| F-RTE-06 | 2 | IU | S | Export-all has no selection step | code S (optional) | `library.tsx:103,107` |
| F-RTE-07 | 2, 4 | PARTIAL | S / D | Class L done; leg modes are Stage 4 | hardware | `route/[id].tsx`; Stage 2 report |
| F-RTE-08 | 4 | BLOCKED ON HARDWARE | D | WP-08 | hardware | `ux0-stage4-…` |
| F-MTR-01 | 0, 1 | READ-ONLY | R | `preview-live` render on the S22 | device | `motor.tsx:35,47`; `capability.ts:73` |
| F-MTR-02 | 0 | READ-ONLY | R | A read-only link with a bonded motor on the S22 | device + motor present | `motor-diagnostics.tsx:85,97,142` |
| F-MTR-03 | 0 | IU (absent in preview-sim) | S | — (one hardware run: `wp05c-live-motor-run-2026-10-05.md`) | — | `buildmode.ts:30,39,48` |
| F-MTR-04 | 3 | FIXTURE-ONLY | D | An iPhone (D13) | hardware | `capability.ts:77` |
| F-MTR-05 | 0 | READ-ONLY | S | — | — | on screen 28 since #60 |
| F-MTR-06 | 4 | BLOCKED ON HARDWARE | D | WP-06b, then the OFF frame, then WP-06c | hardware | `mapActions.ts:27-30` |
| F-MTR-07 | 4 | BLOCKED ON HARDWARE | D | WP-06d | hardware | — |
| F-MTR-08 | 4 | BLOCKED ON HARDWARE | D | WP-07 | hardware | — |
| F-MTR-09 | 4 | NOT BUILT | D | With F-MTR-06 | hardware | no dock in `app/_layout.tsx` |
| F-FSH-01 | 1 | IU | R | Rendered active trip; landscape | device, code | `trips.tsx:65,162` |
| F-FSH-02 | 1 | IU | R | 64dp wet-hand check on device | device | `chart.tsx:391,919`; `trips.tsx:145` |
| F-FSH-03 | 3 | IU | R | A7 camera and gallery | device | `catch/[id].tsx:70,124` |
| F-FSH-04 | 0, 1 | IU | R | Rendered | device | `chart.tsx:785`; place card `:1179` |
| F-FSH-05 | 1 | IU | R | Rendered; landscape | device, code | `library.tsx:138-162` |
| F-FSH-06 | 2 | IU | S | A real track to replay (10 B5) | data, device | `replay/[id].tsx:99` |
| F-FSH-07 | 2 | IU | S | Outdoor fix (10 B4) | device | `markAdvice.ts:6,24` |
| F-FSH-08 | 2 | IU (within D18 B) | S | Catch photo sharing is out by decision D18 B | — | `catch/[id].tsx:70` |
| F-WEA-01 | 2 | IU | S | Comparison with source products | device | `app/weather.tsx` |
| F-WEA-02 | 2 | IU | S | Rendered | device | `app/weather.tsx` |
| F-WEA-03 | 2 | PARTIAL | S | No position or route intersection (WEA-05) | code M | `alerts.ts:6-40` |
| F-WEA-04 | 2 | IU | S | Rendered over the map | device | `weatherSheet.ts:34` |
| F-WEA-05 | not staged | NOT BUILT | D | 02 §6 | — | — |
| F-VOC-01 | 2 | IU | R | Rendered countdown | device | `command.tsx:167,235` |
| F-VOC-02 | 2 | IU | R | On-device recogniser on the S22; B4 | device | `command.tsx:85,120` |
| F-VOC-03 | 2 (3) | IU | R | Audio on the S22 | device | `command.tsx:143` |
| F-VOC-04 | 4 | BLOCKED ON HARDWARE | D | WP-08 | hardware | — |
| F-PWR-01 | 1 | IU | R | C1 eight-hour drain | device | `_layout.tsx:48`; `src/power.ts:70` |
| F-PWR-02 | 1, 2 | IU | R | C1 (PHONE LOW and conserve start at reserve) | device | `power.ts:94`; `motion.ts:10` |
| F-PWR-03 | not staged | BLOCKED ON HARDWARE | D | A battery monitor | hardware | `power.ts:1` |
| F-CRE-01 | 2 | FIXTURE-ONLY | R | **D12, then identity, deploy, and two phones** | decision, code, devops, device | `state.ts:24-31,46-47`; `main.ts:27` |
| F-CRE-02 | 0, 2 | FIXTURE-ONLY | R | As F-CRE-01 | as above | `crew.tsx:182`; `CrewSession.tsx:155,163` |
| F-CRE-03 | 2 | FIXTURE-ONLY | R | As F-CRE-01, plus the cadence decision | as above | `model.ts:175-176` |
| F-CRE-04 | 2 | FIXTURE-ONLY | S | As F-CRE-01 | as above | `crew.tsx` |
| F-CRE-05 | 2 | FIXTURE-ONLY | R | As F-CRE-01; symbols against a real pack | as above | `crewLayer.ts:19,33`; `chart.tsx:567` |
| F-DEV-01 | 2 | IU | S | — | device | `capability.ts:62-67` |
| F-DEV-02 | 2, 3 | FIXTURE-ONLY | S | D1 with the UHD2 | hardware, device | `garmin.tsx:63`; `capability.ts:90-93` |
| F-DEV-03 | 2, 3 | FIXTURE-ONLY | S | D2 with the UHD2 | hardware, device | `capability.ts:63-64` |
| F-DEV-04 | 2 | FIXTURE-ONLY | S | No feed on this boat | hardware | `instruments.tsx:22` |
| F-DEV-05 | 2 | FIXTURE-ONLY | S | A real recording | data | `sonar.tsx:103` |
| F-DEV-06 | not staged | NOT BUILT | D | A stream endpoint | hardware | `capability.ts:67`; `app/boat/sonar-live.tsx` is gone (D5 fold) |
| F-OPS-01 | 1 | IU | R | Offline restore on the S22 | device | `settings.tsx:272` |
| F-OPS-02 | 2 | IU | S | A real failed operation against a deployed service | devops, device | `crew.tsx:299-307` |
| F-OPS-03 | 2 | IU | S | Share sheet on a device | device | `settings.tsx:7-8,150` |

**Tally at HEAD:** IMPLEMENTED-UNVERIFIED 44 · PARTIAL 2 · FIXTURE-ONLY 10 · READ-ONLY 3 · NOT BUILT 3 · BLOCKED ON HARDWARE 6 = **68**.

The contract tally at `aabbe4b` was 31 · 12 · 9 · 3 · 7 · 6. The moves are:

- Ten PARTIAL rows and three NOT BUILT rows (F-FND-06, F-WEA-04, F-OPS-03) became IU.
- F-CRE-05 went from NOT BUILT to FIXTURE-ONLY.

No feature regressed to a worse class. There is one contract regression, which is not a class change: the motor buttons added in #69 (see §5).

**Tier R by remaining work type.** Of the 28 tier-R features:

- **0** need app code to reach the MVP bar, except optional polish: F-FND-01 notice (S) and landscape (M).
- **4** (F-CRE-01, 02, 03, 05) need a decision, code (identity) and devops (deploy).
- **1** (F-MAP-02, and through it F-MAP-03) needs data.
- **All 28** still need device evidence.

---

## 4. Ordered burn-down to the usable build

**Critical path:**

> D12 decision → crew identity and token issuance (code L) → crew service on HTTPS (devops M) → two-phone session (device M)

Everything else runs in parallel and is shorter. Without D12, the MVP cannot close, because "two-person live sharing when online" has no production identity to run on (`state.ts:24-31`).

**Blockers** (each blocks more than one feature):

| Blocker | Blocks |
|---|---|
| **K1 — HEAD APKs on the S22.** Neither `preview-sim` nor `preview-live` has been built from `e70a665`. The last S22 build was `ca8d45d`, before #69 | every device card below |
| **K2 — a chart pack file (data).** No `.plotpack` in git or `chartpacks/`; only volatile `/tmp` test archives | F-MAP-02, F-MAP-03, F-MAP-05, F-MAP-09 contrast, F-CRE-05 symbols, B1 offline trip |
| **K3 — D12** | F-CRE-01, 02, 03, 04, 05; F-OPS-02 real-path evidence |
| **K4 — a deployed crew service** | the same set as K3 |
| **K5 — an on-device speech pack on the S22** | F-VOC-02, F-VOC-03, B4 |

**Sequence:**

1. **Mike decisions, batched** (Mike alone, S):
   - D12 identity provider.
   - CRE-06 cadence: is 30 s acceptable for MVP?
   - Keep, hide or contract-amend the #69 disabled motor buttons (§5).
   - Confirm D13 = B (iPhone out of this iteration).
   - Merge or close `0445787`.

   Unblocks K3.
2. **K1 — build and install HEAD APKs**, `preview-sim` and `preview-live`, with recorded hashes (devops S). Unblocks every device card.
3. **K2 — build the OBX pack**, record its sha256, keep it outside git, and push it to the S22 (data S, same day as 2).
4. **K5 — check the speech pack** on the S22 (qa-on-device S, 10 C2).
5. **Bench Session A remainder:** A3, A4, A5, A6, A7, A14 and offline restore (qa-on-device M), then A9 and A11 rendered states with TalkBack (qa-on-device L, split into two cards).
6. **Crew critical path** in parallel with 5:
   - identity and token issuance (coder L);
   - deploy the service plus Postgres behind HTTPS (devops M);
   - cadence change if decided (coder S).
7. **Session B** on foot: cold airplane-mode trip, restart mid-trip, daylight, voice in wind (qa-on-device M).
8. **Session C:** eight-hour drain (qa-on-device M; mostly waiting).
9. **Honest connected mode:** `preview-live` on the S22 with the motor bonded, read-only link, labels screenshotted. It can share a session with the WP-06b listen-only run (Mike plus qa-on-device M; the motor is present, and no command write happens).
10. **Two-phone crew session** (qa-on-device plus a second person, M). This closes the critical path.
11. **Defect-fix buffer** for whatever 5 to 10 find (coder, M).
12. **Stage 1 code leftovers:** F-FND-01 first-run notice (S), landscape layouts (M), position-off control (10 P1, S). They do not block the MVP and can go anywhere after step 2.

At step 10 every tier-R feature has its MVP evidence. Steps 11 and 12 are follow-on work. Stage 3 D1 and D2 (the plotter) and all of Stage 4 are not on this path.

---

## 5. Doc drift

### `02-FEATURE-SET.md` §2 against code at `e70a665`

**The doc understates the code (gap closed since `aabbe4b`):**

| Row | 02 §2 says | Code says | Closed by |
|---|---|---|---|
| F-FND-02 | Review shown on every relaunch | Only when a trip was open (`bootflow.ts:37-38`) | #61 (D6 B) |
| F-FND-03 | PARTIAL: no escalation, no publishing indicator | Escalation slot with five items (`statusModel.ts:199-208`) and `SHARING` (`:150`). NET and BT `unknown` is still true (`:158-159`) | #60, #61 |
| F-FND-06 | NOT BUILT | PLANNING, FISHING and UNDERWAY (`density.ts:8,28-30`) | #61, #63 |
| F-FND-07 | Hull and air draft fixed `unknown` | Editable, migration 10 (`migrations.ts:287-288`) | #61 |
| F-MAP-04 | Capped at five objects and four items | UI uncapped (`chart.tsx:1047-1050`); the index caps at 30 (`featureIndex.ts:173`) | #61 |
| F-MAP-06 | PARTIAL: no stale symbol, no accuracy ring | Both present (`chart.tsx:234-236,618-619,633`). Heading is still course over ground only, which is still true | #60, #61 |
| F-MAP-08 | Uses a typed clearance, not the draft | Prefilled from the hull draft (`clearance.tsx:23`) | #63 |
| F-MAP-09 | PARTIAL: no legend | Legend sheet (`chart.tsx:732-736`; `chartUi.ts:197`) | #61 |
| F-MAP-10 | PARTIAL: no overzoom disclosure | `OVERZOOM_TEXT` (`chartUi.ts:30`) | #61 |
| F-RTE-03 | PARTIAL: no map | Map strip (`guidance/[id].tsx:9,114`). Leaving still ends the session, now with a confirmation (`:47-54`) | #63 |
| F-RTE-06 | No share preview | Share preview (`library.tsx:103`). No selection step is still true | #63 |
| F-MTR-01, 02, 03, 05 | Contradicting labels; diagnostics on the same scroll as a transmitter | Split to screen 28; handshake absent in preview-sim (`motor.tsx:35,47`; `motor-diagnostics.tsx:85,97`; `buildmode.ts:39`) | #60 |
| F-FSH-02 | Only on Trips (G6) | Also on Chart (`chart.tsx:391,919`) | #61 |
| F-FSH-04 | Long-press only | Also `Add mark at chart centre` and the place card `Add mark here` | #61, #69 |
| F-FSH-07 | PARTIAL: distance and bearing only | `Advice to this mark` (`markAdvice.ts:6,24`) | #63 |
| F-FSH-08 | PARTIAL: no share preview | Share preview on every export. A catch photo stays unsharable by D18 B (`catch/[id].tsx:70`) | #63 |
| F-WEA-04 | NOT BUILT | `weatherSheet.ts:34`; `chart.tsx:743-746` | #63 |
| F-PWR-01 | Sampled only while the Boat tab is mounted | App-level sampler (`_layout.tsx:48`) | #61 |
| F-PWR-02 | No conserve behaviour | `motion.ts:10`; `CrewSession.tsx:72`; `statusModel.ts:154` | #61, #63 |
| F-CRE-03 | Markers are text lines | Drawn on Chart (`chart.tsx:567`). The 30 s timer is still true (`model.ts:175`) | #63 |
| F-CRE-04 | Latitude and longitude typed by hand | From own-ship or a mark | #63 |
| F-CRE-05 | NOT BUILT | `crewLayer.ts:19,33`; still FIXTURE-ONLY | #63 |
| F-DEV-01 | Needs a link-state column | Present (`capability.ts:48-67`) | #61 |
| F-DEV-06 | Evidence `app/boat/sonar-live.tsx:19-21` | That file no longer exists (D5 fold); the ledger row is at `capability.ts:67` | #63 |
| F-OPS-02 | PARTIAL: one sentence | Review list with Retry (`crew.tsx:299-307`) | #63 |
| F-OPS-03 | NOT BUILT | `settings.tsx:7-8,150` | #63 |
| Totals line (§2, line 213) | 31 · 12 · 9 · 3 · 7 · 6 | 44 · 2 · 10 · 3 · 3 · 6 (§3 above) | — |
| §2 closing line | "README states that no iPhone build has run" | `README.md:141`: iOS EAS `a3082bf8` NATIVE BUILD PASSED (ad-hoc IPA); install NOT RUN | predates `aabbe4b` |

**The doc overstates or misses the code (code is behind, or moved off-contract):**

| Where | 02 says | Code says |
|---|---|---|
| §5 Stage 1, F-FND-01 | Designed first-run notice on Chart | Not built (Stage 1 report; grep returns nothing) |
| §5 Stage 1 (Trips, Review, Trip, Mark, Library) | Landscape per 05 | Two-column layouts not built (Stage 1 report NOT RUN list) |
| §3, F-MAP-03 and F-MAP-05 | Network: "none" | #69 adds online sources: USGS and NOAA WMS raster base layers (`src/map/baseLayers.ts`) and Photon place search (`src/map/mapSearch.ts`). The default stays the offline sheet |
| §5 Stage 3, F-MAP-05 | "no design change" | #69 redesigned search: one floating box, typed position plus library, pack and online places |
| §4 class M, §6 "no disabled teaser", ban B8; `07-STATES-AND-COPY.md:116` ("Stage 4 rows do not appear in any build until their hardware gate is recorded") | No motor control in an unqualified build | #69 renders `Drive motor here`, `Spot-Lock here` and a follow-route action as disabled buttons on the Chart place card (`chart.tsx:1201,1231`; `src/motor/mapActions.ts:14-15,27-30`). They send nothing, because `onPress` is a no-op. 02 §4 allows "hidden or disabled-with-reason", but 07:116 and 02 §6 forbid it. **The contract contradicts itself here. The owner should rule on it; this audit does not fix it** |
| F-WEA-03 (§2 and §5) | §5 work is "`ALERT` in the escalation slot" | Done, but WEA-05 position and route intersection is in no stage and is not built (`alerts.ts:6-40`) |
| F-CRE-03 against CRE-06 | — | 30 s publish against "about every five seconds" while moving (`model.ts:175`). Not addressed in any stage |

### `docs/build/12-slice-plan-2026-09-28.md` against code

| Slice | Plan says | Now |
|---|---|---|
| Header | Baseline 211/211 tests in 24 files | 1000/1000 in 70 files (run above) |
| 2–13, 15–21 | No status column; reads as all pending | Code for every one of them is in the tree: `capability.ts`, `uxState.ts`, `test/contrast.test.ts`, `chart/installer.ts`, `chartControls.ts`, `chart/corridor.ts`, `db/library.ts`, `media.ts`, `backup.ts`, `weather/nws.ts` and `coops.ts`, `weather/alerts.ts`, `power.ts`, `voice/*`, `sync/outbox.ts`, `crew/model.ts`, `garmin/discovery.ts`, `merge.ts` and `roundTrip.ts`, `motor/frames.ts`, `motor/iphoneCapability.ts`, `motor/arbiter.ts`, `routeEngine.ts`. Each one's **device gate** is still open, except slice 4 (partly, through Stage 3 Session A) and slice 23 (partly) |
| 14 | Rust sync service skeleton, a new Cargo crate | TypeScript service (`services/sync/src/*.ts`; no `Cargo.toml`), ported in #62 (`wp-sync-ts-port-2026-11-25.md`) |
| 16 | Crew device gate: two consenting phones | NOT RUN. The plan does not say that no production identity exists (D12) or that the service is loopback-only (`main.ts:27`) |
| 20 | iPhone result "needs slice 22 iOS build" | The iOS build exists (`README.md:141`); the iPhone itself does not (D13) |
| 22 | EAS Android and iPhone builds | Android is now built locally with Gradle per Stage 3 (`ux0-stage3-…` run records); iOS built once at `428e5c5` |
| 23 | Device checklist run | Partly run: `wp13-s22-real-device-2026-09-29.md`; Stage 3 Session A (2026-11-26 and 27) |
| D4 | `app/boat/sonar-live.tsx` boundary | Screen folded (D5); `src/sonar/live.ts` remains |

---

## 6. Proposed card breakdown

Each card is one work session. Owner types:

- **coder** — writes code
- **devops** — builds, deploys, infrastructure
- **qa-on-device** — runs checks with the S22 in hand
- **Mike-alone** — decisions only the owner can make

"Dep" names the cards that must finish first.

| # | Card | Owner | Size | Dep | Closes |
|---|---|---|---|---|---|
| 1 | Rule on D12 (crew identity provider), the CRE-06 cadence for MVP (30 s or faster), the #69 disabled motor buttons against 07:116 and 02 §6, D13 = B, and whether to merge or close `0445787` | Mike-alone | S | — | K3; the §5 contract conflict |
| 2 | Build `preview-sim` and `preview-live` release APKs from current main; install on the S22; record APK, installed-bytes hashes and device per the Stage 3 "Before any session" table | devops | S | — | K1 |
| 3 | Run `tools/chartpack/pipeline.py --region obx-ne-nc`; record the `.plotpack` sha256 and size; store it outside git; `adb push` it to `/sdcard/Download/` | devops | S | — | K2 (data) |
| 4 | Check that the S22 has an on-device en-US recogniser; install the offline pack if missing; record the result | qa-on-device | S | 2 | K5 (10 C2) |
| 5 | Stage 3 A3, A4, A5: install, verify, activate, roll back, bad-pack refusal, search timing; Chart draws the pack | qa-on-device | M | 2, 3 | F-MAP-02, F-MAP-03, F-MAP-05 |
| 6 | Stage 3 A6, A7, A14, plus offline backup and restore on the S22 | qa-on-device | M | 2 | F-RTE-05, F-FSH-03, F-OPS-01, H14 |
| 7 | A9 rendered states, part 1: Chart, Trips, Catch and status sheet at 1.0, 1.4 and 2.0×, day and night; H1–H5 and H11 | qa-on-device | M | 2, 3 | Stage 0 and Stage 1 exit evidence (tier R screens) |
| 8 | A9 part 2 plus A11 TalkBack: Library, Route editor, Command, Crew, Boat, Motor panel | qa-on-device | M | 2 | Stage 1 and 2 exit evidence |
| 9 | Six 07 §6 task walkthroughs, uncoached, on the S22 | qa-on-device | M | 2, 3 | Stage 1 exit |
| 10 | Implement the crew identity chosen in card 1, plus invite and token issuance usable from two phones, with tests; keep the dev path development-only (`state.ts:31`) | coder | L | 1 | F-CRE-01 to 05 (code) |
| 11 | Deploy `services/sync` with a managed Postgres behind HTTPS; record the URL and health check; secrets outside git | devops | M | 1 (10 for auth config) | K4 (10 C1) |
| 12 | If card 1 says faster: change `PUBLISH_EVERY_MS` and conserve cadence, with tests | coder | S | 1 | F-CRE-03 vs CRE-06 |
| 13 | Two-phone crew session over the internet: join (never publishes), consent, precision, live marker on Chart with age, background stop, revoke | qa-on-device (+ second person and phone) | M | 2, 10, 11 | F-CRE-01, 02, 03, 05 (MVP evidence) |
| 14 | Session B on foot: cold airplane-mode trip with pack, marks, catch with photo, route, end; kill and restart mid-trip; daylight screenshots; voice commands in wind | qa-on-device | M | 2, 3, 4 | F-FND-01, F-FND-02, F-FND-05, F-VOC-01 to 03, persistence |
| 15 | Session C: eight-hour drain with hourly range readings; PHONE LOW and conserve at reserve | qa-on-device | M | 2 | F-PWR-01, F-PWR-02 |
| 16 | Honest connected mode: `preview-live` on the S22, motor bonded, Motor panel plus diagnostics to `LINK UNVERIFIED`, screenshots. Combine with the WP-06b listen-only procedure if Mike is at the motor (handshake only, per the 2026-11-27 ruling) | Mike-alone + qa-on-device | M | 2 | F-MTR-01, F-MTR-02, F-FND-04 (live) |
| 17 | Fix the defects found by cards 5–9 and 13–16 (buffer) | coder | M | 5–16 | — |
| 18 | F-FND-01 designed first-run notice on Chart, plus a position-off control (10 P1) | coder | S | — | Stage 1 code leftover |
| 19 | Landscape two-column layouts for Trips, Review, Trip, Mark and Library | coder | M | — | Stage 1 code leftover (H2) |
| 20 | Docs truth pass in its own PR: refresh 02 §2 rows and totals, §3 network column, §5 F-MAP-05; add a status column to `docs/build/12`. Only after card 1 rules on the motor buttons | coder | S | 1 | §5 drift |

**Not carded, because they are outside the MVP:**

- Stage 3 D1 and D2 (UHD2 plotter).
- F-WEA-03 position and route intersection.
- F-DEV-04 and F-DEV-05 real data.
- F-MTR-04 (iPhone).
- All of Stage 4: WP-06b decode, 06c, 06d, WP-07, WP-08.

**Shortest path:** cards 1 → 10 → 11 → 13, with cards 2 to 9 and 14 to 16 in parallel. That is about 4 sessions on the critical path, plus calendar time for D12 and a second person with a phone.

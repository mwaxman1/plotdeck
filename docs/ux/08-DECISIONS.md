# 08 — Decisions

Everything in this set that needs the owner's word. A recommendation is labelled as one and is not a
decision. Paths starting `app/`, `src/`, `test/` are relative to `apps/mobile/`. Where an option would
change a tested property, the test is named.

## Owner decisions

**D1 — The motor screen says read-only and can transmit.**
The Boat tab enters it as `Motor panel (read-only)` (`app/(tabs)/boat.tsx:51`), the transport note says "it has no byte sender" (`src/motor/motorState.ts:8-9`), the simulated build's motor line says diagnostics "cannot command the motor" (`src/buildmode.ts:30-31`, pinned by `test/buildmode.test.ts:21`), and `CLAUDE.md` states the diagnostic source has no byte sender. The same screen offers `Send session handshake…`, whose own dialog begins "This transmits bytes to the motor" (`app/boat/motor.tsx:99-106,268-273`), and then sends a second frame without a second tap (`motor.tsx:124-143`). `docs/test-results/wp05c-live-motor-run-2026-10-05.md` records it running against the real motor.
- Blocks: Stage 0; every motor screen in `05-SCREEN-SPECS.md`; rule R11.
- Option A — keep the handshake in preview builds and correct the words everywhere. Cost: four strings, one pinned test (`test/buildmode.test.ts:21`), `CLAUDE.md`, and the banner `SIMULATED — NO MOTOR CONTROL` then sits above a build that can transmit, which needs its own sentence.
- Option B — compile the handshake control out of `preview-sim` and keep it in a development or dedicated test build. Cost: a build-variant gate and a test for it; `test/motor-handshake.test.ts:317-319` asserts the two handshake sentences in the screen source and must follow the control; hardware sessions need that build.
- Option C — leave as is. Cost: the product's one promise is contradicted on its most sensitive screen.
- **Recommendation:** B, plus the wording part of A for the build that keeps it.

**D2 — What `Mark spot` does with a stale fix.**
Today it saves the latest fix whatever its age, as a GPS mark (`app/(tabs)/chart.tsx:233-245`; `app/(tabs)/trips.tsx:99-111`). The command path already refuses a spot without a fresh fix (`app/command.tsx:181`).
- Blocks: Chart and Trips state S04; flow 5.
- Option A — disable `Mark spot` when the fix is older than 30 s, with the reason. Cost: a spot cannot be dropped in a brief signal gap.
- Option B — save it, labelled with the fix age and the word `STALE` on the mark. Cost: stale positions enter the library as marks.
- **Recommendation:** A for spots; catches always save, with the age recorded, as now.

**D3 — Split Motor link diagnostics into its own route (screen 28).**
- Blocks: the screen count (29 or 28); the Motor panel layout.
- Option A — split. Cost: one route file; `test/motor-handshake.test.ts:308,317-319` reads `app/boat/motor.tsx` for the handshake sentences and must read the new file instead. `test/iphone-capability.test.tsx:179-185` and `test/capability.test.ts:103-108` keep passing because the inspector and the ledger stay on the Motor panel; `test/routes.test.ts` pins the tabs and two Boat detail files and is unaffected.
- Option B — keep one screen with a fixed region for future controls. Cost: a read-only label stays impossible while the handshake is on the screen.
- **Recommendation:** A.

**D4 — Split Crew connection into its own route (screen 29).**
- Blocks: the Crew tab's first view; screen count.
- Option A — split. Cost: one route file; `test/arbiter.test.ts:235` lists `app/(tabs)/crew.tsx` among the sources that must not import motor code, and the new file joins that list.
- Option B — keep the developer fields at the top of the tab (`app/(tabs)/crew.tsx:105-119`). Cost: the tab cannot lead with who sees what.
- **Recommendation:** A.

**D5 — Fold Live sonar into the Garmin ledger; move Instrument sources behind a developer group.**
- Blocks: nothing; reduces the count by up to two.
- Option A — fold both. Cost: two route files removed; `test/sonar-live.test.ts:44-52` requires the Live sonar screen file, its Stack registration and the Boat tab's navigation call, so that test must be rewritten against the Garmin ledger row; Boat loses two rows that carry no user function today.
- Option B — keep both. Cost: two screens one tap from a primary tab with nothing to do on them.
- **Recommendation:** fold Live sonar now; keep Instrument sources until a real feed is identified, then decide.

**D6 — The review screen on every relaunch.**
`src/bootflow.ts:12-17` documents that no clean-exit signal exists, so every launch after the first shows the review. `docs/build/02` §7 requires crash recovery to enter a review state.
- Blocks: gap G14; flow 1's promise of the chart at zero taps holds only for the first launch.
- Option A — keep. Cost: one tap before the chart, every time.
- Option B — skip the review when nothing was open (no trip, and — in Stage 4 — no motor session). Cost: changes `decideBootFlow` and `test/rootroute.test.ts:29`; needs a reliable record of "nothing was open".
- **Recommendation:** B once a trip-open flag is the only input; never skip after a motor session.

**D7 — How `UNDERWAY` is entered.**
- Blocks: F-FND-06's third mode.
- Option A — manual only, from the status sheet. Cost: the user must remember to switch at the moment attention is scarcest.
- Option B — automatic above a speed over ground held for a set time, with manual override. Cost: a threshold that has not been measured on this boat; a wrong value makes controls change size unexpectedly.
- **Recommendation:** ship A; record one real trip; then set B's threshold from that track.

**D8 — Remove `statusRows` and its two tests.**
The function (`src/status/statusModel.ts:138`) models the two-row layout that `docs/build/07` §3 superseded and has no reader but `test/status.test.ts:93,105`.
- Blocks: nothing.
- Option A — remove the function and the two tests. Cost: a tested property is deleted, deliberately.
- Option B — keep it and reuse it for the two-row rail of `UNDERWAY`. Cost: the row split it encodes (build and motor first) is not the split this set specifies.
- **Recommendation:** B only if the function is changed to the new split; otherwise A.

**D9 — Add the link-state column to the capability ledger.**
`docs/build/07` §5 asks for `available / not connected / unsupported / untested`; the code renders six maturity words (`src/status/capability.ts:5-12`).
- Blocks: Boat, Motor panel and Garmin layouts.
- Option A — two columns, as this set specifies. Cost: a second vocabulary beside the six words. `test/capability.test.ts:41` pins the vocabulary to exactly six and `:110` rejects a set of hard-coded uppercase status words, among them `"NOT CONNECTED"` and `"UNTESTED"`, in the Garmin and motor screens, so the four link-state words must be served from `src/status/capability.ts` with their own test, and line 41's intent — one vocabulary — is what the owner is being asked to relax.
- Option B — maturity only, as today. Cost: 07 §5 stays unmet.
- **Recommendation:** A.

**D10 — Make hull draft and air draft editable.**
Both are fixed `unknown` (`app/(tabs)/boat.tsx:34-35`; `app/boat/settings.tsx:122-123`); FND-04 requires them stored.
- Blocks: corridor screening against the boat; F-FND-07.
- Option A — editable, blank meaning unknown. Cost: a field in the boat profile, which `docs/build/02` owns; a wrong entry produces wrong screening, so the result must show the number used.
- Option B — keep typed clearance only. Cost: the user re-enters it every time.
- **Recommendation:** A.

**D11 — Move chart tools from stacked rows to a tool column over the map.**
The present layout is stacked on purpose so the scale bar and compass stay uncovered (`app/(tabs)/chart.tsx:882`).
- Blocks: the chart viewport budget; Stage 1.
- Option A — tool column, after a prototype measured on the S22 shows the map at half the height or more and the scale bar and compass clear. Cost: one prototype session.
- Option B — stay stacked and shorten the notice to the pack strip only. Cost: the six-tool row still takes 48dp or more above the map.
- **Recommendation:** measure today's share first; then A if B does not reach half.

**D12 — The crew identity provider.**
`docs/build/02` §1 leaves it to be chosen at first backend implementation.
- Blocks: every CRE feature leaving FIXTURE-ONLY; the audience line; screen 29's replacement.
- Options and costs belong to the backend work, not to this set.
- **Recommendation:** none from a UX document, beyond: choose before any invitee other than the owner uses Crew.

**D13 — An iPhone to verify on.**
No iPhone model is recorded and the owner has none (`README.md` WP-13 row).
- Blocks: every iPhone gate in hard question H.
- Option A — obtain or borrow one model and record it. Option B — declare iPhone out of scope for this iteration and say so in `README.md`.
- **Recommendation:** B until the Android gates pass, then A.

**D14 — A source for network state.**
The row is a literal `unknown` (`src/status/statusModel.ts:111`); a module already declares the Android permission (`modules/plotdeck-network-diagnostics/android/src/main/AndroidManifest.xml:3`).
- Blocks: state S05 as an observed fact.
- Option A — keep `unknown`; treat offline as a failed request. Cost: no warning before the user taps refresh.
- Option B — read connectivity from the OS and show it. Cost: a new source to test; "online" is not "the provider answered".
- **Recommendation:** A.

**D15 — The five tabs.**
No change is proposed. `docs/build/07` §3 notes that Trips and Library overlap and forbids changing them from a desk.
- If the owner wants the question tested: a clickable prototype of the present five and one alternative, and the six tasks of 07 §6 item 2 plus "find last Saturday's catches" and "find whether anything is sharing", uncoached, recording wrong turns. A change is justified only if the alternative has fewer wrong turns on the Trips-versus-Library tasks. It would require changing `test/routes.test.ts`.
- **Recommendation:** run it after Stage 1, not before.

**D16 — An app-owned sprite sheet for the user's own map symbols.**
`CLAUDE.md` forbids sprites on the chart style until a real pack exists, to prevent invented chart content.
- Blocks: distinct shapes beyond circles and rings; numbered waypoints on the map.
- Option A — allow a small sprite set for user data only (marks, catches, waypoint numbers). Cost: an amendment to the `CLAUDE.md` rule naming the exception.
- Option B — circles and lines only, as specified for Stage 1. Cost: waypoint order is readable only in the list.
- **Recommendation:** B for Stage 1; revisit with the first real pack.

**D17 — How long position publishing lasts.**
Today it stops when the Crew screen loses focus (`app/(tabs)/crew.tsx:60`).
- Blocks: flow 7; whether Crew is usable while looking at the chart.
- Option A — keep. Cost: publishing and charting cannot happen together.
- Option B — continue across screens in the foreground, with `SHARING` in the status rail throughout. Cost: Stage 0's rail indicator must exist first; a forgotten session publishes until expiry.
- **Recommendation:** B, only after the indicator ships.

**D18 — Sharing a catch from the Catch screen.**
`test/media.test.ts:149-152` asserts that `src/media.ts`, `src/expoMedia.ts` and `app/catch/[id].tsx` contain no sharing, upload or network call. F-FSH-08 as specified adds `Share…` to that screen.
- Blocks: F-FSH-08; the catch part of flow 9.
- Option A — allow a share of the sanitized copy from the Catch screen through the share preview. Cost: that test must be narrowed from "no sharing code in this file" to "the original never reaches a share call", which is a weaker and harder property to check.
- Option B — keep the Catch screen share-free; a catch leaves the phone only as a crew selected share or inside a backup, as today. Cost: no way to send one catch and its photo to someone outside a crew session.
- **Recommendation:** B until `stripExif` has been exercised on a device photo, then A with the narrowed test written first.

## What this spec cannot decide

- **Whether the phone can ever stop the motor.** `docs/build/13` §4 makes the stop proof a hardware result. If it fails, F-MTR-06 ships as takeover instructions and flow 4 ends at its fork. No document can settle this.
- **The two authorisations in `docs/build/13` §7:** revising `docs/safety.md` to distinguish an attended control app from headless actuation, and authorising the first physical write. They are the owner's and precede all of Stage 4.
- **Three measurements flow 4 has slots for:** the window after which a stop is unconfirmed, the motor's own steer timeout, and whether the remote and the phone link exclude each other.
- **How a chart pack reaches the phone.** No catalog or download service exists; packs are copied as files.
- **Anything that needs a device:** the real chart viewport share, tab-bar height, safe-area insets, the position of the map's scale bar and compass, behaviour at 200% font scale, glare readability, wet-hand error rate, screen-reader order, and all iPhone behaviour.
- **The data model changes implied by D10 and by a leg mode (F-RTE-07).** `docs/build/02` owns them.
- **The storage-full behaviour** required by `docs/build/02` §5: no screen read for this set implements it, and its design depends on what the storage layer reports.
- **Whether a relabelled or removed handshake control affects the next hardware session's plan** (D1, option B): that is the motor program's schedule.

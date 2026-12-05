# UX-0 Stage 2 — feature by feature

**Date:** 2026-11-25
**Branch:** `claude/ux-stage2` (base `claude/ux-stage1`)
**Spec:** `docs/ux/02-FEATURE-SET.md` §5 Stage 2; screen sections in `docs/ux/05-SCREEN-SPECS.md`; flows in `docs/ux/06-FLOWS.md`
**Device evidence:** **NOT RUN.** This host has no KVM and no S22 was attached. Stage 2's exit evidence is NOT RUN for every feature: each feature's 07 states rendered and screenshotted, and its 06 flow walked uncoached. No screen-reader review, failure-recovery check or day and night screenshot was taken.

## Decisions applied (labelled recommendations from `08-DECISIONS.md`)

| Decision | Option | Effect |
|---|---|---|
| D4 Crew connection | A | New `app/crew/connection.tsx` (screen 29) for the server, masked token, crew ID, invitations and publisher grants. The Crew tab leads with its state line |
| D5 Live sonar and instruments | fold Live sonar; keep Instrument sources | The Live sonar screen and its idle zeros are gone. Its `NOT BUILT` row stays on the Garmin ledger. Instrument sources sits in a collapsed Developer group with a `FIXTURE` label. Screen count: 28 route files (29 in the spec, minus the fold) |
| D7 UNDERWAY | A, manual | Entered from the status sheet. It applies when the sheet closes and is never restored after a restart |
| D17 publishing span | B | The live marker keeps publishing across screens, with `SHARING` in the rail. It stops on leaving the foreground, on lapsed or revoked consent, when position is turned off, and when a send fails |
| D18 sharing a catch | B | The Catch screen stays share-free; `test/media.test.ts` is unchanged |

## What was built, by feature

| Feature | Result |
|---|---|
| F-WEA-01, 02, 03 | Coastal conditions in spec order with alerts first; station picker collapsed; `ALERT` in the escalation slot |
| F-WEA-04 | Chart weather sheet from cached data only, with alerts first and ages on every line, and `Open conditions`. It opens from the context bar in every density mode (deviation: not in the tool column, which has 2 to 5 fixed slots) |
| F-RTE-03 | Route advice: 200dp map strip with the active leg; a review before start (joining leg, fix age and accuracy, refusal reason); `ADVISORY ONLY` above the display-size distance; paused figures marked `STALE <age>`; back and End both confirm |
| F-RTE-06, F-FSH-08 | A share preview before every export: Library, Trip, Mark and Route GPX, Crew shares, backup, diagnostics. Each GPX preview is tested against the real GPX output. Completion copy says `GPX file created` |
| F-RTE-07 | Class L only: the editor's guidance entry names the saved revision and excludes an unsaved draft |
| F-FSH-06 | Replay eyebrow `REPLAY · recorded <date>`; replay marker in the recorded-track colour; ring-based catch symbol |
| F-FSH-07 | `Advice to this mark` saves a one-leg route `To <mark>` in the folder `Advice to marks` and opens Route advice. It needs a current, accurate fix |
| F-CRE-01 to 04 | Crew state line; session panel; category rows named for their action; precision choice with the spot-revealing warning; live marker; incoming boats with age; send by picking a saved item; check-ins from own-ship or a mark, never typed coordinates |
| F-CRE-05 | Crew boats on Chart: current boats as an accent ring with a dot, stale boats as a warning ring. Never animated, never interpolated. A Crew layer row and legend entries |
| F-VOC-01, 02 | One filled action at a time; `Confirm <kind> within <n> s`; `Preview again` once expired. A mic entry in the Chart context bar that only navigates |
| F-DEV-01 to 05 | Garmin ledger and discovery tiers, with each run's observation kept apart from the feature's maturity; a running line during a probe; GPX checklist; recorded-sonar `RECORDED · not live` eyebrow and intensity legend |
| F-OPS-02 | Sync review on Crew listing each failed operation with its reason and `Retry` (requeues from attempt 0). Operations are append-only, so that is the only decision offered |
| F-OPS-03 | Diagnostic export: counts, versions and the pack region only, through the share preview. It is tested against a seeded library with planted positions, names, notes and a token |
| F-MAP-08 | Clearance prefilled from the hull draft; the field takes the user's depth unit and shows the metre equivalent; the clearance used is shown beside the result |
| F-FND-06 | UNDERWAY: 72dp targets, display-size data, a two-row rail, two chart tools, no destructive actions, one line of body text |
| F-PWR-02 | Conserving while the reserve alert is on: map and sheet animation off; crew position every 2 min instead of every 30 s; `POWER MODE` in the status sheet |

## Independent review

A read-only review of the merged diff (`claude/ux-stage1...claude/ux-stage2`) checked the privacy paths and found them clean: every send or share goes through the share preview, and preview and payload come from the same data. Its real findings are fixed in `fc09992` and `1abc582`:

- An incoming boat with no reported age was drawn as fresh.
- Delayed mode published after position was turned off.
- An owner-side revoke went unnoticed.
- A closed socket was silent.
- Requests had no timeout.
- The backup preview withheld tables the file contains.
- A cancelled backup lingered in the cache.
- "shared" and "Saved" overstated what had happened.
- Delayed mode's state line claimed publishing.
- A stale joining leg was shown without `STALE`.
- UNDERWAY hid list subtitles that carry state.

Left as is, and stated here:

- The crew category line names what the user has *allowed* to publish, which is what 07 §3 specifies.
- Received shares show their raw state word.
- Several wiring tests are source assertions that would not catch a correct string in a broken effect. The pure functions behind them have behavioural tests.

## Commands and results

Final gate, run on the Stage 2 tip at load average about 19 to 24 on 8 cores:

| Command | Result |
|---|---|
| `npx tsc --noEmit -p .` | PASS |
| `npx vitest run --maxWorkers=3` | PASS: 68 files, 955 tests |
| `npx expo export --platform android` | PASS: Hermes bundle 4.3 MB. This proves the bundle builds, not that it renders |

At higher load (about 90), the `chartpack` test "installs every member byte-for-byte" fails on its own hard-coded 20 s timeout. It fails the same way on untouched `main`, and passes alone.

New guards were mutation-checked: the guard was removed once, its test failed, and the guard was restored. They are listed in each commit message. Among them: the stale-fix publish guard, the boat-age guard, the stop when position is turned off, the share call only from a preview confirm (GPX and backup), the diagnostic bundle leaking a position, a stale crew boat drawn as current, a sheet opening over a sheet, the clearance unit, and conserve motion.

### Follow-up, 2026-11-26: crew publish cadence

A review found that the 60 s consent re-read handed the session a new consent object each time, and that object restarted the publish timer and sent at once. In conserve mode the position therefore went out every 60 s, not every 2 min. A re-read that changes no field now keeps the held object (`sameConsent` in `src/crew/model.ts`). Tests are in `test/crew-ux.test.ts`. Two mutations each failed their test: keeping the old unconditional `setConsent`, and making `sameConsent` ignore `revoked`. After the fix, `npm run typecheck` passed and `npx vitest run` passed 957 of 957 in 68 files. The real send interval on a device is NOT RUN.

## NOT RUN

- All rendered evidence. In particular: the share preview sheet's layout at 200% font scale; the weather sheet over the map; crew boat symbols against a real chart pack; the Route advice map strip; UNDERWAY sizes; landscape side columns.
- A crew session against a real crew service: only the development fixture's API shape is exercised, through pure functions.
- Garmin discovery against the UHD2 plotter; GPX import on the plotter (Stage 3).
- The share sheet on a device; whether the backup and diagnostic files arrive at a chosen destination.

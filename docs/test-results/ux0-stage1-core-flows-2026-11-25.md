# UX-0 Stage 1 — the three core flows

**Date:** 2026-11-25
**Branch:** `claude/ux-stage1` (base `claude/ux-stage0`)
**Spec:** `docs/ux/02-FEATURE-SET.md` §5 Stage 1; `docs/ux/03-DESIGN-SYSTEM.md`; screen sections in `docs/ux/05-SCREEN-SPECS.md`
**Device evidence:** **NOT RUN.** This host has no `/dev/kvm` and no VT flags, and no S22 was attached. The Stage 1 exit gates are all NOT RUN: hard question H on the S22, the measured chart viewport share, and the six 07 §6 walkthroughs. Every layout figure below is a design target, not a measurement.

## Decisions applied (labelled recommendations from `08-DECISIONS.md`)

| Decision | Option | Effect |
|---|---|---|
| D6 review on relaunch | B | A relaunch goes straight to Chart unless a trip was open (an unended trip is the record). A future motor-session flag forces the review. First run still goes to Chart |
| D9 link-state column | A | Every ledger row shows maturity and a separate link state from `LINK_STATES`. Nothing is `available`; UNSUPPORTED rows are `unsupported`; all others are `not connected` |
| D10 hull and air draft | A | Migration 10 adds nullable `boat_profile.hull_draft_m` and `air_draft_m`, in metres, with CHECK `> 0` and at most 5 m / 30 m (bounds chosen here; the spec gives none). Blank means unknown. Backups round-trip both, and a pre-migration backup restores both as unknown |
| D11 tool column | A, unmeasured | The tool column floats over the map. Today's stacked share was never measured, so the "measure first" step of the recommendation is NOT RUN |
| D16 sprites | B | Circle and line layers only |

## What was built, by feature

| Feature | Result |
|---|---|
| F-FND-03 | Escalation slot with SHARING, LISTENING, PHONE LOW, CHART PROBLEM and ALERT. Status sheet rows PROP STATE, MIC, CHART, ALERTS and CONTROLS. Rows that own a screen open it, and the sheet links to the restart review |
| F-FND-06 | `PLANNING` / `FISHING` density tokens. FISHING turns on during a trip unless `Large targets during trips` is off |
| F-FND-01, F-FND-02 | First run unchanged (Chart, no tour). The review's primary is pinned in the footer. D6 as above |
| F-MAP-01, F-MAP-10 | Pack strip: `NO CHART PACK · plotting sheet only`, `<name> · editions <dates>`, `CHART PROBLEM · <text>`, `OVERZOOM · detail is enlarged, not added` |
| F-MAP-03 | Tool column: 5 tools in PLANNING, 3 in FISHING, 2 in UNDERWAY, with a selected state. Legend tool at the leading bottom corner. User-layer toggles live in screen state only (they reset on leaving Chart) |
| F-MAP-04, F-MAP-07 | One uncapped list, user items first. Measure, rings and enter-a-position sit in the context bar, plus `Add mark at chart centre` |
| F-MAP-06 | Accuracy outline as a geodesic ring, absent when stale or not reported. A stale recenter jumps without animation and says so. Reduced motion is honoured |
| F-MAP-09 | Ring-based catch and no-go symbols, a cased draft line, and a legend sheet with an accessible list by kind |
| F-RTE-01, F-RTE-02 | One primary per editor state, in a fixed footer. `ADVISORY ONLY` at the point of use |
| F-FSH-01, F-FSH-02 | `Mark catch` on Trips and in the Chart context bar through one shared `captureCatch`. The feedback strip has `Add catch details` and `Undo`; undo moves the catch to Recently deleted |
| F-FSH-04, F-FSH-05 | Mark `Show on chart`. Library actions above the list, filters collapsed |
| F-MTR-01 | Two-column ledger. No nested panels on Motor panel, Garmin or Instrument sources |
| F-FND-07, F-OPS-01 | Editable drafts beside backup. In-progress verbs `Exporting…`, `Checking backup…`, `Restoring…`; results announced |
| F-PWR-01, F-PWR-02 | Power sampled app-wide, no longer only while the Boat tab is open. PHONE LOW in the rail |

## Independent review

A read-only review of the merged diff found no correctness bugs in hooks, navigation, the migration or backup. It raised three contract findings:

- Fixed in `fe566a1`: the Trips track caveat was hidden in FISHING.
- Fixed in `fe566a1`: Boat's weather age measured the last attempt, not the data.
- Left as specified: FISHING hides the tools and search buttons (03 §9), so measure and search are reachable during a trip only after switching off large targets.

It also noted that many screen tests are source assertions, which pin wiring but would not catch an action rendered in the wrong state. That limit holds until screens can be rendered.

## Commands and results

| Command | Result |
|---|---|
| `npx tsc --noEmit -p .` | PASS |
| `npx vitest run --maxWorkers=3` (merged tree, load average about 90 on 8 cores) | 810 passed, 4 failed. All four are timeouts in `chartpack`, `gpx` and `libraryCompletion` |
| the same three files with `--maxWorkers=1 --testTimeout=600000` | 62 passed, 1 failed: `chartpack` "installs every member byte-for-byte" hits its own hard-coded 20 s timeout (70 s observed). It fails the same way on untouched `main` on this host (checked in a separate worktree) |
| `npx expo export --platform android` | PASS. This proves the bundle builds, not that it renders |

Each implementer mutation-checked its new guards: the guard was removed once, the test failed, and the guard was restored. They are listed in the commit messages. Among them: the D6 boot rule, the migration CHECK, the dimension bounds, the PowerSampler mount, the nested-panel rule, the overzoom comparison, the accuracy-ring stale guard, context-bar priority, the stale-recenter animation, the clearance glyph, the Library action order, and shared catch capture on Trips.

## NOT RUN

- Every rendered check: the viewport share at 360×780dp, scale bar and compass clearance, the 32dp pack strip with its 48dp hit-slop on Android, FISHING sizes, landscape side columns, 1.4× and 200% font scale, TalkBack order, day and night screenshots.
- Landscape two-column layouts for Trips, Review, Trip, Mark and Library: not built.
- S12 `Opening chart pack…` on Chart: not built. The active pack loads synchronously, so there is no opening phase to observe.

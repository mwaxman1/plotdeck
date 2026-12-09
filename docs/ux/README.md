# PlotDeck UX, frontend-experience and feature-set specification

Written against commit `aabbe4b` on branch `docs-ux-v1`. Eleven documents. No application code,
configuration, test or asset was changed to produce them.

## The one-line honest position

This is a specification read from the code and checked by `grep` and `wc`; nothing in it has been
rendered on an S22 or an iPhone, so every layout number marked NEW is a target to verify, and the motor
flows describe an interface that may not be built until hardware gates that have not been run are
recorded as passed.

## Reading order

| # | File | What it is |
|---|---|---|
| 1 | `00-CANON.md` | The frozen names, tokens, state codes, feature IDs, rules and bans. Every other file quotes from it |
| 2 | `01-SCREEN-INVENTORY.md` | The 27 route files measured, the 29-screen target, reachability, and 18 gaps with evidence |
| 3 | `02-FEATURE-SET.md` | 68 features with requirement IDs, readiness and evidence, data and permission needs, safety class and staging |
| 4 | `03-DESIGN-SYSTEM.md` | Colour, type, spacing, the chart viewport budget, components, the status rail, map symbols, motion, accessibility, density modes |
| 5 | `04-EXPERIENCE-MODEL.md` | Who holds the phone, the four contexts, one fishing day, what may and may not change between contexts, recovery |
| 6 | `05-SCREEN-SPECS.md` | One section per screen: layout at 360dp, landscape, twelve designed states, copy |
| 7 | `06-FLOWS.md` | Nine flows with tap counts, refusals, and abort and undo |
| 8 | `07-STATES-AND-COPY.md` | The state matrix, copy rules, exact strings, number formats, what is never said |
| 9 | `08-DECISIONS.md` | Eighteen owner decisions with options, costs and labelled recommendations; what no document can decide |
| 10 | `09-GATE.md` | The self-gate: commands, their real output, the hard-question map, known gaps |
| 11 | `README.md` | This file |
| — | `12-MAP-DESIGN-REVIEW-2026-12-09.md` | Later addition: a ranked design review of the map built after this set, what was fixed and what is still open |

Read 1 first. After that, 2 and 9 give the fastest picture of where the app stands and what is waiting
on the owner.

## What this set supersedes

- It is the **UX-0** deliverable named in `docs/build/07-visual-and-ux-quality.md` §7 and supersedes that stage as the thing to be produced.
- It does **not** supersede `docs/build/07` §§2–6, which remain the experience contract; it amends them in two places, both stated with reasons in `00-CANON.md` §1.
- It does not touch `docs/build/01`, `02`, `03` or `13`, which own requirements, the data model, the protocol and the motor program.
- It replaces nothing in `docs/test-results/`. No report there is amended, and nothing here is evidence that a gate passed.

## How to use it

Stage 0 in `02-FEATURE-SET.md` §5 lists five truth repairs that need no design work beyond what is
written here. Decision D1 in `08-DECISIONS.md` comes first among them.

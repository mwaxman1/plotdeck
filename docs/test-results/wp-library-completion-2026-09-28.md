# Fishing library completion (plan slice 8) — 2026-09-28

Branch `slice8-library` from `main` 8cfd719 (includes slice 7 routes and slice 6 chart
controls). No motor code is touched. Search, display simplification and replay read local
SQLite only and do not reach motor authority.

## Features

| Feature | Where | Tests | Status |
|---|---|---|---|
| Search marks and catches by text (name/species, notes, tags, bait, technique), a date range (typed `YYYY-MM-DD` local days, both inclusive) and one whole tag. Ranking: exact name/species match, then prefix, then any other match; ties newest first, then id. An impossible date or a From after To shows a notice and lists nothing; an empty result says which query and filters matched nothing | `src/db/library.ts` `searchSql`, `marks.list(query, filter)`, `catches.list(filter)`, `dayRange`; `app/(tabs)/library.tsx` From/To/Tag fields on the Marks and Catches tabs | `libraryCompletion.test.ts` › search over real SQLite (5 tests) | IMPLEMENTED / FIXTURE-TESTED |
| Search indexes and catch tags: migration 6 adds `catches.tags` (default `''`, editable on the catch screen), `catches_captured (captured_at)` and `marks_when (COALESCE(observed_at, created_at))`. Text search uses `LIKE '%…%'`, which no index serves; the date range is the indexed part | `src/db/migrations.ts`; `app/catch/[id].tsx` Tags field | `EXPLAIN QUERY PLAN` names both indexes; a real v5 file upgrades with catches and fixes intact | IMPLEMENTED / FIXTURE-TESTED |
| Raw fixes kept apart from display: `track_points` is append-only in the schema (migration 6 `BEFORE UPDATE`/`BEFORE DELETE` triggers). Simplification is computed at render time and returns new arrays | `src/db/migrations.ts`; `src/trackDisplay.ts` | 5,000-fix synthetic track stored in a real SQLite file, then simplified, replayed at 1,000+ clock positions and passed through `chartFeatures`. Stored rows (`hex()` of every coordinate) and the file's SHA-256 match the values from before. Raw `UPDATE`/`DELETE` on `track_points` is rejected | IMPLEMENTED / FIXTURE-TESTED |
| Large-track point budget: a track is split at recording gaps (> 60 s between fixes, never joined across), and each run is decimated evenly in proportion to its share of fixes. First and last fix of each run are kept. Total ≤ max(2,000, 2 × runs). The chart tab's live track now draws through this path too | `src/trackDisplay.ts` `trackRuns`, `decimate`, `displayTrack`; `src/chartData.ts` | 30,000 fixes (a day at 1 Hz) with 4 gaps → 5 lines ≤ 2,000 vertices, every vertex a stored fix of its own run; `chartFeatures` coordinate count ≤ budget; many-short-runs bound | IMPLEMENTED / FIXTURE-TESTED (budget math only, not real rendering) |
| Offline trip replay: new root-stack screen reached from the trip screen ("Replay trip"). It draws the stored track (display subset) on the blank sheet or the active offline pack, with no network. The replay clock (10×/60×/300×, play/pause, previous/next stored fix) is shown alongside the recorded time and position of the fix it shows and that fix's age. The marker is always the last stored fix at or before the clock, never a point between fixes. Inside a gap a notice gives the gap's start and end times. Catches appear at their recorded capture time | `app/replay/[id].tsx`, `app/trip/[id].tsx`, `app/_layout.tsx`; `src/trackDisplay.ts` `replayFrame` | before-first → none; between fixes → earlier stored fix (same object); inside a gap → gap labelled; after end → last fix | IMPLEMENTED / FIXTURE-TESTED; screen NOT RUN on a device |
| Capture time/position immutable after creation: already enforced since migration 3 (`catches_capture_immutable` trigger), and the catch screen shows time/position as read-only rows. This slice adds tests that a raw `UPDATE` of `captured_at` or `lat` is rejected and that editing details or tags leaves capture data unchanged | `src/db/migrations.ts` (unchanged), `app/catch/[id].tsx` | `libraryCompletion.test.ts` catches test; existing `library.test.ts` | IMPLEMENTED / FIXTURE-TESTED |
| Tabs | unchanged; `test/routes.test.ts` five-tab pin passes | — | — |

## Commands and results

Run on the dev box (Linux), with `node_modules` symlinked from the main checkout at the
same lockfile.

- `npm run typecheck` → exit 0.
- `npm test` → 31 files, **372 passed** (360 before, plus 12 in the new
  `apps/mobile/test/libraryCompletion.test.ts`).

### Mutation check

Each guard was removed or inverted in turn, then `libraryCompletion.test.ts` and
`library.test.ts` were re-run. **22/22 mutants killed:**

- schema guards: `track_points` no-update and no-delete triggers; both time indexes; the
  capture-immutability trigger
- search: whole-tag match; exact-over-prefix rank; prefix-over-contains rank; newest-first
  tie break; the From filter; tags kept when omitted from `updateDetails`
- `dayRange`: rollover rejection; From ≤ To check
- display: `decimate` budget; `decimate` returning a copy; gap split; per-run budget share;
  chart tab using the display track
- replay: no look-ahead to the next fix; gap label
- read path rewriting fixes, run twice: once with the triggers in place, and once with the
  no-update trigger removed so that the byte-for-byte check alone catches it

## NOT RUN

- Android/iOS build and APK hash: NOT RUN (no emulator on this box, memory limited).
- Device search (Marks/Catches filters, date entry, empty states): NOT RUN. This stays a
  checklist gate.
- Device replay: map rendering, clock playback, gap notice, and airplane-mode check that no
  network is used: NOT RUN. This stays a checklist gate.
- Real rendering time of a long track on the S22: NOT RUN. Only the point-budget math is
  tested.

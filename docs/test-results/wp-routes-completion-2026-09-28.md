# Route building completion (plan slice 7) — 2026-09-28

Branch `slice7-routes` from `main` 6f87f5f (includes slice 6 chart controls and slice 5
chart-pack delivery). No motor code is touched. Route editing, duplication, folders/tags
and screening do not reach motor authority, and nothing here can arm a route.

## Features

| Feature | Where | Status |
|---|---|---|
| Insert a waypoint on a leg (typed coordinate or next chart tap), undoable | `src/routeDraft.ts` `insertOnLeg`; `app/route/[id].tsx` per-point "Insert point on leg N"; `app/(tabs)/chart.tsx` one-shot `insertAt` param | IMPLEMENTED / FIXTURE-TESTED |
| Duplicate route → new draft with the points shown in the editor (unsaved draft, else latest revision), same folder/tags; saving it creates revision 1 of the new route | `src/db/library.ts` `routes.duplicate`; editor "Duplicate route" | IMPLEMENTED / FIXTURE-TESTED |
| Route folders and tags: additive migration 5 (`routes.folder`, `routes.tags`, index). Kept on the route row, not the revision, so revisions stay immutable | `src/db/migrations.ts`; `routes.organize`/`folders`/`list(query, folder)`; editor Folder/Tags fields; Library › Routes folder filter (All / each folder / No folder); search matches folder and tags | IMPLEMENTED / FIXTURE-TESTED |
| Corridor screening labels: status `cannot-assess` renamed `unchecked`. `screenRoute` reports every leg `unchecked` with the reason when no pack is active, the pack has a datum problem or the sounding datum is unknown. Inside a usable pack, each leg is still `unchecked` wherever any sample point is outside coverage or lacks a matching datum or survey quality (existing `checkLeg` rule). `clear` is only returned with no reasons. The caveat now starts "Advisory screening only." | `src/chart/corridor.ts`; `app/chart/clearance.tsx` (now reachable from the route editor and runs without a pack, showing unchecked legs) | IMPLEMENTED / FIXTURE-TESTED |
| Tabs | unchanged: `test/routes.test.ts` five-tab pin passes | — |

## Commands and results

Run on the dev box (Linux), with `node_modules` symlinked from the main checkout at the
same lockfile.

- `npm run typecheck` → exit 0.
- `npm test` → 30 files, **360 passed** on two full runs. On one other run, 2 tests in
  `test/chartpack.test.ts › .plotpack archive install` failed with the 5 s vitest timeout.
  Those tests shell out to `tools/chartpack/archive.py`, and the box was under load from
  other sessions (load average ~7). Run on their own, the file passed 40/40 once and timed
  out 1–2 archive tests on other attempts. They don't touch code changed here. CI is the
  gate for them.
- New file `apps/mobile/test/routeCompletion.test.ts` (16 tests):
  - migration from a real v4 SQLite file up to v5 keeps the existing route and revision,
    defaults folder/tags to `''`, and the revision still rejects `UPDATE`
  - folder filter, "no folder" filter, tag search
  - duplicate: new draft, original revisions unchanged, copies the unsaved draft when one exists
  - saved revision is unchanged while the draft is edited; raw `DELETE` is rejected
  - insertion on the first leg and the last leg; nonexistent legs; a point within 1 m of
    either end of the leg; invalid coordinates; the 100-point cap (refused at 100, accepted
    at 99 → 100); undo
  - screening: no pack, datum problem, unknown reference or missing reference → every leg
    `unchecked` with the reason, and no findings
- Existing `chartpack.test.ts` "a leg leaving coverage is never reported clear" now
  expects `unchecked` (real US5NC2MU cell).

### Mutation check

Each guard was removed or inverted in turn, and the four affected test files were re-run
(archive tests excluded). **14/14 mutants killed:** leg-exists guard, 100-point cap,
coincident check, invalid-coordinate check, insert position (`leg + 1` → `leg`),
`screenRoute` unchecked → `clear`, `screenRoute` ignoring the datum problem, `checkLeg`
ignoring reasons for its status, migration 5 folder column, revision no-delete trigger,
folder filter, tag search, duplicate copying the draft, duplicate copying the folder.

## NOT RUN

- Android/iOS build and APK hash: NOT RUN (no emulator on this box, memory limited).
- Device route editing (checklist item 3: build a route with 3+ waypoints, revise it and
  reverse it on the phone), insert-by-chart-tap, duplicate, folder filter: NOT RUN.
  This stays a checklist gate.
- Corridor screening against a real installed pack on the device: NOT RUN (fixture index only).

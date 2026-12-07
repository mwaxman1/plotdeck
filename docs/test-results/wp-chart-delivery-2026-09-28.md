# Chart-pack delivery (plan slice 5) — 2026-09-28

Branch `slice5-pack2` from `main` ada78c9. Node v22.23.3, Python 3.11.15
(`~/.hermes/cache/chartpack-venv`). Linux workstation, no device.

## Scope

- **Archive format** (`tools/chartpack/archive.py`): `<id>-<version>.plotpack` is a plain ZIP.
  Every member is STORED (no compression), there is no ZIP64, `manifest.json` comes first and
  the manifest's `files` follow in sorted order. Each member has a fixed 1980-01-01 timestamp
  and mode 0644. Stored members let the phone read each file by byte range and hash it without
  an inflater (the app has none, and adding one was not needed). Any unzip tool opens it.
  Ceiling: 4 GiB and 65535 members, both above the pack budget. `build` writes a sidecar
  `<archive>.json` with sha256, size, id, version and member count, because the archive cannot
  carry its own hash. `pipeline.py` now ends with an `archive` stage after verify PASS.
- **Archive verify** (`archive.py verify`) checks the archive without extracting anything:
  complete ZIP; `manifest.json` first; supported schemaVersion; name equal to
  `<id>-<version>.plotpack`; `verify.py` PASS recorded; exactly the manifest's files as STORED
  members with matching size and sha256. Each refusal has its own message: truncated, corrupt
  member (CRC), sha256 mismatch, missing/unlisted/compressed member, wrong version, unsupported
  schema, unverified pack.
- **On-device install** (`src/chart/archive.ts`, `installer.ts`, `expoPack.ts`,
  `app/chart/packs.tsx`):
  1. "Install .plotpack file" opens the document picker (`File.pickFileAsync`).
  2. The picked file is copied into app storage (`chartpacks-incoming/`), because a
     `content://` grant may not survive a restart and resume needs the file.
  3. The central directory is read and checked against the embedded manifest before anything
     is staged: missing, unlisted, compressed or wrong-size members, a truncated file and
     ZIP64 are refused with `ArchiveError`.
  4. Members are copied by byte range into the install's own staging dir.
  5. Every staged file's size and sha256 is checked against the manifest, then the feature
     index is probed.
  6. The pack becomes `ready`. Activation swaps the active row in one SQLite transaction,
     guarded by `CHECK (active = 0 OR state = 'ready')` and the one-active unique index.
  7. The previous pack stays installed as last-known-good.

  A failed install reports a `FailureClass` (`unverified | missing | size | sha256 | archive |
  probe | io`) plus the message. It then removes its staging dir and leaves the active pack
  untouched.
- **Interruption**: the active pointer is never touched while an install runs. On the next
  launch, `recoverInterrupted` (run when `packStore()` is first used) turns `downloading` into
  `paused` (resumable from the copied archive) and `verifying` into `failed`. Neither state can
  be activated.
- **Rollback**: `PackStore.rollback` re-activates last-known-good through the same guarded
  swap. It needs trip confirmation and returns `none` when there is nothing to roll back to.
  The pack it replaces stays ready and becomes the next rollback target. The UI checks that the
  target's files are present first.
- **Active-pack panel** (Chart packs screen): id and version, coverage summary (cells, bands,
  bounding box from the manifest), editions, datum, file count and size, install and
  activation times, the file it was installed from, and the build/retrieval times. With no
  active pack it shows a no-pack notice.
- **Datum guard**: `datumProblem(manifest)` returns a reason when the horizontal datum is not
  WGS 84, depth units are not metres, or the sounding datum is unknown. The Chart packs screen
  shows the reason, and the clearance screen disables its route check with the reason.
  (Corridor screening runs only from that screen today.)

## Commands and results

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | 327/327 in 28 files (main ada78c9: 312; +15 in `chartpack.test.ts`, now 40) |
| `~/.hermes/cache/chartpack-venv/bin/python -m unittest discover -s tools/chartpack/tests -p 'test_*.py'` | 28/28 OK (was 17; +11 `Archive`) |
| `~/.hermes/cache/chartpack-venv/bin/python tools/chartpack/verify.py chartpacks/obx-ne-nc` | PASS 7/7 (manifest schema, file hashes, style references, no thinning, region edges, index search, size budget); 2.6 s, 72 MB RSS |
| `… tools/chartpack/archive.py build chartpacks/obx-ne-nc` | `chartpacks/.build/obx-ne-nc/obx-ne-nc-20260925-ef9f9cdd.plotpack`, 4469 members |
| `… tools/chartpack/archive.py verify chartpacks/.build/obx-ne-nc/obx-ne-nc-20260925-ef9f9cdd.plotpack` | PASS |
| `sha256sum` / `stat -c %s` of the archive | `50a401aa79513b30e1150b65cccb15e5ba8c386e86b4a874fb475a8b66c1f3c4`, 210561775 bytes |
| second `archive.py build … --out /tmp/…` | same sha256 (deterministic) |
| one-off vitest (not committed): `openArchive` + `runInstall` on the real archive into `/tmp`, node-crypto hashing of staged files, index probe "Oregon Inlet" | `ready` |

Real pack (manifest values): OBX / NE North Carolina, version `20260925-ef9f9cdd`,
196 NOAA ENC cells (1 general, 4 coastal, 25 approach, 166 harbour), bounds
33.60°N–38.40°N, 76.80°W–72.00°W, region 34.8–36.3°N, 76.8–75.3°W, issue dates
2024-11-08 – 2026-09-21. Horizontal datum WGS 84; soundings MLLW; metres. 4468 files,
209220675 bytes. `datumProblem` = none.

**Rebuild: NOT RUN.** This worktree has no `chartpacks/.build/obx-ne-nc/source` (the archived
NOAA downloads), so `pipeline.py --offline` cannot run. A fresh download plus GDAL extract was
not attempted: the machine had about 5 GB free with swap full, and the previous attempt at this
slice was OOM-killed. The archive was built from the existing pack
(`generatedAt 2026-09-26T01:38:41Z`), which `verify.py` passes today.

## Mutation checks (each guard removed → tests fail, then restored)

| Guard | Mutation | Result |
|---|---|---|
| App integrity gate (`installer.ts` sha256 compare) | `if (false)` | 3 failed |
| Atomic swap (`packStore.activate` transaction) | body run without `db.transaction` | 2 failed (failed activation left no active pack) |
| Interruption recovery (`recoverInterrupted` downloading → paused) | statement removed | 2 failed |
| Archive missing member (`archive.ts`) | check disabled | 1 failed |
| Archive truncation (`archive.ts` EOCD) | check disabled | 1 failed |
| Datum guard (`datumProblem` horizontal) | check disabled | 1 failed |
| Rollback | always `none` | 1 failed |
| Python sha256 gate / missing member / version name / stored-only (`archive.py`) | each disabled | 1 failed each |

## Tests added

- `tools/chartpack/tests/test_chartpack.py` `Archive`: intact archive and sidecar hash/size,
  deterministic build, schema version equal to `pack.py`, truncated, content differing from the
  manifest (valid CRC), flipped byte (CRC), missing + unlisted member, wrong version, unsupported
  schema, compressed member, unverified pack.
- `apps/mobile/test/chartpack.test.ts`: fixture archives are built at test time by the real
  `archive.py` (plain `python3`, stdlib only) from the committed US5NC2MU index and the real OBX
  manifest metadata; no binary fixture was added. Cases: byte-exact install, corrupt hash, missing
  member, truncated, size mismatch, interrupted mid-copy (the process "dies" with half the index
  on disk; a second connection to the same DB file recovers, the previous pack stays active, the
  half pack cannot be activated, resume completes verified), interrupted during verification,
  rollback both ways plus trip confirmation, no-pack, region edge (US5NC2MU west edge covered at
  −75.599, uncovered at −75.601, and a leg leaving coverage is `cannot-assess`), coverage summary
  from the real manifest, datum mismatch (NAD 27, feet, unknown sounding datum).
- The test staging dir is now cleared after each test. Leftover dirs from earlier tests with
  the same install id were being taken for a resumed copy.

## NOT RUN

- Android emulator walkthrough (pick → install → verify → activate → rollback). No emulator was
  running, and a release build plus emulator did not fit in the free memory. The native paths
  (`File.pickFileAsync`, the copy into app storage, `FileHandle` range reads/writes, the pure-JS
  sha256 on a 210 MB pack) are therefore not exercised on Android.
- S22 install (device checklist): airplane-mode `.plotpack` install, render, object inspect,
  rollback, and a kill mid-copy followed by relaunch.
- iPhone install: same checklist; needs an iOS build.
- Fresh NOAA rebuild of the pack (see above).

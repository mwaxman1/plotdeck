import type { SqlDb } from '../db/driver';
import { parseManifest, type ChartManifest } from './manifest';

export const PACK_STATES = ['queued', 'downloading', 'paused', 'verifying', 'ready', 'failed', 'obsolete'] as const;
export type PackState = (typeof PACK_STATES)[number];

export interface PackRow {
  readonly id: string;
  readonly regionId: string;
  readonly version: string;
  readonly state: PackState;
  readonly active: boolean;
  readonly dir: string;
  readonly source: string;
  readonly manifest: ChartManifest;
  readonly doneFiles: number;
  readonly totalFiles: number;
  readonly error: string | null;
  readonly createdAt: string;
  readonly activatedAt: string | null;
}

export type ActivateResult = { readonly kind: 'active' } | { readonly kind: 'needs-confirm'; readonly reason: string };

function rowFrom(r: Record<string, unknown>): PackRow {
  const parsed = parseManifest(JSON.parse(String(r['manifest_json'])));
  if (!parsed.ok) throw new Error(`stored manifest invalid: ${parsed.errors.join('; ')}`);
  return {
    id: String(r['id']),
    regionId: String(r['region_id']),
    version: String(r['version']),
    state: String(r['state']) as PackState,
    active: r['active'] === 1,
    dir: String(r['dir']),
    source: String(r['source']),
    manifest: parsed.manifest,
    doneFiles: Number(r['done_files']),
    totalFiles: Number(r['total_files']),
    error: r['error'] === null ? null : String(r['error']),
    createdAt: String(r['created_at']),
    activatedAt: r['activated_at'] === null ? null : String(r['activated_at']),
  };
}

/** Chart pack rows. State rules are enforced by migration 4's triggers, not here. */
export function createPackStore(db: SqlDb, now: () => string = () => new Date().toISOString()) {
  const get = (id: string): PackRow | undefined => {
    const r = db.get(`SELECT * FROM chart_packs WHERE id = ?`, [id]);
    return r === undefined ? undefined : rowFrom(r);
  };
  const store = {
    get,
    create(p: { id: string; manifest: ChartManifest; dir: string; source: string }): PackRow {
      db.run(
        `INSERT INTO chart_packs (id, region_id, version, state, dir, source, manifest_json, total_files, created_at, updated_at)
         VALUES (?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?)`,
        [p.id, p.manifest.id, p.manifest.version, p.dir, p.source, JSON.stringify(p.manifest), p.manifest.files.length, now(), now()],
      );
      return get(p.id)!;
    },
    setState(id: string, state: PackState, error: string | null = null): void {
      db.run(`UPDATE chart_packs SET state = ?, error = ?, updated_at = ? WHERE id = ?`, [state, error, now(), id]);
    },
    setProgress(id: string, doneFiles: number): void {
      db.run(`UPDATE chart_packs SET done_files = ?, updated_at = ? WHERE id = ?`, [doneFiles, now(), id]);
    },
    active(): PackRow | undefined {
      const r = db.get(`SELECT * FROM chart_packs WHERE active = 1`);
      return r === undefined ? undefined : rowFrom(r);
    },
    /** Most recently activated ready pack that is not active: what a failed update falls back to. */
    lastKnownGood(): PackRow | undefined {
      const r = db.get(`SELECT * FROM chart_packs WHERE state = 'ready' AND active = 0 AND activated_at IS NOT NULL ORDER BY activated_at DESC LIMIT 1`);
      return r === undefined ? undefined : rowFrom(r);
    },
    list(): readonly PackRow[] {
      return db.all(`SELECT * FROM chart_packs ORDER BY created_at DESC`).map(rowFrom);
    },
    /**
     * Make a verified pack the active one. With a trip underway the operator must confirm:
     * the pack under an active trip's review is never swapped silently. The previous active
     * pack becomes last-known-good; older inactive ready packs become obsolete.
     */
    activate(id: string, opts: { tripActive: boolean; confirmed: boolean }): ActivateResult {
      if (opts.tripActive && !opts.confirmed) {
        return { kind: 'needs-confirm', reason: 'A trip is active. Switching chart packs changes the chart under its review.' };
      }
      db.transaction(() => {
        const previous = db.get(`SELECT id FROM chart_packs WHERE active = 1`);
        db.run(`UPDATE chart_packs SET active = 0, updated_at = ? WHERE active = 1`, [now()]);
        db.run(
          `UPDATE chart_packs SET state = 'obsolete', updated_at = ?
           WHERE state = 'ready' AND active = 0 AND id <> ? AND id IS NOT ?`,
          [now(), id, previous === undefined ? null : String(previous['id'])],
        );
        db.run(`UPDATE chart_packs SET active = 1, activated_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id]);
      });
      return { kind: 'active' };
    },
    /**
     * Restore the last-known-good pack. The pack being replaced stays ready, so it becomes the
     * next rollback target. `none` when there is nothing to roll back to.
     */
    rollback(opts: { tripActive: boolean; confirmed: boolean }): ActivateResult | { readonly kind: 'none' } {
      const previous = store.lastKnownGood();
      return previous === undefined ? { kind: 'none' } : store.activate(previous.id, opts);
    },
    /** A crash mid-install leaves a row mid-flight: copying can resume, verification cannot. */
    recoverInterrupted(): void {
      db.transaction(() => {
        db.run(`UPDATE chart_packs SET state = 'paused', updated_at = ? WHERE state = 'downloading'`, [now()]);
        db.run(`UPDATE chart_packs SET state = 'failed', error = 'interrupted during verification', updated_at = ? WHERE state = 'verifying'`, [now()]);
      });
    },
  };
  return store;
}

export type PackStore = ReturnType<typeof createPackStore>;

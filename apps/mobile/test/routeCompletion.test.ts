import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { screenRoute } from '../src/chart/corridor';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { createLibrary } from '../src/db/library';
import { MIGRATIONS, migrate } from '../src/db/migrations';
import { edit, insertOnLeg, insertPoint, MAX_ROUTE_POINTS, newPoint, startDraft, undo, validateRoute, type Points } from '../src/routeDraft';

const dir = join(tmpdir(), `plotdeck-routes-completion-${process.pid}`);
mkdirSync(dir, { recursive: true });
const open: SqlDb[] = [];
const freshPath = () => join(dir, `r-${Math.random().toString(36).slice(2)}.db`);
function openAt(path: string, migrations = MIGRATIONS): SqlDb {
  const db = openBetterSqlite(path);
  migrate(db, migrations);
  open.push(db);
  return db;
}
afterEach(() => {
  while (open.length > 0) open.pop()?.close();
});

function route(n: number): Points {
  let p: Points = [];
  for (let i = 0; i < n; i++) p = insertPoint(p, newPoint(p, { lat: 41 + i / 60, lon: -70 }));
  return p;
}

describe('insert a waypoint on a leg', () => {
  const pts = route(3);

  it('first leg: lands between points 1 and 2', () => {
    const r = insertOnLeg(pts, 0, { lat: 41.008, lon: -70.01 });
    if (!r.ok) throw new Error(r.error);
    expect(r.points.map((p) => p.lat)).toEqual([41, 41.008, 41 + 1 / 60, 41 + 2 / 60]);
    expect(r.points[1]?.name).toBe('WP4');
    expect(pts).toHaveLength(3);
  });

  it('last leg: lands before the final point, never after it', () => {
    const r = insertOnLeg(pts, 1, { lat: 41.025, lon: -70.01 });
    if (!r.ok) throw new Error(r.error);
    expect(r.points).toHaveLength(4);
    expect(r.points[2]?.lat).toBe(41.025);
    expect(r.points[3]).toBe(pts[2]);
  });

  it('rejects a leg that does not exist', () => {
    expect(insertOnLeg(pts, -1, { lat: 41, lon: -70.1 }).ok).toBe(false);
    expect(insertOnLeg(pts, 2, { lat: 41, lon: -70.1 }).ok).toBe(false);
    expect(insertOnLeg(route(1), 0, { lat: 41, lon: -70.1 }).ok).toBe(false);
  });

  it('rejects a point coincident with either end of the leg (zero-length leg)', () => {
    const a = insertOnLeg(pts, 0, { lat: 41, lon: -70 });
    const b = insertOnLeg(pts, 0, { lat: 41 + 1 / 60, lon: -70.000001 });
    expect(a.ok || b.ok).toBe(false);
    if (!a.ok) expect(a.error).toMatch(/1 m/);
  });

  it('rejects an invalid coordinate', () => {
    expect(insertOnLeg(pts, 0, { lat: 91, lon: -70 }).ok).toBe(false);
  });

  it('refuses to go past the 100-point cap', () => {
    const full = route(MAX_ROUTE_POINTS);
    const r = insertOnLeg(full, 5, { lat: 41.07, lon: -70.01 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/100/);
    const almost = insertOnLeg(route(MAX_ROUTE_POINTS - 1), 5, { lat: 41.09, lon: -70.01 });
    expect(almost.ok && validateRoute(almost.points)).toEqual([]);
  });

  it('is undoable like any other edit', () => {
    const r = insertOnLeg(pts, 0, { lat: 41.008, lon: -70.01 });
    if (!r.ok) throw new Error(r.error);
    expect(undo(edit(startDraft(pts), r.points)).present).toBe(pts);
  });
});

describe('folders and tags migration (real file, up from the current schema)', () => {
  it('upgrades a v4 database in place, keeps routes and revisions, and revisions stay immutable', () => {
    const path = freshPath();
    const v4 = MIGRATIONS.filter((m) => m.version <= 4);
    const old = openAt(path, v4);
    expect(old.getVersion()).toBe(4);
    const lib4 = createLibrary(old);
    const id = lib4.routes.create('Reef');
    const rev = lib4.routes.commit(id, 'Reef', route(3));
    old.close();
    open.pop();

    const db = openAt(path);
    expect(db.getVersion()).toBe(MIGRATIONS.length);
    const lib = createLibrary(db);
    expect(lib.routes.latest(id)).toEqual(rev);
    expect(lib.routes.list()[0]).toMatchObject({ id, folder: '', tags: '' });
    expect(() => db.run(`UPDATE route_revisions SET name = 'x' WHERE id = ?`, [rev.id])).toThrow(/immutable/);
  });

  it('files routes into folders, filters by folder and finds them by tag', () => {
    const lib = createLibrary(openAt(freshPath()));
    const a = lib.routes.create('Inlet run');
    const b = lib.routes.create('Offshore');
    lib.routes.organize(a, ' Inshore ', 'flounder, drift');
    lib.routes.organize(b, 'Offshore', 'tuna');
    expect(lib.routes.folders()).toEqual(['Inshore', 'Offshore']);
    expect(lib.routes.list('', 'Inshore').map((r) => r.id)).toEqual([a]);
    expect(lib.routes.list('tuna').map((r) => r.id)).toEqual([b]);
    const c = lib.routes.create('Unfiled');
    expect(lib.routes.list('', '').map((r) => r.id)).toEqual([c]);
    expect(lib.routes.list()).toHaveLength(3);
  });
});

describe('duplicate route', () => {
  it('makes a new draft with copied points; saving it never touches the original revisions', () => {
    const db = openAt(freshPath());
    const lib = createLibrary(db);
    const id = lib.routes.create('Reef');
    const rev = lib.routes.commit(id, 'Reef', route(3));
    lib.routes.organize(id, 'Inshore', 'reef');

    const copy = lib.routes.duplicate(id);
    expect(copy).not.toBe(id);
    expect(lib.routes.latest(copy)).toBeUndefined();
    expect(lib.routes.draft(copy)).toEqual({ name: 'Reef copy', points: rev.points });
    expect(lib.routes.list('', 'Inshore').map((r) => r.id)).toContain(copy);

    const moved = insertOnLeg(rev.points, 0, { lat: 41.008, lon: -70.01 });
    if (!moved.ok) throw new Error(moved.error);
    lib.routes.saveDraft(copy, 'Reef copy', moved.points);
    expect(lib.routes.commit(copy, 'Reef copy', moved.points).revision).toBe(1);
    expect(lib.routes.latest(id)).toEqual(rev);
    expect(lib.routes.revisionCount(id)).toBe(1);
  });

  it('copies the unsaved draft when there is one, and the original draft is left as it was', () => {
    const lib = createLibrary(openAt(freshPath()));
    const id = lib.routes.create('Reef');
    lib.routes.commit(id, 'Reef', route(3));
    lib.routes.saveDraft(id, 'Reef', route(2));
    const copy = lib.routes.duplicate(id);
    expect(lib.routes.draft(copy)?.points).toHaveLength(2);
    expect(lib.routes.draft(id)?.points).toHaveLength(2);
  });
});

describe('saved revision stays immutable while the draft changes', () => {
  it('draft edits never alter the stored revision', () => {
    const db = openAt(freshPath());
    const lib = createLibrary(db);
    const id = lib.routes.create('Reef');
    const rev = lib.routes.commit(id, 'Reef', route(3));
    const moved = insertOnLeg(rev.points, 1, { lat: 41.025, lon: -70.01 });
    if (!moved.ok) throw new Error(moved.error);
    lib.routes.saveDraft(id, 'Reef', moved.points);
    lib.routes.saveDraft(id, 'Reef renamed', moved.points.slice(1));
    expect(lib.routes.latest(id)).toEqual(rev);
    expect(() => db.run(`DELETE FROM route_revisions WHERE id = ?`, [rev.id])).toThrow(/immutable/);
  });
});

describe('corridor screening labels', () => {
  const pts = route(3);
  const ref = { code: 12, name: 'Mean lower low water' };

  it.each([
    ['no active pack', null, null, ref, /no chart pack/],
    ['datum problem', {} as SqlDb, 'The sounding datum is unknown.', ref, /sounding datum is unknown/],
    ['unknown reference datum', {} as SqlDb, null, { code: null, name: 'unknown' }, /datum/],
    ['missing reference datum', {} as SqlDb, null, undefined, /datum/],
  ])('%s: every leg is unchecked with the reason, never clear', (_n, db, blocked, r, reason) => {
    const legs = screenRoute(db, blocked, r, pts, 1.5);
    expect(legs).toHaveLength(2);
    for (const leg of legs) {
      expect(leg.status).toBe('unchecked');
      expect(leg.reasons.join(' ')).toMatch(reason);
      expect(leg.shallow).toEqual([]);
    }
  });
});

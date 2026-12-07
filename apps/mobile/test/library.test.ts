import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { createLibrary, tripEffort, type Trip } from '../src/db/library';
import { migrate } from '../src/db/migrations';
import { insertPoint, newPoint, type Points } from '../src/routeDraft';

const dir = join(tmpdir(), `plotdeck-library-test-${process.pid}`);
mkdirSync(dir, { recursive: true });
const open: SqlDb[] = [];

function freshPath(): string {
  return join(dir, `lib-${Math.random().toString(36).slice(2)}.db`);
}
function openAt(path: string): SqlDb {
  const db = openBetterSqlite(path);
  migrate(db);
  open.push(db);
  return db;
}
afterEach(() => {
  while (open.length > 0) open.pop()?.close();
});

function threePoints(): Points {
  let p: Points = [];
  for (const [lat, lon] of [
    [41.5, -70.6],
    [41.52, -70.55],
    [41.55, -70.5],
  ] as const) {
    p = insertPoint(p, newPoint(p, { lat, lon }));
  }
  return p;
}

describe('routes', () => {
  it('a saved three-point route survives a process restart; the draft is cleared', () => {
    const path = freshPath();
    const db = openAt(path);
    const lib = createLibrary(db);
    const id = lib.routes.create('Reef run');
    lib.routes.saveDraft(id, 'Reef run', threePoints());
    const rev = lib.routes.commit(id, 'Reef run', threePoints());
    expect(rev.revision).toBe(1);
    db.close();
    open.pop();

    const reopened = createLibrary(openAt(path));
    const latest = reopened.routes.latest(id);
    expect(latest?.points.map((p) => [p.name, p.lat, p.lon])).toEqual([
      ['WP1', 41.5, -70.6],
      ['WP2', 41.52, -70.55],
      ['WP3', 41.55, -70.5],
    ]);
    expect(reopened.routes.draft(id)).toBeUndefined();
    expect(reopened.routes.list()).toMatchObject([{ id, name: 'Reef run', revision: 1, pointCount: 3, hasDraft: false }]);
  });

  it('an unsaved draft survives a restart too (no lost route work)', () => {
    const path = freshPath();
    const lib = createLibrary(openAt(path));
    const id = lib.routes.create('Draft only');
    lib.routes.saveDraft(id, 'Draft only', threePoints().slice(0, 2));
    open.pop()?.close();
    const reopened = createLibrary(openAt(path));
    expect(reopened.routes.draft(id)?.points).toHaveLength(2);
    expect(reopened.routes.list()).toMatchObject([{ revision: null, pointCount: 2, hasDraft: true }]);
  });

  it('a draft edited back to the latest revision is not kept as unsaved work', () => {
    const lib = createLibrary(openAt(freshPath()));
    const id = lib.routes.create('R');
    const pts = threePoints();
    lib.routes.commit(id, 'R', pts);
    lib.routes.saveDraft(id, 'R', [...pts, { ...pts[0]!, id: 'x', lat: 42 }]);
    expect(lib.routes.draft(id)?.points).toHaveLength(4);
    lib.routes.saveDraft(id, 'R', pts); // e.g. undo back to the saved state
    expect(lib.routes.draft(id)).toBeUndefined();
    lib.routes.saveDraft(id, 'R renamed', pts); // a rename alone is a change
    expect(lib.routes.draft(id)?.name).toBe('R renamed');
  });

  it('saved revisions are immutable, even to raw SQL', () => {
    const db = openAt(freshPath());
    const lib = createLibrary(db);
    const id = lib.routes.create('R');
    const first = lib.routes.commit(id, 'R', threePoints());
    const second = lib.routes.commit(id, 'R renamed', threePoints().slice(1));
    expect(second.revision).toBe(2);
    expect(lib.routes.latest(id)?.points).toHaveLength(2);
    expect(lib.routes.revisionCount(id)).toBe(2);
    expect(() => db.run(`UPDATE route_revisions SET name = 'x' WHERE id = ?`, [first.id])).toThrow(/immutable/);
    expect(() => db.run(`DELETE FROM route_revisions WHERE id = ?`, [first.id])).toThrow(/immutable/);
  });

  it('an invalid route stays a draft: no revision is written', () => {
    const lib = createLibrary(openAt(freshPath()));
    const id = lib.routes.create('Bad');
    const pts = threePoints();
    lib.routes.saveDraft(id, 'Bad', [pts[0]!, { ...pts[0]!, id: 'dup' }]);
    expect(() => lib.routes.commit(id, 'Bad', [pts[0]!, { ...pts[0]!, id: 'dup' }])).toThrow(/zero-length/);
    expect(() => lib.routes.commit(id, 'Bad', [])).toThrow(/at least one/);
    expect(() => lib.routes.commit(id, '  ', pts)).toThrow(/name/);
    expect(lib.routes.latest(id)).toBeUndefined();
    expect(lib.routes.draft(id)?.points).toHaveLength(2);
  });

  it('allLatest returns only the newest revision of live routes', () => {
    const lib = createLibrary(openAt(freshPath()));
    const a = lib.routes.create('A');
    lib.routes.commit(a, 'A', threePoints());
    lib.routes.commit(a, 'A', threePoints().slice(0, 2));
    const b = lib.routes.create('B');
    lib.routes.commit(b, 'B', threePoints());
    lib.routes.remove(b);
    expect(lib.routes.allLatest().map((r) => [r.name, r.revision, r.points.length])).toEqual([['A', 2, 2]]);
  });
});

describe('trips, catches and tracks', () => {
  it('allows one active trip at a time (schema-enforced)', () => {
    const lib = createLibrary(openAt(freshPath()));
    const first = lib.trips.start({ name: 'Morning' });
    expect(() => lib.trips.start({ name: 'Second' })).toThrow();
    expect(() => lib.trips.remove(first)).toThrow(); // active trips cannot be deleted
    lib.trips.end(first);
    expect(lib.trips.active()).toBeUndefined();
    const next = lib.trips.start({ name: 'Afternoon' });
    expect(lib.trips.active()?.id).toBe(next);
  });

  it('binds capture time and position to the request; later edits cannot move them', () => {
    const db = openAt(freshPath());
    const lib = createLibrary(db);
    const trip = lib.trips.start({ name: 'T' });
    const fix = { lat: 41.5, lon: -70.6, accuracyM: 4, observedAt: '2026-09-24T12:00:00.000Z' };
    const id = lib.catches.record({ tripId: trip, capturedAt: '2026-09-24T12:00:01.000Z', fix });
    lib.catches.updateDetails(id, {
      species: 'Striped bass',
      count: 2,
      length: 28,
      lengthUnit: 'in',
      kept: false,
      bait: 'eel',
      technique: 'drift',
      notes: '',
    });
    const c = lib.catches.get(id);
    expect(c).toMatchObject({ capturedAt: '2026-09-24T12:00:01.000Z', position: fix, species: 'Striped bass', count: 2, kept: false });
    for (const [column, value] of [
      ['trip_id', null],
      ['captured_at', 'x'],
      ['lat', 0],
      ['lon', 0],
      ['accuracy_m', 1],
      ['position_at', 'x'],
    ] as const) {
      expect(() => db.run(`UPDATE catches SET ${column} = ? WHERE id = ?`, [value, id]), column).toThrow(/immutable/);
    }
  });

  it('records a catch with no fix as unknown position, never a guess', () => {
    const lib = createLibrary(openAt(freshPath()));
    const id = lib.catches.record({ tripId: null, fix: null });
    expect(lib.catches.get(id)?.position).toBeNull();
  });

  it('rejects a catch pointing at a trip that does not exist (foreign keys on)', () => {
    const lib = createLibrary(openAt(freshPath()));
    expect(() => lib.catches.record({ tripId: 'nope', fix: null })).toThrow();
  });

  it('stores track points in time order per trip', () => {
    const lib = createLibrary(openAt(freshPath()));
    const trip = lib.trips.start({ name: 'T' });
    const p = (t: string, lat: number) => ({ t, lat, lon: -70, accuracyM: 5, speedMps: null, courseDeg: null });
    lib.tracks.append(trip, p('2026-09-24T12:00:10.000Z', 41.2));
    lib.tracks.append(trip, p('2026-09-24T12:00:00.000Z', 41.1));
    expect(lib.tracks.points(trip).map((x) => x.lat)).toEqual([41.1, 41.2]);
  });
});

describe('recoverable deletion and search', () => {
  it('tombstones and restores marks, routes and catches', () => {
    const lib = createLibrary(openAt(freshPath()));
    const mark = lib.marks.add({ name: 'Ledge', kind: 'structure', source: 'entered', position: { lat: 41, lon: -70 } });
    const route = lib.routes.create('R');
    const c = lib.catches.record({ tripId: null, fix: null });
    lib.marks.remove(mark);
    lib.routes.remove(route);
    lib.catches.remove(c);
    expect(lib.marks.list()).toEqual([]);
    expect(lib.routes.list()).toEqual([]);
    expect(lib.catches.list()).toEqual([]);
    expect(lib.deleted().map((d) => d.kind).sort()).toEqual(['catch', 'mark', 'route']);
    for (const d of lib.deleted()) lib.restore(d);
    expect(lib.marks.get(mark)?.name).toBe('Ledge');
    expect(lib.routes.list()).toHaveLength(1);
    expect(lib.catches.list()).toHaveLength(1);
    expect(lib.deleted()).toEqual([]);
  });

  it('searches offline by name, tag and species; wildcards are literal', () => {
    const lib = createLibrary(openAt(freshPath()));
    lib.marks.add({ name: 'North ledge', kind: 'structure', source: 'entered', position: { lat: 41, lon: -70 }, tags: 'bass,rock' });
    lib.marks.add({ name: '50% bottom', kind: 'spot', source: 'entered', position: { lat: 41, lon: -70 } });
    expect(lib.marks.list('ledge').map((m) => m.name)).toEqual(['North ledge']);
    expect(lib.marks.list('rock').map((m) => m.name)).toEqual(['North ledge']);
    expect(lib.marks.list('%').map((m) => m.name)).toEqual(['50% bottom']);
    const c = lib.catches.record({ tripId: null, fix: null });
    lib.catches.updateDetails(c, { species: 'Bluefish', count: 1, length: null, lengthUnit: null, kept: null, bait: '', technique: '', notes: '' });
    expect(lib.catches.list({ query: 'blue' })).toHaveLength(1);
    expect(lib.catches.list({ query: 'bass' })).toHaveLength(0);
  });
});

describe('catch per effort', () => {
  const trip = (startedAt: string, endedAt: string | null): Trip => ({
    id: 't',
    name: 't',
    targetSpecies: '',
    method: '',
    notes: '',
    startedAt,
    endedAt,
  });
  const catches = (n: number) =>
    Array.from({ length: n }, () => ({ count: 1 }) as Parameters<typeof tripEffort>[1][number]);

  it('counts zero-catch time as effort', () => {
    expect(tripEffort(trip('2026-09-24T10:00:00Z', '2026-09-24T12:00:00Z'), [], '')).toEqual({
      durationMs: 7_200_000,
      catchCount: 0,
      perHour: 0,
    });
  });

  it('rates an active trip against now, and refuses to rate under 15 minutes', () => {
    expect(tripEffort(trip('2026-09-24T10:00:00Z', null), catches(3), '2026-09-24T11:30:00Z').perHour).toBe(2);
    expect(tripEffort(trip('2026-09-24T10:00:00Z', '2026-09-24T10:14:59Z'), catches(1), '').perHour).toBeNull();
    expect(tripEffort(trip('2026-09-24T10:00:00Z', '2026-09-24T10:15:00Z'), catches(1), '').perHour).toBe(4);
  });
});

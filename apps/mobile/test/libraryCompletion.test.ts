import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { chartFeatures } from '../src/chartData';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { createLibrary, dayRange, type TrackPoint } from '../src/db/library';
import { migrate, MIGRATIONS } from '../src/db/migrations';
import { decimate, displayTrack, GAP_MS, replayFrame, TRACK_POINT_BUDGET, trackRuns } from '../src/trackDisplay';

const dir = join(tmpdir(), `plotdeck-library-completion-${process.pid}`);
mkdirSync(dir, { recursive: true });
const open: SqlDb[] = [];
const freshPath = () => join(dir, `lib-${Math.random().toString(36).slice(2)}.db`);
function openAt(path: string, migrations = MIGRATIONS): SqlDb {
  const db = openBetterSqlite(path);
  migrate(db, migrations);
  open.push(db);
  return db;
}
afterEach(() => {
  while (open.length > 0) open.pop()?.close();
});

let tick = 0;
const clock = () => new Date(Date.UTC(2026, 8, 1) + ++tick * 1000).toISOString();

/**
 * Synthetic track fixture: `n` fixes one second apart along a gentle zig-zag, with a
 * five-minute recording gap after every `gapEvery` fixes.
 */
function syntheticTrack(n: number, gapEvery = Infinity): TrackPoint[] {
  const start = Date.UTC(2026, 8, 1, 10);
  let t = start;
  return Array.from({ length: n }, (_, i) => {
    t += i > 0 && i % gapEvery === 0 ? 300_000 : 1000;
    return {
      t: new Date(t).toISOString(),
      lat: 41.5 + i * 1e-5,
      lon: -70.6 + Math.sin(i / 50) * 1e-3,
      accuracyM: 4 + (i % 7),
      speedMps: 2.5,
      courseDeg: (i * 3) % 360,
    };
  });
}

function storeTrack(db: SqlDb, points: readonly TrackPoint[]): string {
  const lib = createLibrary(db, clock);
  const trip = lib.trips.start({ name: 'Fixture trip' }, points[0]!.t);
  db.transaction(() => points.forEach((p) => lib.tracks.append(trip, p)));
  lib.trips.end(trip, points[points.length - 1]!.t);
  return trip;
}

const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const rawRows = (db: SqlDb) => db.all(`SELECT rowid, trip_id, t, hex(lat) AS lat, hex(lon) AS lon, accuracy_m, speed_mps, course_deg FROM track_points ORDER BY rowid`);

describe('search over real SQLite', () => {
  it('marks: name, notes, tag, date range; exact, then prefix, then contains; ties newest first', () => {
    const db = openAt(freshPath());
    const lib = createLibrary(db, clock);
    const add = (name: string, observedAt: string | null, tags = '', notes = '') =>
      lib.marks.add({ name, kind: 'spot', source: 'entered', position: { lat: 41.5, lon: -70.6 }, observedAt, tags, notes });
    add('Old ledge', '2026-06-01T12:00:00.000Z', 'bass, incoming tide');
    add('Ledge', '2026-07-01T12:00:00.000Z', 'Bass');
    add('Ledge north', '2026-08-01T12:00:00.000Z', 'basset', 'rocky');
    add('Buoy 7', null, '', 'ledge edge');

    expect(lib.marks.list('ledge').map((m) => m.name)).toEqual(['Ledge', 'Ledge north', 'Buoy 7', 'Old ledge']);
    expect(lib.marks.list('rocky').map((m) => m.name)).toEqual(['Ledge north']);
    // one whole tag, case-insensitively: "bass" never matches "basset"
    expect(lib.marks.list('', { tag: 'BASS' }).map((m) => m.name)).toEqual(['Ledge', 'Old ledge']);
    expect(lib.marks.list('', { tag: 'incoming tide' }).map((m) => m.name)).toEqual(['Old ledge']);
    expect(lib.marks.list('', { from: '2026-06-15T00:00:00.000Z', until: '2026-08-01T12:00:00.000Z' }).map((m) => m.name)).toEqual(['Ledge']);
    expect(lib.marks.list('nothing like this')).toEqual([]);
    // the same data lists in the same order every time
    expect(lib.marks.list('e')).toEqual(lib.marks.list('e'));
  });

  it('catches: species, notes, tag, date range and trip together; tags are details, not capture data', () => {
    const db = openAt(freshPath());
    const lib = createLibrary(db, clock);
    const trip = lib.trips.start({ name: 'Morning' }, '2026-09-01T10:00:00.000Z');
    const details = { count: 1, length: null, lengthUnit: null, kept: null, bait: '', technique: '' };
    const record = (tripId: string | null, capturedAt: string, species: string, tags: string, notes = '') => {
      const id = lib.catches.record({ tripId, capturedAt, fix: { lat: 41.5, lon: -70.6, accuracyM: 5, observedAt: capturedAt } });
      lib.catches.updateDetails(id, { ...details, species, notes, tags });
      return id;
    };
    const a = record(trip, '2026-09-01T11:00:00.000Z', 'Striped bass', 'keeper, ledge');
    const b = record(trip, '2026-09-01T12:00:00.000Z', 'Bluefish', 'ledge', 'on the bass rip');
    const c = record(null, '2026-09-03T08:00:00.000Z', 'Striped bass', '');
    const d = record(null, '2026-09-04T08:00:00.000Z', 'Scup', '', 'striped bass following');

    // all "contains" matches: newest first
    expect(lib.catches.list({ query: 'bass' }).map((x) => x.id)).toEqual([d, c, b, a]);
    // exact species, then species prefix, then anything else — even when newer
    expect(lib.catches.list({ query: 'Striped' }).map((x) => x.id)).toEqual([c, a, d]);
    expect(lib.catches.list({ query: 'scup' }).map((x) => x.id)).toEqual([d]);
    expect(lib.catches.list({ query: 'bass', tripId: trip }).map((x) => x.id)).toEqual([b, a]);
    expect(lib.catches.list({ tag: 'ledge' }).map((x) => x.id)).toEqual([b, a]);
    expect(lib.catches.list({ tag: 'keeper', query: 'striped' }).map((x) => x.id)).toEqual([a]);
    expect(lib.catches.list({ from: '2026-09-02T00:00:00.000Z' }).map((x) => x.id)).toEqual([d, c]);
    expect(lib.catches.list({ query: 'cod' })).toEqual([]);
    // updateDetails without tags keeps them; capture time/position never move
    lib.catches.updateDetails(a, { ...details, species: 'Striped bass', notes: '' });
    expect(lib.catches.get(a)).toMatchObject({ tags: 'keeper, ledge', capturedAt: '2026-09-01T11:00:00.000Z', position: { lat: 41.5, lon: -70.6 } });
    expect(() => db.run(`UPDATE catches SET captured_at = ? WHERE id = ?`, ['2026-09-01T11:30:00.000Z', a])).toThrow(/immutable/);
    expect(() => db.run(`UPDATE catches SET lat = 40 WHERE id = ?`, [a])).toThrow(/immutable/);
  });

  it('date-range searches use the time indexes', () => {
    const db = openAt(freshPath());
    const plan = (sql: string) => db.all(`EXPLAIN QUERY PLAN ${sql}`).map((r) => String(r['detail'])).join('\n');
    expect(plan(`SELECT * FROM catches WHERE captured_at >= '2026' AND captured_at < '2027'`)).toMatch(/catches_captured/);
    expect(plan(`SELECT * FROM marks WHERE COALESCE(observed_at, created_at) >= '2026'`)).toMatch(/marks_when/);
  });

  it('typed days become an inclusive local range; impossible dates are rejected, not ignored', () => {
    const r = dayRange('2026-09-01', '2026-09-01');
    expect(r).not.toBe('invalid');
    if (r === 'invalid') return;
    expect(Date.parse(r.until!) - Date.parse(r.from!)).toBe(new Date(2026, 8, 2).getTime() - new Date(2026, 8, 1).getTime());
    expect(r.from).toBe(new Date(2026, 8, 1).toISOString());
    expect(dayRange('', '')).toEqual({});
    expect(dayRange('2026-02-31', '')).toBe('invalid');
    expect(dayRange('9/1/2026', '')).toBe('invalid');
    expect(dayRange('2026-09-02', '2026-09-01')).toBe('invalid');
  });

  it('upgrading a version-5 file keeps its catches and fixes and adds empty catch tags', () => {
    const path = freshPath();
    const old = openAt(path, MIGRATIONS.slice(0, 5));
    const trip = storeTrack(old, syntheticTrack(3));
    createLibrary(old, clock).catches.record({ tripId: trip, capturedAt: '2026-09-01T10:00:01.000Z', fix: null });
    old.close();
    open.pop();
    const db = openAt(path);
    const lib = createLibrary(db, clock);
    expect(lib.catches.list().map((c) => c.tags)).toEqual(['']);
    expect(lib.tracks.points(trip)).toEqual(syntheticTrack(3));
  });
});

describe('raw fixes are kept apart from display simplification', () => {
  it('simplifying and replaying a stored 5,000-fix track leaves the stored rows and file byte-for-byte unchanged', () => {
    const path = freshPath();
    const db = openAt(path);
    const trip = storeTrack(db, syntheticTrack(5000, 2500));
    const pointsBefore = createLibrary(db, clock).tracks.points(trip);
    const rowsBefore = rawRows(db);
    db.close();
    open.pop();
    const fileBefore = sha(path);

    const reopened = openAt(path);
    const stored = Object.freeze(createLibrary(reopened, clock).tracks.points(trip));
    const shown = displayTrack(stored);
    expect(shown.flat().length).toBeLessThan(stored.length);
    for (let t = Date.parse(stored[0]!.t); t <= Date.parse(stored[4999]!.t); t += 37_000) replayFrame(stored, t);
    chartFeatures({ marks: [], catches: [], routes: [], draft: null, track: stored });

    expect(createLibrary(reopened, clock).tracks.points(trip)).toEqual(pointsBefore);
    expect(rawRows(reopened)).toEqual(rowsBefore);
    reopened.close();
    open.pop();
    expect(sha(path)).toBe(fileBefore);
  }, 60_000); // writes and reads back 5,000 rows: under 5 s alone, over it on the loaded self-hosted runner (2026-11-25)

  it('the schema rejects rewriting or dropping a recorded fix', () => {
    const db = openAt(freshPath());
    storeTrack(db, syntheticTrack(3));
    expect(() => db.run(`UPDATE track_points SET lat = 0`)).toThrow(/immutable/);
    expect(() => db.run(`DELETE FROM track_points`)).toThrow(/immutable/);
    expect(db.all(`SELECT * FROM track_points`)).toHaveLength(3);
  });
});

describe('large-track point budget', () => {
  it('decimate keeps first and last, stays within budget and returns a copy', () => {
    const pts = syntheticTrack(5000);
    const out = decimate(pts, 100);
    expect(out).toHaveLength(100);
    expect(out[0]).toBe(pts[0]);
    expect(out[99]).toBe(pts[4999]);
    expect(new Set(out).size).toBe(100);
    const small = syntheticTrack(10);
    expect(decimate(small, 100)).toEqual(small);
    expect(decimate(small, 100)).not.toBe(small);
  });

  it('a full day at 1 Hz with gaps draws within the budget and never joins across a gap', () => {
    const pts = syntheticTrack(30_000, 7_000);
    const runs = trackRuns(pts);
    expect(runs).toHaveLength(5);
    const shown = displayTrack(pts);
    expect(shown).toHaveLength(runs.length);
    expect(shown.flat().length).toBeLessThanOrEqual(TRACK_POINT_BUDGET);
    shown.forEach((run, i) => {
      expect(run[0]).toBe(runs[i]![0]);
      expect(run[run.length - 1]).toBe(runs[i]![runs[i]!.length - 1]);
      for (const p of run) expect(runs[i]).toContain(p);
    });
    const lines = chartFeatures({ marks: [], catches: [], routes: [], draft: null, track: pts }).lines.features;
    expect(lines).toHaveLength(5);
    expect(lines.reduce((n, f) => n + f.geometry.coordinates.length, 0)).toBeLessThanOrEqual(TRACK_POINT_BUDGET);
  });

  it('many short runs stay within max(budget, 2 × runs)', () => {
    const pts = syntheticTrack(400, 3);
    const shown = displayTrack(pts, 50);
    expect(shown.flat().length).toBeLessThanOrEqual(Math.max(50, 2 * shown.length));
  });
});

describe('offline trip replay', () => {
  const pts = syntheticTrack(10, 5); // fixes 0–4, five-minute gap, fixes 5–9
  const ms = (i: number) => Date.parse(pts[i]!.t);

  it('shows only stored fixes: nothing before the first, the last fix at or before the clock, never a midpoint', () => {
    expect(replayFrame(pts, ms(0) - 1)).toEqual({ fix: null, gap: null });
    expect(replayFrame(pts, ms(2)).fix).toBe(pts[2]);
    expect(replayFrame(pts, ms(2) + 999).fix).toBe(pts[2]);
    expect(replayFrame(pts, ms(9) + 60_000)).toEqual({ fix: pts[9], gap: null });
  });

  it('labels a recording gap instead of drawing through it', () => {
    const inGap = replayFrame(pts, ms(4) + 120_000);
    expect(inGap.fix).toBe(pts[4]);
    expect(inGap.gap).toEqual({ from: pts[4]!.t, to: pts[5]!.t });
    expect(ms(5) - ms(4)).toBeGreaterThan(GAP_MS);
    expect(replayFrame(pts, ms(5)).gap).toBeNull();
    expect(displayTrack(pts)).toHaveLength(2);
  });
});

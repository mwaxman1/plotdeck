import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { decideBootFlow } from '../src/bootflow';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { createLibrary } from '../src/db/library';
import { migrate } from '../src/db/migrations';
import {
  createBoatProfileRepo,
  createSessionRepo,
  createSettingsRepo,
  type LastSession,
} from '../src/db/repositories';
import { DEFAULT_SETTINGS, formatUnits } from '../src/settings';

let dir = '';
const openDbs: SqlDb[] = [];

function newDb(): SqlDb {
  if (dir === '') {
    dir = join(tmpdir(), `plotdeck-repo-test-${process.pid}`);
    mkdirSync(dir, { recursive: true });
  }
  const db = openBetterSqlite(join(dir, `db-${Math.random().toString(36).slice(2)}.db`));
  migrate(db);
  openDbs.push(db);
  return db;
}

/** Simulates a process exit: closes the connection, reopens on the same file. */
function reopen(db: SqlDb): SqlDb {
  const path = dbPath(db);
  db.close();
  openDbs.pop();
  const reopened = openBetterSqlite(path);
  openDbs.push(reopened);
  return reopened;
}

function dbPath(db: SqlDb): string {
  const row = db.get(`PRAGMA database_list`) as Record<string, unknown> | undefined;
  const file = row?.['file'];
  return typeof file === 'string' ? file : '';
}

afterEach(() => {
  while (openDbs.length > 0) openDbs.pop()?.close();
});

describe('settings repository (reopen-safe)', () => {
  it('returns defaults on a fresh database (first-run no-account state)', () => {
    const db = newDb();
    expect(createSettingsRepo(db).get()).toEqual(DEFAULT_SETTINGS);
  });

  it('persists units, palette and the position opt-in across close and reopen', () => {
    let db = newDb();
    const chart = { hiddenLayers: ['soundings', 'coverage'] as const, ringRadiiNm: [0.5, 2], baseLayer: 'hybrid' as const };
    createSettingsRepo(db).save({ units: { distance: 'mi', depth: 'm', speed: 'mph' }, palette: 'night', positionEnabled: true, chart, largeTargets: false });
    db = reopen(db);
    expect(createSettingsRepo(db).get()).toEqual({
      units: { distance: 'mi', depth: 'm', speed: 'mph' },
      palette: 'night',
      positionEnabled: true,
      chart,
      largeTargets: false,
    });
  });

  it('chart settings from an older build default, and unknown groups or bad radii are dropped', () => {
    const db = newDb();
    db.run(`INSERT INTO settings (key, value, updated_at) VALUES ('app_settings_v1', ?, 'x')`, ['{"palette":"night"}']);
    expect(createSettingsRepo(db).get().chart).toEqual(DEFAULT_SETTINGS.chart);
    db.run(`UPDATE settings SET value = ? WHERE key = 'app_settings_v1'`, [
      JSON.stringify({ chart: { hiddenLayers: ['aids', 'motor', 7], ringRadiiNm: [1, -2, 'x'], baseLayer: 'google' } }),
    ]);
    expect(createSettingsRepo(db).get().chart).toEqual({ hiddenLayers: ['aids'], ringRadiiNm: DEFAULT_SETTINGS.chart.ringRadiiNm, baseLayer: 'sheet' });
  });

  it('falls back to defaults on a corrupt or invalid row instead of crashing boot', () => {
    const db = newDb();
    db.run(`INSERT INTO settings (key, value, updated_at) VALUES ('app_settings_v1', ?, 'x')`, ['{"units":{"distance":"bogus"},"palette":"???"']);
    expect(createSettingsRepo(db).get()).toEqual(DEFAULT_SETTINGS);
    db.run(`UPDATE settings SET value = 'not json at all' WHERE key = 'app_settings_v1'`);
    expect(createSettingsRepo(db).get()).toEqual(DEFAULT_SETTINGS);
  });

  it('formatUnits renders the compact unit string used in the UI', () => {
    expect(formatUnits(DEFAULT_SETTINGS.units)).toBe('nm · ft · kn');
  });
});

describe('boat profile repository', () => {
  it('starts with no name and persists a rename across reopen', () => {
    let db = newDb();
    const repo = createBoatProfileRepo(db);
    expect(repo.get()).toEqual({ name: '', hullDraftM: null, airDraftM: null });
    repo.setName('Salt Runner');
    db = reopen(db);
    expect(createBoatProfileRepo(db).get()).toEqual({ name: 'Salt Runner', hullDraftM: null, airDraftM: null });
  });
});

describe('session state and boot flow', () => {
  it('first launch has no session row -> first-run flow, no review gate', () => {
    const db = newDb();
    const sessions = createSessionRepo(db);
    const last = sessions.getLast();
    expect(last).toBeUndefined();
    expect(decideBootFlow(last, { tripOpen: false })).toEqual({ kind: 'first-run' });
  });

  it('relaunch with an open trip (force-stop mid-trip) shows the review state', () => {
    let db = newDb();
    createSessionRepo(db).markOpened('2026-09-23T00:00:00.000Z');
    createLibrary(db).trips.start({ name: 'Trip', targetSpecies: '', method: '' });
    db = reopen(db);
    const last = createSessionRepo(db).getLast() as LastSession;
    expect(last.open).toBe(true);
    expect(last.bootCount).toBe(1);
    const tripOpen = createLibrary(db).trips.active() !== undefined;
    expect(tripOpen).toBe(true);
    expect(decideBootFlow(last, { tripOpen })).toEqual({ kind: 'review' });
  });

  it('relaunch with no trip open goes straight on (decision D6, option B)', () => {
    let db = newDb();
    createSessionRepo(db).markOpened('2026-09-23T00:00:00.000Z');
    const lib = createLibrary(db);
    const id = lib.trips.start({ name: 'Trip', targetSpecies: '', method: '' });
    lib.trips.end(id);
    db = reopen(db);
    const last = createSessionRepo(db).getLast() as LastSession;
    const tripOpen = createLibrary(db).trips.active() !== undefined;
    expect(tripOpen).toBe(false);
    expect(decideBootFlow(last, { tripOpen })).toEqual({ kind: 'relaunch' });
  });

  it('boot count increments and open stays set across repeated unclean relaunches', () => {
    let db = newDb();
    createSessionRepo(db).markOpened('2026-09-23T00:00:00.000Z');
    db = reopen(db);
    createSessionRepo(db).markOpened('2026-09-23T01:00:00.000Z');
    db = reopen(db);
    const last = createSessionRepo(db).getLast() as LastSession;
    expect(last.bootCount).toBe(2);
    expect(last.open).toBe(true);
    // `open` stays set after every launch, so it cannot be what decides the review.
    expect(decideBootFlow(last, { tripOpen: false })).toEqual({ kind: 'relaunch' });
  });
});

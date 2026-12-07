import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import glyphmap from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';
import { describe, expect, it } from 'vitest';
import { boatAreaRows, oldestSectionAt, refreshAge, sonarBundleCount } from '../src/boatAreas';
import { AIR_DRAFT_MAX_M, dimensionFieldText, formatDimension, HULL_DRAFT_MAX_M, parseDimensionInput, validMetres } from '../src/boatProfile';
import { openBetterSqlite } from '../src/db/betterSqlite';
import { migrate, MIGRATIONS } from '../src/db/migrations';
import { createBoatProfileRepo } from '../src/db/repositories';
import { createSampleLog, runtimeRange, type PowerSample } from '../src/power';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const dir = join(tmpdir(), `plotdeck-boat-area-${process.pid}`);
mkdirSync(dir, { recursive: true });
const fresh = (upTo = MIGRATIONS.length) => {
  const db = openBetterSqlite(join(dir, `db-${Math.random().toString(36).slice(2)}.db`));
  migrate(db, MIGRATIONS.slice(0, upTo));
  return db;
};

describe('dimension validation (decision D10)', () => {
  it('blank is unknown; numbers convert to metres in the typed unit', () => {
    expect(parseDimensionInput('', 'ft', 5)).toEqual({ ok: true, metres: null });
    expect(parseDimensionInput('  ', 'm', 5)).toEqual({ ok: true, metres: null });
    expect(parseDimensionInput('3.5', 'ft', 5)).toEqual({ ok: true, metres: 1.067 });
    expect(parseDimensionInput('0,8', 'm', 5)).toEqual({ ok: true, metres: 0.8 });
  });

  it.each(['0', '-1', 'abc', '1e2', '2 ft', 'NaN', 'Infinity', '.', '1.2.3'])('rejects %j', (text) => {
    expect(parseDimensionInput(text, 'ft', 5).ok).toBe(false);
  });

  it('enforces the bound in the typed unit and names it', () => {
    expect(parseDimensionInput('5', 'm', HULL_DRAFT_MAX_M).ok).toBe(true);
    const r = parseDimensionInput('5.1', 'm', HULL_DRAFT_MAX_M);
    expect(r).toEqual({ ok: false, error: 'Enter a number above 0 and up to 5 m, or leave blank for unknown.' });
    expect(parseDimensionInput('16.5', 'ft', HULL_DRAFT_MAX_M)).toMatchObject({ ok: false, error: expect.stringContaining('16.4 ft') });
    expect(parseDimensionInput('30', 'm', AIR_DRAFT_MAX_M).ok).toBe(true);
  });

  it('the stored-value boundary treats anything out of range or not a number as unknown', () => {
    for (const bad of [0, -1, NaN, Infinity, '1.2', null, undefined, 6]) expect(validMetres(bad, 5)).toBeNull();
    expect(validMetres(0.762, 5)).toBe(0.762);
  });

  it('shows the unit the user thinks in with the metre value beside it', () => {
    expect(formatDimension(null, 'ft')).toBe('unknown');
    expect(formatDimension(1.067, 'ft')).toBe('3.5 ft (1.07 m)');
    expect(formatDimension(1.067, 'm')).toBe('1.07 m');
    expect(dimensionFieldText(null, 'ft')).toBe('');
    expect(dimensionFieldText(1.067, 'ft')).toBe('3.5');
  });
});

describe('migration 10 on real SQLite', () => {
  it('upgrades a version-9 database in place, keeping the name and leaving both drafts unknown', () => {
    const db = fresh(9);
    db.run(`INSERT INTO boat_profile (id, name, updated_at) VALUES (1, 'Salt Runner', 'x')`);
    expect(migrate(db)).toEqual([10]);
    expect(createBoatProfileRepo(db).get()).toEqual({ name: 'Salt Runner', hullDraftM: null, airDraftM: null });
    db.close();
  });

  it('round-trips values across a name change and a reopen; null clears to unknown', () => {
    const db = fresh();
    const repo = createBoatProfileRepo(db);
    repo.setDimensions(0.762, 4.2);
    repo.setName('Salt Runner');
    expect(repo.get()).toEqual({ name: 'Salt Runner', hullDraftM: 0.762, airDraftM: 4.2 });
    repo.setDimensions(null, 4.2);
    expect(repo.get().hullDraftM).toBeNull();
    db.close();
  });

  it('rejects invalid values in the repository and, independently, in the schema', () => {
    const db = fresh();
    const repo = createBoatProfileRepo(db);
    for (const [h, a] of [[0, null], [-1, null], [5.01, null], [NaN, null], [null, 30.01], [null, 0]] as const) {
      expect(() => repo.setDimensions(h, a), `${h},${a}`).toThrow(RangeError);
    }
    expect(() => db.run(`INSERT INTO boat_profile (id, name, hull_draft_m, updated_at) VALUES (1, '', 9, 'x')`)).toThrow(/CHECK/);
    expect(() => db.run(`INSERT INTO boat_profile (id, name, air_draft_m, updated_at) VALUES (1, '', -2, 'x')`)).toThrow(/CHECK/);
    expect(repo.get()).toEqual({ name: '', hullDraftM: null, airDraftM: null });
    db.close();
  });

  it('a hand-edited out-of-range stored value reads back as unknown', () => {
    const db = fresh(9);
    db.run(`INSERT INTO boat_profile (id, name, updated_at) VALUES (1, 'x', 'x')`);
    db.exec(`ALTER TABLE boat_profile ADD COLUMN hull_draft_m REAL`);
    db.exec(`ALTER TABLE boat_profile ADD COLUMN air_draft_m REAL`);
    db.run(`UPDATE boat_profile SET hull_draft_m = 99, air_draft_m = -3`);
    expect(createBoatProfileRepo(db).get()).toEqual({ name: 'x', hullDraftM: null, airDraftM: null });
    db.close();
  });
});

describe('app-level power sampler (F-PWR-01)', () => {
  const sample = (atMs: number, level: number): PowerSample => ({ atMs, level, charge: 'unplugged', thermal: 'unknown', workload: 'position off' });

  it('keeps accumulating with no reader mounted, bounded, and notifies subscribers', () => {
    const log = createSampleLog(3);
    let calls = 0;
    const off = log.subscribe(() => calls++);
    for (let i = 0; i < 5; i++) log.push(sample(i, 0.9));
    expect(log.get().map((s) => s.atMs)).toEqual([2, 3, 4]);
    expect(calls).toBe(5);
    off();
    log.push(sample(5, 0.9));
    expect(calls).toBe(5);
  });

  it('a log filled by the sampler alone yields a runtime range', () => {
    const log = createSampleLog();
    for (let i = 0; i <= 40; i++) log.push(sample(i * 60_000, 0.9 - i * 0.005));
    expect(runtimeRange(log.get(), 40 * 60_000).kind).toBe('range');
  });

  it('is mounted once in the layout, and the Boat tab no longer keeps its own samples', () => {
    expect(read('app/_layout.tsx')).toContain('<PowerSampler />');
    const boat = read('app/(tabs)/boat.tsx');
    expect(boat).toContain('usePowerSamples()');
    expect(boat).not.toMatch(/useRef|samples\.current|PowerSample\b/);
    expect(read('src/state/PowerSampler.tsx')).toContain('powerLog.push(');
  });
});

describe('Boat tab area rows', () => {
  const rows = (o: Partial<Parameters<typeof boatAreaRows>[0]> = {}) =>
    boatAreaRows({ bundleCount: 2, coastalRetrievedAt: '2026-11-25T10:00:00Z', nowMs: Date.parse('2026-11-25T10:12:30Z'), ...o });
  const by = (k: string, o?: Parameters<typeof rows>[0]) => rows(o).find((r) => r.key === k)!;

  it('shows the facts each screen owns, never a verdict', () => {
    expect(rows().map((r) => r.title)).toEqual(['Motor panel', 'Garmin', 'Recorded sonar', 'Coastal conditions']);
    expect(by('motor').subtitle).toContain('Motor authority NONE/UNVERIFIED · PROP STATE UNKNOWN');
    expect(by('garmin').subtitle).toBe('Direct Wi-Fi discovery link: not connected · Live sonar NOT BUILT');
    expect(by('sonar').subtitle).toBe('2 bundles imported');
    expect(by('weather').subtitle).toBe('Oldest data 12 min old');
    for (const r of rows()) expect(r.subtitle).not.toMatch(/\b(OK|ready|healthy|all good|good)\b/i);
  });

  it('unreadable or absent facts say so instead of inventing a number', () => {
    expect(by('sonar', { bundleCount: null }).subtitle).toBe('—');
    expect(by('sonar', { bundleCount: 1 }).subtitle).toBe('1 bundle imported');
    expect(by('weather', { coastalRetrievedAt: null }).subtitle).toBe('no cached conditions');
    expect(refreshAge('garbage', 0)).toBe('no cached conditions');
    expect(refreshAge('2026-11-25T11:00:00Z', Date.parse('2026-11-25T10:00:00Z'))).toContain('age unknown');
    expect(refreshAge('2026-11-25T08:00:00Z', Date.parse('2026-11-25T10:05:00Z'))).toBe('Oldest data 2h 05m old');
    expect(refreshAge('2026-11-20T10:00:00Z', Date.parse('2026-11-25T10:00:00Z'))).toBe('Oldest data 5 d old');
  });

  it('counts imported bundles from the existing table and reports null when it is unreadable', () => {
    const db = fresh();
    expect(sonarBundleCount(db)).toBe(0);
    db.run(`INSERT INTO sonar_bundles (id, manifest_json, bundle_json, indexes_json) VALUES ('a', '{}', '{}', '[]')`);
    expect(sonarBundleCount(db)).toBe(1);
    db.exec(`DROP TABLE sonar_annotations`);
    db.exec(`DROP TABLE sonar_bundles`);
    expect(sonarBundleCount(db)).toBeNull();
    db.close();
  });

  it('the screen is area rows with no filled action, each glyph exists, none reuses the Boat tab glyph', () => {
    const boat = read('app/(tabs)/boat.tsx');
    expect(boat).not.toMatch(/tone="primary"|<AppButton/);
    expect(boat).not.toContain('sonar-live');
    expect(boat).toContain('formatDimension(boatDimensions.hullDraftM, depth)');
    expect(boat).not.toContain('Dimensions stay unknown in this build');
    const icons = [...boat.matchAll(/^\s+\w+: '([a-z-]+)',$/gm)].map((m) => m[1]!);
    expect(icons).toHaveLength(5);
    expect(new Set(icons).size).toBe(5);
    for (const i of icons) expect((glyphmap as Record<string, number>)[i], i).toBeDefined();
    expect(icons).not.toContain('boat-outline');
  });
});

describe('settings, panels and recorded sonar wiring', () => {
  const settings = read('app/boat/settings.tsx');

  it('has the density row, the dimension fields beside backup, and no stale claim', () => {
    expect(settings).toContain('Large targets during trips');
    expect(settings).toContain('saveLargeTargets(on)');
    expect(settings.indexOf('<DimensionsPanel')).toBeLessThan(settings.indexOf('<BackupPanel'));
    expect(settings).not.toContain('remain unknown in this build');
    expect(settings).toContain('parseDimensionInput(hull');
  });

  it('names the verb in progress and keeps the fail-closed copy', () => {
    for (const w of ['Exporting…', 'Checking backup…', 'Restoring…']) expect(settings).toContain(w);
    expect(settings).toContain("'Backup refused, nothing on this phone was changed'");
    expect(settings).toContain("'Restore not applied, nothing on this phone was changed'");
    expect(settings).toContain("'Backup not completed'");
  });

  it('Motor panel, Garmin and Instrument sources nest no panel in a panel', () => {
    for (const f of ['app/boat/motor.tsx', 'app/boat/garmin.tsx', 'app/boat/instruments.tsx']) {
      let depth = 0;
      for (const m of read(f).matchAll(/<(\/?)Panel\b[^>]*?(\/?)>/g)) {
        if (m[2] === '/') continue;
        depth += m[1] === '/' ? -1 : 1;
        expect(depth, `${f} nests a Panel`).toBeLessThanOrEqual(1);
      }
    }
    expect(read('app/boat/garmin.tsx')).toContain('<Divider');
  });

  it('Recorded sonar draws from SONAR_RAMP and states what the shades encode', () => {
    const sonar = read('app/boat/sonar.tsx');
    expect(sonar).toContain('SONAR_RAMP[bucket]');
    expect(sonar).not.toMatch(/#152535|#38769C|#7AB9C4|#F0D778/);
    expect(sonar).toContain('LEGEND_LINE');
    expect(read('src/sonar/legend.ts')).toContain('Shades are relative intensity. No depth is read from this picture.');
  });
});

describe('the Coastal conditions row ages the data, not the last attempt (review finding)', () => {
  it('takes the oldest section that holds data, ignoring failed ones', () => {
    const ok = (t: string) => ({ ok: true as const, provenance: { retrievedAt: t } });
    expect(oldestSectionAt([ok('2026-11-25T10:00:00Z'), { ok: false as const }, ok('2026-11-25T07:00:00Z')])).toBe('2026-11-25T07:00:00Z');
    expect(oldestSectionAt([{ ok: false as const }])).toBeNull();
  });
});

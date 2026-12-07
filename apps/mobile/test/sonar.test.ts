import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import { migrate } from '../src/db/migrations';
import { createAnnotation, listAnnotations } from '../src/sonar/annotations';
import { displayUnknown } from '../src/sonar/bundle';
import { deleteSonarBundle, getChannelIndexes, importSonarBundle, listSonarBundles, MAX_BUNDLE_BYTES, MAX_CHANNEL_SAMPLES, MAX_TOTAL_SAMPLES } from '../src/sonar/importer';
import { waterfall } from '../src/sonar/waterfall';

const fixtureDir = join(__dirname, 'fixtures/sonar');
const fixture = JSON.parse(readFileSync(join(fixtureDir, 'synthetic-bundle.json'), 'utf8'));
const json = (value: unknown) => JSON.stringify(value);
const dirs: string[] = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });
function database() {
  const dir = mkdtempSync(join(tmpdir(), 'plotdeck-sonar-'));
  dirs.push(dir);
  const path = join(dir, 'plotdeck.db');
  const db = openBetterSqlite(path);
  migrate(db);
  return { db, path };
}

describe('recorded sonar bundle', () => {
  it('round-trips a labelled synthetic bundle and its time/position index through real SQLite', () => {
    const { db, path } = database();
    const result = importSonarBundle(db, json(fixture));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.indexes[0]).toEqual({
      channelId: 'synthetic-down', unit: 'intensity-0-255',
      timeIndex: [{ sampleIndex: 0, time: 100 }, { sampleIndex: 1, time: 200 }],
      positionIndex: [
        { sampleIndex: 0, latitude: 10, longitude: 20, unit: 'degrees' },
        { sampleIndex: 1, latitude: 11, longitude: 21, unit: 'degrees' },
      ],
    });
    db.close();
    const reopened = openBetterSqlite(path);
    expect(listSonarBundles(reopened)[0]).toEqual(fixture);
    expect(getChannelIndexes(reopened, fixture.manifest.id)).toEqual(result.indexes);
    reopened.close();
  });
  it('refuses oversized bytes before parsing', () => {
    const { db } = database();
    expect(importSonarBundle(db, ' '.repeat(MAX_BUNDLE_BYTES + 1))).toEqual({ ok: false, reason: 'OVERSIZED_BYTES' });
    db.close();
  });
  it('refuses truncated input with a distinct code', () => {
    const { db } = database();
    expect(importSonarBundle(db, json(fixture).slice(0, -1))).toEqual({ ok: false, reason: 'TRUNCATED' });
    db.close();
  });
  it('refuses malformed JSON with a distinct code', () => {
    const { db } = database();
    expect(importSonarBundle(db, '{bad}')).toEqual({ ok: false, reason: 'MALFORMED_JSON' });
    db.close();
  });
  it('refuses sample counts over either cap', () => {
    const { db } = database();
    const one = structuredClone(fixture);
    one.channels[0].samples = Array(MAX_CHANNEL_SAMPLES + 1).fill({});
    expect(importSonarBundle(db, json(one))).toEqual({ ok: false, reason: 'CHANNEL_SAMPLE_LIMIT' });
    const total = structuredClone(fixture);
    total.manifest.channels = [0, 1, 2].map(i => ({ id: `synthetic-${i}`, label: 'SYNTHETIC channel', unit: 'intensity-0-255' }));
    total.channels = [0, 1, 2].map(i => ({ id: `synthetic-${i}`, samples: Array(Math.floor(MAX_TOTAL_SAMPLES / 3) + 1).fill({}) }));
    expect(importSonarBundle(db, json(total))).toEqual({ ok: false, reason: 'TOTAL_SAMPLE_LIMIT' });
    db.close();
  });
  it('rejects a bad manifest before reading samples', () => {
    const { db } = database();
    const bad = { manifest: { ...fixture.manifest, version: 99 }, channels: 'not samples' };
    expect(importSonarBundle(db, json(bad))).toEqual({ ok: false, reason: 'BAD_MANIFEST' });
    db.close();
  });
  it('rejects unlabelled positions and invalid intensity instead of inventing values', () => {
    const { db } = database();
    const bad = structuredClone(fixture);
    delete bad.manifest.channels[0].positionUnit;
    expect(importSonarBundle(db, json(bad))).toEqual({ ok: false, reason: 'BAD_SAMPLES' });
    bad.manifest.channels[0].positionUnit = 'degrees';
    bad.channels[0].samples[0].intensities = [256];
    expect(importSonarBundle(db, json(bad))).toEqual({ ok: false, reason: 'BAD_SAMPLES' });
    db.close();
  });
  it('preserves missing optional fields as unknown', () => {
    const { db } = database();
    const result = importSonarBundle(db, json(fixture));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bundle.manifest.sourceDevice).toBeUndefined();
      expect(result.bundle.manifest.timeBase.origin).toBeUndefined();
      expect(displayUnknown(result.bundle.manifest.sourceDevice)).toBe('unknown');
      expect(displayUnknown(result.bundle.manifest.timeBase.origin)).toBe('unknown');
      expect(listSonarBundles(db)[0]?.manifest.sourceDevice).toBeUndefined();
    }
    db.close();
  });
  it('renders zero-channel and partial-channel states honestly', () => {
    const { db } = database();
    const zero = structuredClone(fixture);
    zero.manifest.id = 'synthetic-zero';
    zero.manifest.channels = [];
    zero.channels = [];
    const result = importSonarBundle(db, json(zero));
    expect(result.ok).toBe(true);
    expect(result.ok && result.indexes).toEqual([]);
    expect(waterfall([])).toEqual({ state: 'empty', columns: [] });
    const partial = structuredClone(fixture);
    partial.manifest.id = 'synthetic-partial';
    partial.channels[0].samples.push({ time: 300 });
    const imported = importSonarBundle(db, json(partial));
    expect(imported.ok).toBe(true);
    expect(waterfall(partial.channels[0].samples).state).toBe('partial');
    db.close();
  });
  it('buckets known intensity input and leaves missing columns missing', () => {
    expect(waterfall([{ intensities: [0, 63, 64, 127, 128, 191, 192, 255] }, {}])).toEqual({
      state: 'partial', columns: [
        { sampleIndex: 0, buckets: [0, 0, 1, 1, 2, 2, 3, 3], partial: false },
        { sampleIndex: 1, buckets: [], partial: true },
      ],
    });
  });
  it('persists annotations across reload and cascades them when a bundle is deleted', () => {
    const { db, path } = database();
    expect(importSonarBundle(db, json(fixture)).ok).toBe(true);
    const annotation = createAnnotation(db, { bundleId: fixture.manifest.id, channelId: 'synthetic-down', label: 'SYNTHETIC note', time: 100, sampleIndex: 0 });
    expect(annotation.id).toMatch(/^[0-9a-f]{32}$/);
    db.close();
    const reopened = openBetterSqlite(path);
    expect(listAnnotations(reopened, fixture.manifest.id, 'synthetic-down')).toEqual([annotation]);
    deleteSonarBundle(reopened, fixture.manifest.id);
    expect(listAnnotations(reopened, fixture.manifest.id, 'synthetic-down')).toEqual([]);
    reopened.close();
  });
  it('fails if any sonar fixture loses synthetic provenance or claims a real vessel', () => {
    for (const name of readdirSync(fixtureDir)) {
      expect(name).toMatch(/^synthetic-.*\.json$/);
      const raw = readFileSync(join(fixtureDir, name), 'utf8');
      const bundle = JSON.parse(raw);
      expect(bundle.manifest.provenance).toBe('synthetic');
      expect(bundle.manifest.recordingLabel).toMatch(/SYNTHETIC/);
      expect(raw).not.toMatch(/real[- ]vessel|actual[- ]vessel|gt56 decoded/i);
    }
  });
});

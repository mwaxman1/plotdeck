import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import { createLibrary } from '../src/db/library';
import { migrate } from '../src/db/migrations';
import {
  buildDiagnosticBundle, COORDINATE_LIKE, DIAGNOSTIC_WITHHELD, diagnosticFileName, diagnosticShare, NO_ERROR_LOG_LINE, plain,
  readDiagnosticInput, TOKEN_LIKE,
} from '../src/diagnostics';
import { createOutbox } from '../src/sync/outbox';

const dir = mkdtempSync(join(tmpdir(), 'plotdeck-diag-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

// Values a diagnostic bundle must never carry. Each is planted in a real library below.
const SECRETS = ['Honey Hole 35.2271', 'sk_test_NOTAREALKEYPLACEHOLDER00000000', '35.22710123', '-75.63400456', 'Miss Wanderer', 'secret-photo.jpg']; // gitleaks:allow

function seeded() {
  const db = openBetterSqlite(join(dir, `${Math.random().toString(36).slice(2)}.db`));
  migrate(db);
  const lib = createLibrary(db);
  lib.marks.add({ name: SECRETS[0]!, kind: 'spot', source: 'gps', position: { lat: 35.22710123, lon: -75.63400456 }, notes: `key ${SECRETS[1]}` });
  const trip = lib.trips.start({ name: 'Trip near -75.63400456', method: 'trolling' });
  const c = lib.catches.record({ tripId: trip, fix: { lat: 35.22710123, lon: -75.63400456, accuracyM: 5, observedAt: '2026-11-25T10:00:00Z' } });
  lib.catches.addMedia({ catchId: c, file: SECRETS[5]!, thumb: 'thumb.jpg', takenAt: '2026-11-25T10:00:00Z' });
  lib.tracks.append(trip, { t: '2026-11-25T10:00:00Z', lat: 35.22710123, lon: -75.63400456, accuracyM: 5, speedMps: 1, courseDeg: 90 });
  lib.routes.commit(lib.routes.create('Route 35.2271'), 'Route 35.2271', [
    { id: 'p1', name: 'A', lat: 35.22710123, lon: -75.63400456 }, { id: 'p2', name: 'B', lat: 35.3, lon: -75.7 },
  ]);
  db.run(`UPDATE boat_profile SET name = ?`, [SECRETS[4]!]);
  const outbox = createOutbox(db);
  outbox.enqueue({ id: '00000000-0000-4000-8000-000000000001', action: 'put', entityType: 'mark', entityId: 'm', payload: {
    id: 'm', name: SECRETS[0]!, kind: 'spot', lat: 35.22710123, lon: -75.63400456, accuracyM: null, observedAt: null, source: 'gps', tags: '', notes: '', createdAt: '2026-11-25T10:00:00Z',
  } });
  db.run(`INSERT INTO chart_packs (id, region_id, version, state, dir, source, manifest_json, created_at, updated_at) VALUES ('inst-1', 'obx-ne-nc', '2026.11.0', 'queued', '/data/user/0/secret/dir', 'src', '{}', 'x', 'x')`);
  for (const s of ['downloading', 'verifying', 'ready']) db.run(`UPDATE chart_packs SET state = ? WHERE id = 'inst-1'`, [s]);
  db.run(`UPDATE chart_packs SET active = 1 WHERE id = 'inst-1'`);
  return db;
}

describe('diagnostic bundle from a real seeded library', () => {
  const db = seeded();
  const input = readDiagnosticInput(db, { appVersion: '0.1.0', buildVariant: 'preview-live' });
  const bundle = buildDiagnosticBundle(input);

  it('reads counts, schema version and the active pack, not contents', () => {
    expect(input.schemaVersion).toBe(db.getVersion());
    expect(input.counts).toMatchObject({ Marks: 1, Trips: 1, Catches: 1, 'Catch photos': 1, 'Track fixes': 1, Routes: 1, 'Route revisions': 1, 'Sonar bundles': 0 });
    expect(input.outbox).toEqual({ pending: 1, sent: 0, failed: 0 });
    expect(input.pack).toEqual({ id: 'obx-ne-nc', version: '2026.11.0' });
    expect(bundle.text).toContain('Marks (count): 1');
    expect(bundle.text).toContain('Outbox pending (count): 1');
    expect(bundle.text).toContain('Chart pack id: obx-ne-nc');
  });

  it('contains no coordinate-like or token-like value and none of the planted names, notes, tokens or files', () => {
    expect(bundle.text).not.toMatch(COORDINATE_LIKE);
    expect(bundle.text).not.toMatch(TOKEN_LIKE);
    for (const secret of SECRETS) expect(bundle.text).not.toContain(secret);
    expect(bundle.text).not.toContain('/data/user');
    expect(JSON.stringify(diagnosticShare(bundle))).not.toMatch(COORDINATE_LIKE);
  });

  it('says there is no error log instead of inventing one', () => {
    expect(bundle.text).toContain(`Recent errors: ${NO_ERROR_LOG_LINE}`);
  });

  it('an unreadable table reads unknown, never zero', () => {
    const broken = seeded();
    broken.exec('DROP TABLE sonar_annotations');
    broken.exec('DROP TABLE sonar_bundles');
    expect(buildDiagnosticBundle(readDiagnosticInput(broken, { appVersion: '0.1.0', buildVariant: 'development' })).text).toContain('Sonar bundles (count): unknown');
  });

  it('with no pack installed says so', () => {
    const empty = openBetterSqlite(join(dir, 'empty.db'));
    migrate(empty);
    const text = buildDiagnosticBundle(readDiagnosticInput(empty, { appVersion: '0.1.0', buildVariant: 'development' })).text;
    expect(text).toContain('Chart pack id: none installed');
    expect(text).toContain('Marks (count): 0');
  });
});

describe('plain: free-form strings cannot smuggle a position or a token', () => {
  it('passes short identifiers and replaces everything else with unknown', () => {
    expect(plain('0.1.0')).toBe('0.1.0');
    expect(plain('preview-live')).toBe('preview-live');
  });
  it.each(['pack 35.22710123', '35.2271', '-75.63400456', 'sk_test_NOTAREALKEYPLACEHOLDER00000000', 'abcdefghijklmnopqrstuvwxyz0123', 'has space', ''])('refuses %j', (v) => { // gitleaks:allow
    expect(plain(v)).toBe('unknown');
  });
  it('carries through the bundle for every identifier field', () => {
    const b = buildDiagnosticBundle({
      appVersion: '-75.63400456', buildVariant: 'sk_test_NOTAREALKEYPLACEHOLDER00000000', schemaVersion: 10, counts: {}, outbox: { pending: 0, sent: 0, failed: 0 }, // gitleaks:allow
      pack: { id: '35.22710123', version: 'AbCdEf0123456789AbCdEf0123' },
    });
    expect(b.text).not.toMatch(COORDINATE_LIKE);
    expect(b.text).not.toMatch(TOKEN_LIKE);
  });
});

describe('share preview and wiring (R14)', () => {
  it('names destination, each field with its value, and what is withheld', () => {
    const share = diagnosticShare(buildDiagnosticBundle({ appVersion: '0.1.0', buildVariant: 'development', schemaVersion: 10, counts: { Marks: 2 }, outbox: { pending: 0, sent: 0, failed: 0 }, pack: null }));
    expect(share.audience).toMatch(/file you choose/);
    expect(share.leaving.find((f) => f.label === 'Marks (count)')?.value).toBe('2');
    expect(share.withheld).toEqual(DIAGNOSTIC_WITHHELD);
    expect(share.withheld.join(' ')).toMatch(/content of every library row.*position.*photo.*Tokens/is);
    expect(share.precision).toBe('No positions are included; the active chart pack region name is');
    expect(diagnosticFileName('2026-11-25T10:00:00Z')).toBe('plotdeck-diagnostics-2026-11-25.txt');
  });

  it('Boat settings only shares what the preview showed, and only after confirm', () => {
    const s = read('app/boat/settings.tsx');
    expect(s).toContain('<DiagnosticsPanel');
    expect(s).toContain('content={bundle === null ? null : diagnosticShare(bundle)}');
    expect(s.indexOf('onConfirm')).toBeLessThan(s.indexOf('shareDiagnosticFile(diagnosticFileName'));
    expect(s).toContain('b.text');
    // the only call that shares is inside onConfirm
    expect(s.match(/shareDiagnosticFile\(/g)).toHaveLength(1);
    // the only columns read: COUNT(*) and the active pack's region id and version
    const selects = [...read('src/diagnostics.ts').matchAll(/SELECT ([^`]*?) FROM/g)].map((m) => m[1]);
    expect(new Set(selects)).toEqual(new Set(['COUNT(*) AS n', 'region_id, version']));
  });
});

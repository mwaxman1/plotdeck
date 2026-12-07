import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { crc32 } from 'node:zlib';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyRestore, BackupError, backupFileName, createZipWriter, exportBackup, previewRestore, stageBackup, type BackupIo, type BackupManifest } from '../src/backup';
import { readMembers, type ByteReader } from '../src/chart/archive';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { createLibrary } from '../src/db/library';
import { migrate, MIGRATIONS } from '../src/db/migrations';
import { createBoatProfileRepo, createSessionRepo, createSettingsRepo } from '../src/db/repositories';
import { attachPhoto, type MediaFiles } from '../src/media';
import { DEFAULT_SETTINGS } from '../src/settings';
import { createOutbox } from '../src/sync/outbox';

const root = join(tmpdir(), `plotdeck-backup-${process.pid}`);
const photo = new Uint8Array(readFileSync(join(__dirname, 'fixtures/media/gps-exif.jpg')));
const open: SqlDb[] = [];
afterEach(() => {
  while (open.length > 0) open.pop()?.close();
});

const io: BackupIo = {
  openDb: openBetterSqlite,
  readFile: (p) => new Uint8Array(readFileSync(p)),
  writeFile: (p, b) => writeFileSync(p, b),
  removeFile: (p) => rmSync(p, { force: true }),
};

let tick = 0;
const clock = () => new Date(Date.UTC(2026, 8, 1) + ++tick * 1000).toISOString();

/** A phone: its own folder with a real SQLite file and a real media folder. */
function phone(migrations = MIGRATIONS) {
  const dir = join(root, Math.random().toString(36).slice(2));
  const mediaDir = join(dir, 'media');
  mkdirSync(mediaDir, { recursive: true });
  const db = openBetterSqlite(join(dir, 'plotdeck.db'));
  migrate(db, migrations);
  open.push(db);
  const media: MediaFiles = {
    write: (name, bytes) => writeFileSync(join(mediaDir, name), bytes),
    read: (name) => new Uint8Array(readFileSync(join(mediaDir, name))),
    remove: (name) => rmSync(join(mediaDir, name), { force: true }),
    list: () => readdirSync(mediaDir),
  };
  return { dir, db, media, mediaDir, lib: createLibrary(db, clock), staged: join(dir, 'staged.db') };
}

/** Every entity kind, with tombstones, a draft, a track, a photo, settings and boat name. */
function seed(p: ReturnType<typeof phone>, label = 'a') {
  const { lib, db } = p;
  const route = lib.routes.create(`Route ${label}`);
  lib.routes.commit(route, `Ledge run ${label}`, [
    { id: 'p1', name: 'A', lat: 35.2, lon: -75.5 },
    { id: 'p2', name: 'B', lat: 35.21, lon: -75.51 },
  ]);
  lib.routes.saveDraft(route, `Ledge run ${label} v2`, [{ id: 'p3', name: 'C', lat: 35.22, lon: -75.52 }]);
  const gone = lib.routes.create(`Old route ${label}`);
  lib.routes.remove(gone);
  lib.marks.add({ name: `Hump ${label}`, kind: 'structure', source: 'entered', position: { lat: 35.1, lon: -75.4 } });
  const deadMark = lib.marks.add({ name: `Gone ${label}`, kind: 'spot', source: 'gps', position: { lat: 35.3, lon: -75.3 }, accuracyM: 5 });
  lib.marks.remove(deadMark);
  const trip = lib.trips.start({ name: `Trip ${label}` }, clock());
  db.transaction(() => {
    for (let i = 0; i < 3; i++) lib.tracks.append(trip, { t: clock(), lat: 35 + i * 1e-4, lon: -75, accuracyM: 4, speedMps: 2, courseDeg: 90 });
  });
  const fish = lib.catches.record({ tripId: trip, fix: { lat: 35.0001, lon: -75, accuracyM: 4, observedAt: clock() } });
  attachPhoto(lib, p.media, fish, photo, 'jpg');
  const lost = lib.catches.record({ tripId: trip, fix: null });
  lib.catches.remove(lost);
  lib.trips.end(trip, clock());
  createSettingsRepo(db).save({ ...DEFAULT_SETTINGS, palette: 'night' });
  createBoatProfileRepo(db).setName(`Boat ${label}`);
  createBoatProfileRepo(db).setDimensions(0.762, 4.2);
  createSessionRepo(db).markOpened();
}

const ENTITY_TABLES = ['routes', 'route_revisions', 'route_drafts', 'marks', 'trips', 'catches', 'track_points', 'catch_media', 'settings', 'boat_profile'];
const dump = (db: SqlDb, tables = ENTITY_TABLES) =>
  Object.fromEntries(tables.filter((t) => db.get(`SELECT 1 FROM sqlite_master WHERE name = ?`, [t])).map((t) => [t, db.all(`SELECT * FROM ${t} ORDER BY 1, 2`)]));
const fullDump = (db: SqlDb) => dump(db, ['session_state', 'chart_packs', ...ENTITY_TABLES]);
const files = (p: ReturnType<typeof phone>) =>
  Object.fromEntries([...p.media.list()].sort().map((n) => [n, createHash('sha256').update(p.media.read(n)).digest('hex')]));

function exportFrom(p: ReturnType<typeof phone>) {
  const chunks: Uint8Array[] = [];
  const result = exportBackup(p.db, p.media, io, join(p.dir, 'snapshot.db'), { write: (b) => chunks.push(b.slice()), close: () => {} }, new Date(Date.UTC(2026, 8, 28, 12)));
  return { ...result, bytes: new Uint8Array(Buffer.concat(chunks)) };
}

const reader = (b: Uint8Array): ByteReader => ({ size: b.length, read: (o, l) => b.subarray(o, Math.min(o + l, b.length)) });

/** Rewrites an archive with an edited manifest (and optionally edited members). */
function rebuild(archive: Uint8Array, edit: (m: BackupManifest) => BackupManifest, member?: (name: string, b: Uint8Array) => Uint8Array | null): Uint8Array {
  const { order, members } = readMembers(reader(archive));
  const body = (n: string) => archive.subarray(members.get(n)!.dataOffset, members.get(n)!.dataOffset + members.get(n)!.size);
  const chunks: Uint8Array[] = [];
  const zip = createZipWriter({ write: (b) => chunks.push(b.slice()), close: () => {} });
  for (const n of order.filter((n) => n !== 'manifest.json')) {
    const b = member ? member(n, body(n)) : body(n);
    if (b !== null) zip.add(n, b);
  }
  zip.add('manifest.json', new TextEncoder().encode(JSON.stringify(edit(JSON.parse(new TextDecoder().decode(body('manifest.json')))))));
  zip.finish();
  return new Uint8Array(Buffer.concat(chunks));
}

/** Staging must refuse, leaving the live phone byte-identical and no staged file behind. */
function expectRefused(p: ReturnType<typeof phone>, archive: Uint8Array, message: RegExp) {
  const before = { rows: fullDump(p.db), files: files(p) };
  expect(() => stageBackup(reader(archive), io, p.staged)).toThrow(message);
  expect(() => stageBackup(reader(archive), io, p.staged)).toThrow(BackupError);
  expect({ rows: fullDump(p.db), files: files(p) }).toEqual(before);
  expect(existsSync(p.staged)).toBe(false);
}

describe('export', () => {
  it('writes one dated ZIP with the database, photos and a manifest of schema, counts and hashes', () => {
    const p = phone();
    seed(p);
    const out = exportFrom(p);
    expect(backupFileName(new Date(2026, 8, 28, 23, 59))).toBe('plotdeck-backup-2026-09-28.zip');
    expect(out.sha256).toBe(createHash('sha256').update(out.bytes).digest('hex'));
    expect(out.size).toBe(out.bytes.length);
    const m = out.manifest;
    expect(m.schemaVersion).toBe(MIGRATIONS.length);
    expect(m.createdAt).toBe('2026-09-28T12:00:00.000Z');
    expect(m.counts).toMatchObject({ routes: 2, route_revisions: 1, route_drafts: 2, marks: 2, trips: 1, catches: 2, track_points: 3, catch_media: 1, settings: 1, boat_profile: 1 });
    expect(m.files.map((f) => f.path).sort()).toEqual(['plotdeck.db', ...p.media.list().map((n) => `media/${n}`)].sort());
    const { order } = readMembers(reader(out.bytes));
    expect(order[order.length - 1]).toBe('manifest.json');
    expect(existsSync(join(p.dir, 'snapshot.db'))).toBe(false);
    // A standard ZIP: every local header carries the member's real CRC-32, so unzip tools accept it.
    for (const f of m.files) {
      const body = member(out.bytes, f.path);
      const header = members(out.bytes).get(f.path)!.dataOffset - 30 - Buffer.byteLength(f.path);
      expect(Buffer.from(out.bytes).readUInt32LE(header + 14)).toBe(crc32(body));
      expect(sha(body)).toBe(f.sha256);
    }
  });
});

describe('backup share preview (rule R14)', () => {
  it('lists every library table and media file the written backup actually holds, and says positions are exact', async () => {
    const { backupShare } = await import('../src/backupPreview');
    const p = phone();
    seed(p);
    const out = exportFrom(p);
    const content = backupShare(out.manifest, out.size);
    const listed = content.leaving.map((f) => f.label);
    // Every counted table except device-only, settings and boat profile rows has its own line.
    // The file is the whole snapshot: every counted table except settings and boat profile
    // (described together in one row) must have its own line, device tables included.
    const tables = Object.keys(out.manifest.counts).filter((t) => !['settings', 'boat_profile'].includes(t));
    const words = await import('../src/backupPreview').then((m) => m.BACKUP_TABLE_WORDS);
    for (const t of tables) expect(words[t], `backup table ${t} has no preview line`).toBeDefined();
    for (const t of tables) expect(listed).toContain(words[t]);
    expect(content.withheld.join(' ')).not.toMatch(/session|install record|outbox/);
    for (const [table, word] of [['marks', 'marks'], ['catches', 'catches'], ['track_points', 'track fixes'], ['catch_media', 'catch photos']] as const) {
      expect(content.leaving.find((f) => f.label === word)?.value).toBe(`${out.manifest.counts[table]} rows (deleted items included)`);
    }
    expect(content.leaving.find((f) => f.label === 'photo and media files')?.value).toBe(`${p.media.list().length} files, originals with their metadata`);
    expect(content.precision).toContain('exact');
    expect(content.action).toBe('Save backup file');
  });

  it('Boat settings shares the backup only from the preview confirm', () => {
    const settings = readFileSync(join(__dirname, '../app/boat/settings.tsx'), 'utf8');
    const expo = readFileSync(join(__dirname, '../src/expoBackup.ts'), 'utf8');
    expect(expo.match(/Sharing\.shareAsync\(/g)?.length).toBe(1);
    expect(expo).toMatch(/export async function shareBackup\(uri: string\)[\s\S]*Sharing\.shareAsync/);
    expect(settings.match(/shareBackup\(/g)?.length).toBe(1);
    expect(settings.indexOf('void confirmShare(toShare.uri)')).toBeGreaterThan(settings.indexOf('<SharePreview\n        content={toShare === null'));
  });
});

describe('restore', () => {
  it('restores pending deletes with tombstones on replace, but keeps the live queue on merge', () => {
    const a = phone();
    const id = a.lib.marks.add({ name: 'Synthetic pending delete', kind: 'spot', source: 'entered', position: { lat: 40, lon: -70 } });
    const opId = createOutbox(a.db).newId();
    createOutbox(a.db).enqueue({ id: opId, action: 'delete', entityType: 'mark', entityId: id });
    const archive = exportFrom(a).bytes;

    const replaced = phone();
    const staged = stageBackup(reader(archive), io, replaced.staged);
    applyRestore(replaced.db, staged, replaced.media, 'replace');
    expect(createOutbox(replaced.db).get(opId)).toMatchObject({ state: 'pending', entityId: id });
    expect(replaced.db.get('SELECT deleted_at FROM marks WHERE id = ?', [id])?.['deleted_at']).toBeTruthy();

    const merged = phone();
    const stagedMerge = stageBackup(reader(archive), io, merged.staged);
    applyRestore(merged.db, stagedMerge, merged.media, 'merge');
    expect(createOutbox(merged.db).get(opId)).toBeUndefined();
    expect(merged.db.get('SELECT deleted_at FROM marks WHERE id = ?', [id])?.['deleted_at']).toBeTruthy();
  });

  it('round-trips backup → wipe → replace with every entity, tombstone and photo intact', () => {
    const a = phone();
    seed(a);
    const { bytes, manifest } = exportFrom(a);

    const b = phone(); // the wiped phone
    const bSession = fullDump(b.db)['session_state'];
    const staged = stageBackup(reader(bytes), io, b.staged);
    const preview = previewRestore(b.db, staged);
    expect(preview.replace.find((c) => c.table === 'marks')).toEqual({ table: 'marks', live: 0, backup: 2, after: 2 });
    const done = applyRestore(b.db, staged, b.media, 'replace');
    staged.discard();

    expect(done).toEqual(preview.replace);
    expect(dump(b.db)).toEqual(dump(a.db));
    expect(files(b)).toEqual(files(a));
    for (const c of done) expect(c.after).toBe(manifest.counts[c.table]);
    // tombstones came back as tombstones
    expect(b.db.get(`SELECT COUNT(*) AS n FROM marks WHERE deleted_at IS NOT NULL`)).toEqual({ n: 1 });
    expect(b.db.get(`SELECT COUNT(*) AS n FROM catches WHERE deleted_at IS NOT NULL`)).toEqual({ n: 1 });
    expect(b.db.get(`SELECT COUNT(*) AS n FROM routes WHERE deleted_at IS NOT NULL`)).toEqual({ n: 1 });
    expect(createLibrary(b.db).marks.list()).toHaveLength(1);
    // device-local state is this phone's, and the schema's guards are back in force
    expect(fullDump(b.db)['session_state']).toEqual(bSession);
    expect(() => b.db.run(`DELETE FROM route_revisions`)).toThrow(/immutable/);
    expect(() => b.db.run(`DELETE FROM track_points`)).toThrow(/immutable/);
    expect(existsSync(b.staged)).toBe(false);
  });

  it('replace and merge produce exactly the counts the preview promised', () => {
    const a = phone();
    seed(a, 'a');
    const { bytes } = exportFrom(a);

    const merged = phone();
    seed(merged, 'b');
    // One entity the phone already has from the backup: merge keeps its live version.
    const sharedMark = a.db.get(`SELECT * FROM marks WHERE deleted_at IS NULL`)!;
    merged.db.run(
      `INSERT INTO marks (id, name, kind, lat, lon, source, created_at, updated_at) VALUES (?, 'Renamed here', 'spot', 35, -75, 'entered', ?, ?)`,
      [String(sharedMark['id']), clock(), clock()],
    );
    const staged = stageBackup(reader(bytes), io, merged.staged);
    const preview = previewRestore(merged.db, staged);
    const row = (mode: 'merge' | 'replace', t: string) => preview[mode].find((c) => c.table === t)!;
    expect(row('merge', 'marks')).toEqual({ table: 'marks', live: 3, backup: 2, after: 4 });
    expect(row('merge', 'trips')).toEqual({ table: 'trips', live: 1, backup: 1, after: 2 });
    expect(row('merge', 'track_points')).toEqual({ table: 'track_points', live: 3, backup: 3, after: 6 });
    expect(row('merge', 'settings').after).toBe(1);
    expect(row('replace', 'marks')).toEqual({ table: 'marks', live: 3, backup: 2, after: 2 });

    const liveSettings = dump(merged.db)['settings'];
    expect(applyRestore(merged.db, staged, merged.media, 'merge')).toEqual(preview.merge);
    for (const c of preview.merge) expect(merged.db.get(`SELECT COUNT(*) AS n FROM ${c.table}`)).toEqual({ n: c.after });
    expect(merged.db.get(`SELECT name FROM marks WHERE id = ?`, [String(sharedMark['id'])])).toEqual({ name: 'Renamed here' });
    expect(dump(merged.db)['settings']).toEqual(liveSettings);
    // tombstoned entities new to this phone arrive as tombstones
    expect(merged.db.get(`SELECT deleted_at IS NOT NULL AS d FROM marks WHERE name = 'Gone a'`)).toEqual({ d: 1 });
    expect(merged.media.list()).toHaveLength(2 * 2); // each catch photo + its thumbnail

    const replaced = phone();
    seed(replaced, 'c');
    const staged2 = stageBackup(reader(bytes), io, replaced.staged);
    const promised = previewRestore(replaced.db, staged2).replace;
    expect(applyRestore(replaced.db, staged2, replaced.media, 'replace')).toEqual(promised);
    expect(dump(replaced.db)).toEqual(dump(a.db));
    expect(files(replaced)).toEqual(files(a)); // phone c's own photo went with its rows
  });

  it('restores an older-schema backup by running the migrations forward', () => {
    const old = phone(MIGRATIONS.slice(0, 5)); // before catch tags, raw-track triggers and media
    old.db.run(`INSERT INTO trips (id, name, started_at, ended_at, created_at, updated_at) VALUES ('t1', 'Old trip', 'x', 'y', 'x', 'y')`);
    old.db.run(`INSERT INTO catches (id, trip_id, captured_at, species, created_at, updated_at) VALUES ('c1', 't1', 'x', 'drum', 'x', 'y')`);
    old.db.run(`INSERT INTO track_points (trip_id, t, lat, lon) VALUES ('t1', 'x', 35, -75)`);
    const { bytes, manifest } = exportFrom({ ...old, media: { ...old.media, read: () => new Uint8Array() } });
    expect(manifest.schemaVersion).toBe(5);
    expect(manifest.counts['catch_media']).toBeUndefined();

    const b = phone();
    const staged = stageBackup(reader(bytes), io, b.staged);
    applyRestore(b.db, staged, b.media, 'replace');
    expect(b.db.getVersion()).toBe(MIGRATIONS.length);
    expect(b.db.get(`SELECT species, tags FROM catches WHERE id = 'c1'`)).toEqual({ species: 'drum', tags: '' });
    expect(b.db.get(`SELECT COUNT(*) AS n FROM track_points`)).toEqual({ n: 1 });
    expect(() => b.db.run(`DELETE FROM track_points`)).toThrow(/immutable/);
  });

  it('round-trips hull and air draft, and restores a pre-dimensions backup with both unknown', () => {
    const a = phone();
    seed(a);
    const b = phone();
    applyRestore(b.db, stageBackup(reader(exportFrom(a).bytes), io, b.staged), b.media, 'replace');
    expect(createBoatProfileRepo(b.db).get()).toEqual({ name: 'Boat a', hullDraftM: 0.762, airDraftM: 4.2 });

    const old = phone(MIGRATIONS.slice(0, 9)); // before boat_profile gained its dimension columns
    old.db.run(`INSERT INTO boat_profile (id, name, updated_at) VALUES (1, 'Old boat', 'x')`);
    const c = phone();
    c.db.run(`INSERT INTO boat_profile (id, name, hull_draft_m, updated_at) VALUES (1, 'live', 0.5, 'x')`);
    applyRestore(c.db, stageBackup(reader(exportFrom(old).bytes), io, c.staged), c.media, 'replace');
    expect(createBoatProfileRepo(c.db).get()).toEqual({ name: 'Old boat', hullDraftM: null, airDraftM: null });
  });

  it('refuses a backup from a newer schema', () => {
    const a = phone();
    seed(a);
    const newer = MIGRATIONS.length + 1;
    // Database and manifest agree on the newer version, so only the version gate can refuse it.
    const orig = exportFrom(a).bytes;
    const newDb = member(orig, 'plotdeck.db').slice();
    new DataView(newDb.buffer).setUint32(60, newer); // SQLite header: user_version, big-endian
    const bumped = rebuild(
      orig,
      (m) => ({ ...m, schemaVersion: newer, files: m.files.map((f) => (f.path === 'plotdeck.db' ? { ...f, sha256: sha(newDb) } : f)) }),
      (name, body) => (name === 'plotdeck.db' ? newDb : body),
    );
    const b = phone();
    seed(b, 'b');
    expectRefused(b, bumped, /newer app/);
  });

  it('refuses a manifest whose schema version does not match the database', () => {
    const a = phone();
    seed(a);
    const b = phone();
    expectRefused(b, rebuild(exportFrom(a).bytes, (m) => ({ ...m, schemaVersion: m.schemaVersion - 1 })), /schema version mismatch/);
  });

  it('refuses truncated, corrupt, incomplete and foreign archives with live data untouched', () => {
    const a = phone();
    seed(a);
    const { bytes } = exportFrom(a);
    const b = phone();
    seed(b, 'b');
    for (const cut of [bytes.length - 1, bytes.length - 30, Math.floor(bytes.length / 2), 100, 0]) expectRefused(b, bytes.subarray(0, cut), /truncated|not a complete archive|damaged|missing|unreadable/);
    const db = members(bytes).get('plotdeck.db')!;
    const flipped = bytes.slice();
    flipped[db.dataOffset + 5000]! ^= 0xff;
    expectRefused(b, flipped, /plotdeck\.db is corrupt/);
    expectRefused(b, rebuild(bytes, (m) => ({ ...m, files: m.files.filter((f) => !f.path.startsWith('media/')) })), /unlisted member media\//);
    expectRefused(b, rebuild(bytes, (m) => ({ ...m, counts: { ...m.counts, marks: 7 } })), /row counts/);
    const noPhotos = (m: BackupManifest) => ({ ...m, files: m.files.filter((f) => !f.path.startsWith('media/')) });
    expectRefused(b, rebuild(bytes, noPhotos, (n, body) => (n.startsWith('media/') ? null : body)), /photos do not match/);
    expectRefused(b, rebuild(bytes, (m) => ({ ...m, format: 'plotpack' as never })), /not a PlotDeck backup/);
  });

  it('rolls the whole swap back when the post-restore check fails, leaving live data intact', () => {
    const a = phone();
    seed(a);
    const b = phone();
    seed(b, 'b');
    const staged = stageBackup(reader(exportFrom(a).bytes), io, b.staged);
    // Something damages the staged copy after verification: a catch pointing at no trip.
    const raw = openBetterSqlite(b.staged);
    raw.exec(`PRAGMA foreign_keys = OFF`);
    raw.run(`INSERT INTO catches (id, trip_id, captured_at, created_at, updated_at) VALUES ('orphan', 'no-such-trip', 'x', 'x', 'x')`);
    raw.close();
    const before = { rows: fullDump(b.db), files: files(b) };
    for (const mode of ['replace', 'merge'] as const) {
      expect(() => applyRestore(b.db, staged, b.media, mode)).toThrow(/broken references.*nothing was changed/);
      expect({ rows: fullDump(b.db), files: files(b) }).toEqual(before);
    }
    // A staged copy altered after verification (an extra, well-formed row) no longer matches its manifest.
    const raw2 = openBetterSqlite(b.staged);
    raw2.run(`DELETE FROM catches WHERE id = 'orphan'`);
    raw2.run(`INSERT INTO marks (id, name, kind, lat, lon, source, created_at, updated_at) VALUES ('extra', 'x', 'spot', 35, -75, 'entered', 'x', 'x')`);
    raw2.close();
    for (const mode of ['replace', 'merge'] as const) {
      expect(() => applyRestore(b.db, staged, b.media, mode)).toThrow(/marks has 3 rows where the backup lists 2; nothing was changed/);
      expect({ rows: fullDump(b.db), files: files(b) }).toEqual(before);
    }
    expect(() => b.db.run(`DELETE FROM route_revisions`)).toThrow(/immutable/);
    expect(b.db.all(`PRAGMA database_list`).map((r) => r['name'])).toEqual(['main']);
  });

  it('refuses to overwrite a different photo that has the same name', () => {
    const a = phone();
    seed(a);
    const staged = stageBackup(reader(exportFrom(a).bytes), io, join(a.dir, 'staged.db'));
    const b = phone();
    const [name] = staged.media.keys();
    b.media.write(name!, new Uint8Array([1, 2, 3]));
    expect(() => applyRestore(b.db, staged, b.media, 'replace')).toThrow(/different photo/);
    expect(b.media.list()).toEqual([name]);
    expect(b.db.get(`SELECT COUNT(*) AS n FROM marks`)).toEqual({ n: 0 });
  });
});

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const members = (b: Uint8Array) => readMembers(reader(b)).members;
function member(archive: Uint8Array, name: string): Uint8Array {
  const m = members(archive).get(name)!;
  return archive.subarray(m.dataOffset, m.dataOffset + m.size);
}

describe('a cancelled backup does not linger', () => {
  it('Cancel on the preview deletes the written file', () => {
    const settings = readFileSync(join(__dirname, '../app/boat/settings.tsx'), 'utf8');
    expect(settings).toMatch(/onCancel=\{\(\) => \{\n\s*if \(toShare !== null\) discardBackup\(toShare\.uri\);/);
  });
});

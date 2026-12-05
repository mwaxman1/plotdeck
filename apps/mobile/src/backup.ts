/**
 * Local backup and restore. A backup is one stored ZIP (the same container the chart-pack
 * reader handles): `plotdeck.db`, a `VACUUM INTO` snapshot holding every library table plus
 * settings and boat profile; `media/<name>` for each attached photo and thumbnail; and
 * `manifest.json` last, with the schema version, per-table row counts and member sha256.
 *
 * Restore is fail-closed. Every member hash, the schema version and the staged copy
 * (integrity, foreign keys, counts vs manifest) are checked before anything live is touched.
 * The swap is one SQLite transaction on the live connection: a failed post-check or an
 * interrupted process rolls back to the untouched live data.
 */
import { ArchiveError, readMembers, type ByteReader, type ByteSink } from './chart/archive';
import { createSha256, sha256Hex } from './chart/sha256';
import type { SqlDb } from './db/driver';
import { createLibrary } from './db/library';
import { migrate, MIGRATIONS } from './db/migrations';
import { sweepOrphanMedia, type MediaFiles } from './media';

export class BackupError extends Error {}

export const BACKUP_FORMAT = 'plotdeck-backup';
const DB_MEMBER = 'plotdeck.db';
const MANIFEST = 'manifest.json';
const LATEST_SCHEMA = MIGRATIONS[MIGRATIONS.length - 1]!.version;
const CHUNK = 1 << 20;

/** This phone's own state: kept as-is by a restore (installed chart packs, boot bookkeeping). */
const DEVICE_TABLES = new Set(['session_state', 'chart_packs']);
/**
 * Merge adds whole entities the phone does not have; anything already here keeps its live
 * version. Child rows come along only with a new parent. Settings and boat profile stay live.
 * Every restorable table must appear here or in MERGE_KEEPS_LIVE.
 */
const MERGE_ADDS: Readonly<Record<string, string>> = {
  route_revisions: 'route_id NOT IN (SELECT id FROM main.routes)',
  route_drafts: 'route_id NOT IN (SELECT id FROM main.routes)',
  track_points: 'trip_id NOT IN (SELECT id FROM main.trips)',
  catch_media: 'catch_id NOT IN (SELECT id FROM main.catches)',
  sonar_annotations: 'bundle_id NOT IN (SELECT id FROM main.sonar_bundles)',
  sonar_bundles: 'id NOT IN (SELECT id FROM main.sonar_bundles)',
  routes: 'id NOT IN (SELECT id FROM main.routes)',
  marks: 'id NOT IN (SELECT id FROM main.marks)',
  trips: 'id NOT IN (SELECT id FROM main.trips)',
  catches: 'id NOT IN (SELECT id FROM main.catches)',
};
// ponytail: merge keeps this phone's sync state; reconcile imported rows if cross-device restore becomes a sync feature.
const MERGE_KEEPS_LIVE = new Set(['settings', 'boat_profile', 'sync_outbox', 'sync_conflicts']);

export interface BackupFile {
  readonly path: string;
  readonly size: number;
  readonly sha256: string;
}

export interface BackupManifest {
  readonly format: typeof BACKUP_FORMAT;
  readonly formatVersion: 1;
  readonly createdAt: string;
  readonly schemaVersion: number;
  /** rows per table in the snapshot, tombstoned rows included */
  readonly counts: Readonly<Record<string, number>>;
  readonly files: readonly BackupFile[];
}

/** Plain filesystem paths (not URIs): SQLite opens, attaches and vacuums into them. */
export interface BackupIo {
  openDb(path: string): SqlDb;
  readFile(path: string): Uint8Array;
  writeFile(path: string, bytes: Uint8Array): void;
  /** no-op when missing */
  removeFile(path: string): void;
}

const utf8 = (s: string) => new TextEncoder().encode(s);
const q = (name: string) => `"${name.replaceAll('"', '""')}"`;

// ---- stored ZIP writer -------------------------------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function record(size: number, fill: (v: DataView) => void): Uint8Array {
  const b = new Uint8Array(size);
  fill(new DataView(b.buffer));
  return b;
}

/** Stored (uncompressed, no ZIP64) ZIP streamed to `sink`; sha256 covers every byte written. */
export function createZipWriter(sink: ByteSink) {
  const hash = createSha256();
  const central: Uint8Array[] = [];
  let offset = 0;
  const put = (b: Uint8Array) => {
    sink.write(b);
    hash.update(b);
    offset += b.length;
  };
  return {
    add(name: string, data: Uint8Array): void {
      if (central.length >= 0xfffe || offset + data.length > 0xfffffff0) throw new BackupError('backup is too large for a ZIP without ZIP64');
      const n = utf8(name);
      const crc = crc32(data);
      const at = offset;
      // version 2.0, UTF-8 names, stored, DOS date 1980-01-01 (the real time is in the manifest)
      const common = (v: DataView, o: number) => {
        v.setUint16(o, 20, true);
        v.setUint16(o + 2, 0x0800, true);
        v.setUint16(o + 6, 0, true);
        v.setUint16(o + 8, 0x21, true);
        v.setUint32(o + 10, crc, true);
        v.setUint32(o + 14, data.length, true);
        v.setUint32(o + 18, data.length, true);
        v.setUint16(o + 22, n.length, true);
      };
      const local = record(30 + n.length, (v) => {
        v.setUint32(0, 0x04034b50, true);
        common(v, 4);
      });
      local.set(n, 30);
      const dir = record(46 + n.length, (v) => {
        v.setUint32(0, 0x02014b50, true);
        v.setUint16(4, 20, true);
        common(v, 6);
        v.setUint32(42, at, true);
      });
      dir.set(n, 46);
      central.push(dir);
      put(local);
      put(data);
    },
    finish(): { readonly size: number; readonly sha256: string } {
      const cdOffset = offset;
      for (const d of central) put(d);
      put(
        record(22, (v) => {
          v.setUint32(0, 0x06054b50, true);
          v.setUint16(8, central.length, true);
          v.setUint16(10, central.length, true);
          v.setUint32(12, offset - cdOffset, true);
          v.setUint32(16, cdOffset, true);
        }),
      );
      sink.close();
      return { size: offset, sha256: hash.digest() };
    },
  };
}

// ---- export ------------------------------------------------------------------------------

const tables = (db: SqlDb, schema = 'main'): string[] =>
  db
    .all(`SELECT name FROM ${schema}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`)
    .map((r) => String(r['name']));

const count = (db: SqlDb, table: string, schema = 'main', where = '1'): number =>
  Number(db.get(`SELECT COUNT(*) AS n FROM ${schema}.${q(table)} WHERE ${where}`)?.['n']);

const referencedMedia = (db: SqlDb): string[] =>
  tables(db).includes('catch_media')
    ? db.all(`SELECT file AS name FROM catch_media UNION SELECT thumb FROM catch_media WHERE thumb IS NOT NULL ORDER BY name`).map((r) => String(r['name']))
    : [];

/**
 * Writes the full backup to `out`. The snapshot is taken with VACUUM INTO, so it is one
 * consistent copy of the live database; counts and media names are read from that copy.
 */
export function exportBackup(
  live: SqlDb,
  media: Pick<MediaFiles, 'read'>,
  io: BackupIo,
  snapshotPath: string,
  out: ByteSink,
  now = new Date(),
): { readonly manifest: BackupManifest; readonly size: number; readonly sha256: string } {
  io.removeFile(snapshotPath);
  live.run(`VACUUM INTO ?`, [snapshotPath]);
  try {
    const snap = io.openDb(snapshotPath);
    let schemaVersion: number;
    let counts: Record<string, number>;
    let names: string[];
    try {
      schemaVersion = snap.getVersion();
      counts = Object.fromEntries(tables(snap).map((t) => [t, count(snap, t)]));
      names = referencedMedia(snap);
    } finally {
      snap.close();
    }
    const zip = createZipWriter(out);
    const files: BackupFile[] = [];
    const add = (path: string, bytes: Uint8Array) => {
      zip.add(path, bytes);
      files.push({ path, size: bytes.length, sha256: sha256Hex(bytes) });
    };
    add(DB_MEMBER, io.readFile(snapshotPath));
    for (const name of names) add(`media/${name}`, media.read(name));
    const manifest: BackupManifest = { format: BACKUP_FORMAT, formatVersion: 1, createdAt: now.toISOString(), schemaVersion, counts, files };
    zip.add(MANIFEST, utf8(JSON.stringify(manifest, null, 2)));
    return { manifest, ...zip.finish() };
  } finally {
    io.removeFile(snapshotPath);
  }
}

/** `plotdeck-backup-2026-09-28.zip` in local time. */
export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `plotdeck-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.zip`;
}

// ---- restore -----------------------------------------------------------------------------

function parseManifest(raw: unknown): BackupManifest {
  const m = raw as Partial<BackupManifest> | null;
  const ok =
    typeof m === 'object' && m !== null &&
    m.format === BACKUP_FORMAT && m.formatVersion === 1 &&
    typeof m.createdAt === 'string' &&
    Number.isInteger(m.schemaVersion) &&
    typeof m.counts === 'object' && m.counts !== null &&
    Object.values(m.counts).every((n) => Number.isInteger(n) && n >= 0) &&
    Array.isArray(m.files) &&
    m.files.every((f) => typeof f?.path === 'string' && Number.isInteger(f.size) && /^[0-9a-f]{64}$/.test(String(f.sha256)));
  if (!ok) throw new BackupError('not a PlotDeck backup (manifest missing fields or wrong format)');
  return m as BackupManifest;
}

function checkDb(db: SqlDb, label: string): void {
  const integrity = db.all(`PRAGMA integrity_check`).map((r) => Object.values(r)[0]);
  if (integrity.length !== 1 || integrity[0] !== 'ok') throw new BackupError(`${label} failed the integrity check: ${String(integrity[0])}`);
  const fk = db.all(`PRAGMA foreign_key_check`);
  if (fk.length > 0) throw new BackupError(`${label} has ${fk.length} broken references (first in ${String(fk[0]?.['table'])})`);
}

export interface StagedBackup {
  readonly manifest: BackupManifest;
  /** verified, migrated copy of the backup's database, outside the live one */
  readonly stagedPath: string;
  /** bytes of `media/<name>` members, already hash-verified */
  readonly media: ReadonlyMap<string, () => Uint8Array>;
  discard(): void;
}

/**
 * Verifies the whole archive and builds the staged database. Throws BackupError, having
 * touched nothing but `stagedPath`, when: the file is truncated or not a backup, a member is
 * missing, extra or fails its sha256, the backup comes from a newer app, the database's
 * schema version differs from the manifest's, or the staged copy fails integrity, foreign
 * keys, row counts or media references.
 */
export function stageBackup(reader: ByteReader, io: BackupIo, stagedPath: string): StagedBackup {
  let dir: ReturnType<typeof readMembers>;
  try {
    dir = readMembers(reader);
  } catch (e) {
    throw new BackupError(e instanceof ArchiveError ? e.message : `archive unreadable: ${String(e)}`);
  }
  const bytes = (path: string): Uint8Array => {
    const m = dir.members.get(path);
    if (m === undefined) throw new BackupError(`missing member ${path}`);
    const b = reader.read(m.dataOffset, m.size);
    if (b.length !== m.size) throw new BackupError('archive is truncated');
    return b;
  };
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes(MANIFEST)));
  } catch (e) {
    throw e instanceof BackupError ? e : new BackupError('manifest.json is unreadable');
  }
  const manifest = parseManifest(raw);

  // Integrity gate: exactly the listed members, each at its listed size and sha256.
  const listed = new Set(manifest.files.map((f) => f.path));
  for (const name of dir.order) if (name !== MANIFEST && !listed.has(name)) throw new BackupError(`unlisted member ${name}`);
  for (const f of manifest.files) {
    const m = dir.members.get(f.path);
    if (m === undefined) throw new BackupError(`missing member ${f.path}`);
    if (m.size !== f.size) throw new BackupError(`size mismatch for ${f.path}`);
    const h = createSha256();
    for (let off = 0; off < m.size; off += CHUNK) {
      const len = Math.min(CHUNK, m.size - off);
      const chunk = reader.read(m.dataOffset + off, len);
      if (chunk.length !== len) throw new BackupError('archive is truncated');
      h.update(chunk);
    }
    if (h.digest() !== f.sha256) throw new BackupError(`${f.path} is corrupt (sha256 mismatch)`);
  }
  if (!listed.has(DB_MEMBER)) throw new BackupError('backup has no database');

  // Version gate: never open a schema this app cannot migrate from.
  if (manifest.schemaVersion > LATEST_SCHEMA) {
    throw new BackupError(`backup is from a newer app (schema ${manifest.schemaVersion}; this app knows ${LATEST_SCHEMA})`);
  }
  if (manifest.schemaVersion < 1) throw new BackupError(`backup schema version ${manifest.schemaVersion} is not valid`);

  const media = new Map<string, () => Uint8Array>();
  for (const f of manifest.files) if (f.path.startsWith('media/')) media.set(f.path.slice(6), () => bytes(f.path));

  io.removeFile(stagedPath);
  try {
    io.writeFile(stagedPath, bytes(DB_MEMBER));
    const db = io.openDb(stagedPath);
    try {
      if (db.getVersion() !== manifest.schemaVersion) {
        throw new BackupError(`schema version mismatch: manifest says ${manifest.schemaVersion}, database is ${db.getVersion()}`);
      }
      checkDb(db, 'backup database');
      const found = tables(db);
      const expected = Object.keys(manifest.counts).sort();
      if (found.join() !== expected.join() || found.some((t) => count(db, t) !== manifest.counts[t])) {
        throw new BackupError('backup database row counts do not match its manifest');
      }
      const refs = referencedMedia(db);
      if (refs.join('\n') !== [...media.keys()].sort().join('\n')) throw new BackupError('backup photos do not match the catches that reference them');
      migrate(db);
      checkDb(db, 'migrated backup database');
    } finally {
      db.close();
    }
  } catch (e) {
    io.removeFile(stagedPath);
    throw e;
  }
  return { manifest, stagedPath, media, discard: () => io.removeFile(stagedPath) };
}

export type RestoreMode = 'replace' | 'merge';

/** One restorable table: rows now, rows in the backup, rows after this mode is applied. */
export interface EntityChange {
  readonly table: string;
  readonly live: number;
  readonly backup: number;
  readonly after: number;
}

function withStaged<T>(live: SqlDb, path: string, fn: () => T): T {
  live.run(`ATTACH DATABASE ? AS staged`, [path]);
  try {
    return fn();
  } finally {
    live.exec(`DETACH DATABASE staged`);
  }
}

function restorable(live: SqlDb): string[] {
  const own = tables(live).filter((t) => !DEVICE_TABLES.has(t));
  const theirs = tables(live, 'staged').filter((t) => !DEVICE_TABLES.has(t));
  if (own.join() !== theirs.join()) throw new BackupError('staged backup does not have this app’s tables');
  for (const t of own) {
    const cols = (s: string) => live.all(`PRAGMA ${s}.table_info(${q(t)})`).map((r) => String(r['name'])).join();
    if (cols('main') !== cols('staged')) throw new BackupError(`staged backup table ${t} differs from this app’s`);
    if (MERGE_ADDS[t] === undefined && !MERGE_KEEPS_LIVE.has(t)) throw new BackupError(`no merge rule for table ${t}`);
  }
  return own;
}

function changes(live: SqlDb, mode: RestoreMode): EntityChange[] {
  return restorable(live).map((table) => {
    const now = count(live, table);
    const backup = count(live, table, 'staged');
    const where = MERGE_ADDS[table];
    const after = mode === 'replace' ? backup : now + (where === undefined ? 0 : count(live, table, 'staged', where));
    return { table, live: now, backup, after };
  });
}

/** What each mode will do, per table. Reads only; nothing live changes. */
export function previewRestore(live: SqlDb, staged: StagedBackup): Record<RestoreMode, EntityChange[]> {
  return withStaged(live, staged.stagedPath, () => ({ replace: changes(live, 'replace'), merge: changes(live, 'merge') }));
}

/**
 * Applies a verified staged backup. Photos are copied into the media folder first (an
 * existing file of the same name must be identical); then one transaction swaps or merges
 * the rows and re-checks foreign keys and row counts against the manifest before committing. Any failure rolls the transaction back; photos no row references are swept.
 */
export function applyRestore(live: SqlDb, staged: StagedBackup, media: MediaFiles, mode: RestoreMode): EntityChange[] {
  const present = new Set(media.list());
  const incoming = [...staged.media].map(([name, read]) => ({ name, bytes: read() }));
  for (const { name, bytes } of incoming) {
    if (present.has(name) && sha256Hex(media.read(name)) !== sha256Hex(bytes)) throw new BackupError(`a different photo named ${name} is already on this phone`);
  }
  try {
    for (const { name, bytes } of incoming) if (!present.has(name)) media.write(name, bytes);
    return withStaged(live, staged.stagedPath, () => {
      const plan = changes(live, mode);
      const triggers = live.all(`SELECT name, sql FROM main.sqlite_master WHERE type = 'trigger'`);
      // Staging-swap guard: all of this commits together or not at all.
      live.transaction(() => {
        live.exec(`PRAGMA defer_foreign_keys = ON`);
        const cols = (t: string) => live.all(`PRAGMA main.table_info(${q(t)})`).map((r) => q(String(r['name']))).join(', ');
        if (mode === 'replace') {
          // The immutability triggers guard edits; a whole-library replace is not an edit.
          for (const tr of triggers) live.exec(`DROP TRIGGER main.${q(String(tr['name']))}`);
          for (const { table } of plan) live.exec(`DELETE FROM main.${q(table)}`);
          for (const { table } of plan) live.exec(`INSERT INTO main.${q(table)} (${cols(table)}) SELECT ${cols(table)} FROM staged.${q(table)}`);
          for (const tr of triggers) live.exec(String(tr['sql']));
        } else {
          for (const { table } of plan) {
            const where = MERGE_ADDS[table];
            if (where !== undefined) live.exec(`INSERT INTO main.${q(table)} (${cols(table)}) SELECT ${cols(table)} FROM staged.${q(table)} WHERE ${where}`);
          }
        }
        const fk = live.all(`PRAGMA main.foreign_key_check`);
        if (fk.length > 0) throw new BackupError(`restore would leave ${fk.length} broken references (first in ${String(fk[0]?.['table'])}); nothing was changed`);
        // Row counts vs manifest: catches a staged copy altered after it was verified.
        for (const { table } of plan) {
          const want = staged.manifest.counts[table];
          const got = count(live, table, mode === 'replace' ? 'main' : 'staged');
          if (want !== undefined && got !== want) throw new BackupError(`${table} has ${got} rows where the backup lists ${want}; nothing was changed`);
        }
      });
      return plan;
    });
  } finally {
    sweepOrphanMedia(createLibrary(live), media);
  }
}

import type * as GeoJSON from 'geojson';
import { Directory, File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import type { BindValue, Row, SqlDb } from '../db/driver';
import { openArchive } from './archive';
import { join, type PackSource, type PackTarget } from './installer';
import type { ChartManifest } from './manifest';
import { createSha256 } from './sha256';

/** Installed packs live in app-private storage: <document>/chartpacks/<install id>/. */
export const expoTarget: PackTarget = {
  dirFor: (id) => join(new Directory(Paths.document, 'chartpacks').uri, id),
  async hashFile(uri) {
    const file = new File(uri);
    if (!file.exists) return null;
    const handle = file.open();
    try {
      const hash = createSha256();
      let size = 0;
      for (;;) {
        const chunk = handle.readBytesSync(1 << 20);
        if (chunk.length === 0) break;
        hash.update(chunk);
        size += chunk.length;
      }
      return { size, sha256: hash.digest() };
    } finally {
      handle.close();
    }
  },
  size(uri) {
    const file = new File(uri);
    return file.exists ? file.size : null;
  },
  remove(uri) {
    const dir = new Directory(uri);
    if (dir.exists) dir.delete();
  },
};

/**
 * A folder the user picked (Storage Access Framework on Android). Children of a picked tree
 * have opaque content:// URIs, so the relative-path index is built by walking the tree once.
 */
export function directorySource(root: Directory): PackSource {
  let index: Map<string, File> | undefined;
  const walk = (dir: Directory, prefix: string, into: Map<string, File>) => {
    for (const entry of dir.list()) {
      if (entry instanceof Directory) walk(entry, `${prefix}${entry.name}/`, into);
      else into.set(`${prefix}${entry.name}`, entry);
    }
  };
  const find = (rel: string): File => {
    if (index === undefined) {
      index = new Map();
      walk(root, '', index);
    }
    const f = index.get(rel);
    if (f === undefined) throw new Error(`${rel} is not in the selected folder`);
    return f;
  };
  return {
    label: root.uri,
    readText: (rel) => find(rel).text(),
    async copyTo(rel, destUri) {
      const dest = new File(destUri);
      new Directory(destUri.slice(0, destUri.lastIndexOf('/'))).create({ intermediates: true, idempotent: true });
      if (dest.exists) dest.delete();
      await find(rel).copy(dest);
    },
  };
}

/** Picked archives are copied here first: a content:// grant may not survive a restart, and resume needs the file. */
const incomingDir = () => new Directory(Paths.document, 'chartpacks-incoming');

/** Copy a picked `.plotpack` into app storage; returns the local copy's uri. */
export async function importArchive(picked: File): Promise<string> {
  const dir = incomingDir();
  dir.create({ intermediates: true, idempotent: true });
  const dest = new File(dir, picked.name.replace(/[^A-Za-z0-9._-]/g, '_'));
  if (dest.exists) dest.delete();
  await picked.copy(dest);
  return dest.uri;
}

/** Open a local `.plotpack` (throws ArchiveError when its structure or manifest is wrong). */
export function archiveFileSource(uri: string): { readonly manifest: ChartManifest; readonly source: PackSource; close(): void } {
  const handle = new File(uri).open();
  try {
    const reader = {
      size: handle.size ?? 0,
      read(offset: number, length: number) {
        handle.offset = offset;
        return handle.readBytesSync(length);
      },
    };
    const opened = openArchive(uri, reader, (destUri) => {
      new Directory(destUri.slice(0, destUri.lastIndexOf('/'))).create({ intermediates: true, idempotent: true });
      const out = new File(destUri);
      if (out.exists) out.delete();
      out.create();
      const w = out.open();
      return { write: (b) => w.writeBytesSync(b), close: () => w.close() };
    });
    return { ...opened, close: () => handle.close() };
  } catch (e) {
    handle.close();
    throw e;
  }
}

export function removeFile(uri: string): void {
  const f = new File(uri);
  if (f.exists) f.delete();
}

/**
 * Read-only SqlDb over an installed pack's feature index. One connection per file per JS
 * runtime, cached at module scope for the same reason as openLocalDb (see expoSqlite.ts).
 */
const opened = new Map<string, SqlDb>();

export function openPackIndex(dirUri: string): SqlDb {
  const cached = opened.get(dirUri);
  if (cached !== undefined) return cached;
  const db = SQLite.openDatabaseSync('feature-index.sqlite', undefined, decodeURI(dirUri.replace(/^file:\/\//, '')));
  const readOnly = () => {
    throw new Error('chart pack index is read-only');
  };
  const wrapped: SqlDb = {
    exec: readOnly,
    run: readOnly,
    get: (sql, params: readonly BindValue[] = []) => db.getFirstSync<Row>(sql, [...params]) ?? undefined,
    all: (sql, params: readonly BindValue[] = []) => db.getAllSync(sql, [...params]) as Row[],
    transaction: readOnly,
    getVersion: () => 0,
    setVersion: readOnly,
    close: () => {
      opened.delete(dirUri);
      db.closeSync();
    },
  };
  opened.set(dirUri, wrapped);
  return wrapped;
}

/** The pack's style with its `pack://` references pointed at the installed files. */
export function readPackStyle(dirUri: string): Record<string, unknown> {
  const text = new File(join(dirUri, 'style.json')).textSync();
  return JSON.parse(text.replaceAll('pack://', `${dirUri.replace(/\/+$/, '')}/`)) as Record<string, unknown>;
}

export function readCoverage(dirUri: string): GeoJSON.FeatureCollection {
  return JSON.parse(new File(join(dirUri, 'coverage.geojson')).textSync()) as GeoJSON.FeatureCollection;
}

/** Cheap boot check: an active pack whose files vanished is unusable (full re-hash only on install). */
export function packFilesPresent(dirUri: string): boolean {
  return ['manifest.json', 'style.json', 'feature-index.sqlite', 'coverage.geojson'].every((f) => new File(join(dirUri, f)).exists);
}

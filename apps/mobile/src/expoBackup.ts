import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { backupFileName, exportBackup, stageBackup, type BackupIo, type BackupManifest, type StagedBackup } from './backup';
import type { SqlDb } from './db/driver';
import { openSqliteFile } from './db/expoSqlite';
import { expoMediaFiles } from './expoMedia';

/** Work files live in the app cache; SQLite wants plain paths, expo-file-system wants URIs. */
const pathOf = (f: File) => decodeURI(f.uri.replace(/^file:\/\//, ''));
const fileAt = (path: string) => new File(`file://${path}`);

const expoBackupIo: BackupIo = {
  openDb: openSqliteFile,
  readFile: (path) => fileAt(path).bytesSync(),
  writeFile: (path, bytes) => {
    const f = fileAt(path);
    if (f.exists) f.delete();
    f.create();
    f.writeSync(bytes);
  },
  removeFile: (path) => {
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      const f = fileAt(path + suffix);
      if (f.exists) f.delete();
    }
  },
};

export interface ExportedBackup {
  readonly name: string;
  readonly size: number;
  readonly sha256: string;
  readonly manifest: BackupManifest;
}

/**
 * Writes the dated backup into this phone's cache and reports it. Nothing leaves the phone
 * here: the share preview opens next, and only its confirm calls `shareBackup` (rule R14).
 */
export function writeBackup(live: SqlDb): ExportedBackup & { readonly uri: string } {
  const out = new File(Paths.cache, backupFileName());
  if (out.exists) out.delete();
  out.create();
  const handle = out.open();
  let result: ReturnType<typeof exportBackup>;
  try {
    result = exportBackup(live, expoMediaFiles, expoBackupIo, pathOf(new File(Paths.cache, 'backup-snapshot.db')), {
      write: (b) => handle.writeBytesSync(b),
      close: () => {},
    });
  } catch (e) {
    handle.close();
    out.delete();
    throw e;
  }
  handle.close();
  return { name: out.name, size: result.size, sha256: result.sha256, manifest: result.manifest, uri: out.uri };
}

/** Cancel on the share preview: the written file holds every position and photo, so it does not linger. */
export function discardBackup(uri: string): void {
  const f = new File(uri);
  if (f.exists) f.delete();
}

/** Offers the written backup to the share sheet (a destination the user chooses). */
export async function shareBackup(uri: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error(`sharing is not available; the backup stays at ${uri}`);
  await Sharing.shareAsync(uri, { mimeType: 'application/zip', dialogTitle: 'Save PlotDeck backup' });
}

/** A picked backup, verified and staged; `close` discards the staged and copied files. */
export interface PickedBackup {
  readonly staged: StagedBackup;
  close(): void;
}

/** Pick → private copy → full verification and staging. Throws BackupError when refused; null when canceled. */
export async function pickAndStage(): Promise<PickedBackup | null> {
  const picked = await File.pickFileAsync();
  if (picked.canceled) return null;
  // A content:// grant may not survive; read from a private copy.
  const local = new File(Paths.cache, 'restore-incoming.zip');
  if (local.exists) local.delete();
  await picked.result.copy(local);
  const handle = local.open();
  const cleanup = () => {
    handle.close();
    if (local.exists) local.delete();
  };
  try {
    const staged = stageBackup(
      {
        size: handle.size ?? 0,
        read(offset, length) {
          handle.offset = offset;
          return handle.readBytesSync(length);
        },
      },
      expoBackupIo,
      pathOf(new File(Paths.cache, 'restore-staged.db')),
    );
    return {
      staged,
      close: () => {
        staged.discard();
        cleanup();
      },
    };
  } catch (e) {
    cleanup();
    throw e;
  }
}

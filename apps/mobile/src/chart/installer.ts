import { ArchiveError } from './archive';
import { parseManifest, type ChartManifest } from './manifest';
import type { PackRow, PackStore } from './packStore';

/** Where a pack is copied from: a folder the user picked (or any file tree). */
export interface PackSource {
  readonly label: string;
  readText(rel: string): Promise<string>;
  copyTo(rel: string, destUri: string): Promise<void>;
}

/** App-private storage the pack is installed into. */
export interface PackTarget {
  dirFor(id: string): string;
  /** size and sha256 of a staged file (streamed), or null when it does not exist */
  hashFile(uri: string): Promise<{ readonly size: number; readonly sha256: string } | null>;
  size(uri: string): number | null;
  remove(uri: string): void;
}

export interface InstallHooks {
  /** checked between files; true pauses the copy (resumable) */
  shouldPause?(): boolean;
  onProgress?(row: PackRow): void;
  /** an offline query against the staged pack's feature index; throws if it cannot answer */
  probe?(dir: string, manifest: ChartManifest): void;
}

/** Why an install was refused; the message names the file. */
export type FailureClass = 'unverified' | 'missing' | 'size' | 'sha256' | 'archive' | 'probe' | 'io';

export type InstallOutcome =
  | { readonly kind: 'ready'; readonly id: string }
  | { readonly kind: 'paused'; readonly id: string }
  | { readonly kind: 'failed'; readonly id: string | null; readonly failure: FailureClass; readonly error: string };

export const join = (dir: string, rel: string) => `${dir.replace(/\/+$/, '')}/${rel}`;

/** Read and validate a source's manifest before anything is staged (the install preview). */
export async function readSourceManifest(source: PackSource): Promise<{ readonly manifest: ChartManifest } | { readonly error: string }> {
  try {
    const parsed = parseManifest(JSON.parse(await source.readText('manifest.json')));
    return parsed.ok ? { manifest: parsed.manifest } : { error: `manifest rejected: ${parsed.errors.slice(0, 3).join('; ')}` };
  } catch (e) {
    return { error: `cannot read manifest.json: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/**
 * Copy (downloading) into the pack's own staging dir -> verify every staged file's size and
 * sha256 -> probe the index -> ready. The active pack is never touched here: activation is a
 * separate, explicit step (PackStore.activate swaps the active row in one transaction), so a
 * corrupt, partial or interrupted pack is never active and the previous pack stays in use.
 */
export async function runInstall(store: PackStore, id: string, source: PackSource, target: PackTarget, hooks: InstallHooks = {}): Promise<InstallOutcome> {
  const row = store.get(id);
  if (row === undefined) return { kind: 'failed', id, failure: 'io', error: 'no such pack' };
  const { manifest, dir } = row;
  const fail = (failure: FailureClass, error: string): InstallOutcome => {
    store.setState(id, 'failed', error);
    target.remove(dir);
    hooks.onProgress?.(store.get(id)!);
    return { kind: 'failed', id, failure, error };
  };
  try {
    store.setState(id, 'downloading');
    let done = 0;
    for (const f of manifest.files) {
      if (hooks.shouldPause?.() === true) {
        store.setState(id, 'paused');
        hooks.onProgress?.(store.get(id)!);
        return { kind: 'paused', id };
      }
      const dest = join(dir, f.path);
      // Resume: a file already staged at full size is re-hashed during verification anyway.
      if (target.size(dest) !== f.size) await source.copyTo(f.path, dest);
      done += 1;
      if (done % 50 === 0 || done === manifest.files.length) {
        store.setProgress(id, done);
        hooks.onProgress?.(store.get(id)!);
      }
    }
    await source.copyTo('manifest.json', join(dir, 'manifest.json'));
    store.setState(id, 'verifying');
    store.setProgress(id, 0);
    hooks.onProgress?.(store.get(id)!);
    if (manifest.verification.result !== 'PASS') return fail('unverified', `pack was not verified by tools/chartpack/verify.py (result ${manifest.verification.result})`);
    let checked = 0;
    for (const f of manifest.files) {
      const got = await target.hashFile(join(dir, f.path));
      if (got === null) return fail('missing', `missing ${f.path}`);
      if (got.size !== f.size) return fail('size', `size mismatch ${f.path}: ${got.size} != ${f.size}`);
      if (got.sha256 !== f.sha256) return fail('sha256', `sha256 mismatch ${f.path}`);
      checked += 1;
      if (checked % 50 === 0 || checked === manifest.files.length) {
        store.setProgress(id, checked);
        hooks.onProgress?.(store.get(id)!);
      }
    }
    try {
      hooks.probe?.(dir, manifest);
    } catch (e) {
      return fail('probe', `feature index probe failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    store.setState(id, 'ready');
    hooks.onProgress?.(store.get(id)!);
    return { kind: 'ready', id };
  } catch (e) {
    return fail(e instanceof ArchiveError ? 'archive' : 'io', e instanceof Error ? e.message : String(e));
  }
}

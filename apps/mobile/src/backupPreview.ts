import type { ShareContent } from './ui/SharePreview';
import type { BackupManifest } from './backup';

export const BACKUP_TABLE_WORDS: Readonly<Record<string, string>> = {
  routes: 'routes',
  route_revisions: 'route revisions',
  marks: 'marks',
  trips: 'trips',
  catches: 'catches',
  catch_media: 'catch photos',
  route_drafts: 'route drafts',
  track_points: 'track fixes',
  sonar_bundles: 'recorded sonar bundles',
  sonar_annotations: 'sonar annotations',
  sync_outbox: 'queued sync changes (can include check-in text)',
  sync_conflicts: 'sync conflicts',
  chart_packs: 'chart pack install records (pack name, version, folder)',
  session_state: 'last-session record',
};

/**
 * What a backup file carries, for the share preview (rule R14), read from the manifest of the
 * file actually written. A backup is the one export that contains everything: positions,
 * notes and photo originals included, so the preview says so plainly.
 */
export function backupShare(manifest: BackupManifest, sizeBytes: number): ShareContent {
  const counted = Object.entries(BACKUP_TABLE_WORDS)
    .filter(([table]) => manifest.counts[table] !== undefined)
    .map(([table, word]) => ({ label: word, value: `${manifest.counts[table]} rows (deleted items included)` }));
  return {
    audience: 'a backup file you choose where to save',
    leaving: [
      ...counted,
      { label: 'photo and media files', value: `${manifest.files.filter((f) => f.path.startsWith('media/')).length} files, originals with their metadata` },
      { label: 'settings and boat profile', value: 'units, palette, chart settings, cached weather, boat name, hull and air draft' },
      { label: 'file size', value: `${(sizeBytes / 1024 / 1024).toFixed(1)} MiB` },
    ],
    // The file is the whole database snapshot; only the chart pack files themselves stay.
    withheld: ['chart pack tiles and index files', 'crew server address and token (never stored)'],
    precision: 'exact: every position as recorded. Anyone with this file can read where you fished.',
    action: 'Save backup file',
  };
}

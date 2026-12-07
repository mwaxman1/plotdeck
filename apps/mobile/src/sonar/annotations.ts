import type { SqlDb } from '../db/driver';

export interface SonarAnnotation {
  readonly id: string;
  readonly bundleId: string;
  readonly channelId: string;
  readonly label: string;
  readonly time: number | null;
  readonly sampleIndex: number | null;
}

export function createAnnotation(db: SqlDb, input: Omit<SonarAnnotation, 'id'>): SonarAnnotation {
  if (input.label.trim() === '' || (input.time === null && input.sampleIndex === null) ||
    (input.time !== null && !Number.isFinite(input.time)) ||
    (input.sampleIndex !== null && (!Number.isInteger(input.sampleIndex) || input.sampleIndex < 0))) throw new Error('Invalid annotation');
  const row = db.get('SELECT bundle_json FROM sonar_bundles WHERE id = ?', [input.bundleId]);
  if (row === undefined) throw new Error('Unknown bundle');
  const bundle = JSON.parse(String(row['bundle_json'])) as { channels: { id: string; samples: unknown[] }[] };
  const channel = bundle.channels.find(item => item.id === input.channelId);
  if (channel === undefined || (input.sampleIndex !== null && input.sampleIndex >= channel.samples.length)) throw new Error('Unknown channel or sample');
  const id = String(db.get('SELECT lower(hex(randomblob(16))) AS id')?.['id']);
  db.run('INSERT INTO sonar_annotations (id, bundle_id, channel_id, label, time, sample_index) VALUES (?, ?, ?, ?, ?, ?)',
    [id, input.bundleId, input.channelId, input.label.trim(), input.time, input.sampleIndex]);
  return { ...input, id, label: input.label.trim() };
}
export function listAnnotations(db: SqlDb, bundleId: string, channelId: string): readonly SonarAnnotation[] {
  return db.all('SELECT id, bundle_id, channel_id, label, time, sample_index FROM sonar_annotations WHERE bundle_id = ? AND channel_id = ? ORDER BY rowid',
    [bundleId, channelId]).map(row => ({
    id: String(row['id']), bundleId: String(row['bundle_id']), channelId: String(row['channel_id']),
    label: String(row['label']), time: row['time'] as number | null, sampleIndex: row['sample_index'] as number | null,
  }));
}

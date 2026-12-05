import type { SqlDb } from '../db/driver';
import { isFiniteNumber, isManifest, isObject, type ChannelIndex, type SonarBundle, type SonarSample } from './bundle';

export const MAX_BUNDLE_BYTES = 2_000_000;
export const MAX_CHANNEL_SAMPLES = 10_000;
export const MAX_TOTAL_SAMPLES = 20_000;
export type ImportReason = 'OVERSIZED_BYTES' | 'TRUNCATED' | 'MALFORMED_JSON' | 'BAD_MANIFEST' | 'BAD_SAMPLES' | 'CHANNEL_SAMPLE_LIMIT' | 'TOTAL_SAMPLE_LIMIT';
export type ImportResult = { ok: true; bundle: SonarBundle; indexes: readonly ChannelIndex[] } | { ok: false; reason: ImportReason };

function byteSizeOverCap(text: string): boolean {
  let bytes = 0;
  for (const character of text) {
    const point = character.codePointAt(0) ?? 0;
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    if (bytes > MAX_BUNDLE_BYTES) return true;
  }
  return false;
}
const positionValid = (value: unknown): value is { latitude: number; longitude: number } =>
  isObject(value) && isFiniteNumber(value['latitude']) && Math.abs(value['latitude']) <= 90 &&
  isFiniteNumber(value['longitude']) && Math.abs(value['longitude']) <= 180;

function sampleValid(value: unknown, depthUnit: unknown, positionUnit: unknown): value is SonarSample {
  if (!isObject(value) ||
    (value['time'] !== undefined && !isFiniteNumber(value['time'])) ||
    (value['position'] !== undefined && (positionUnit !== 'degrees' || !positionValid(value['position']))) ||
    (value['depth'] !== undefined && (depthUnit === undefined || !isFiniteNumber(value['depth']) || value['depth'] < 0)) ||
    (value['intensities'] !== undefined && (!Array.isArray(value['intensities']) ||
      !value['intensities'].every((n: unknown) => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 255)))) return false;
  return true;
}

/** Validate manifest first, then bounded samples, then persist bundle and indexes atomically. */
export function importSonarBundle(db: SqlDb, text: string): ImportResult {
  if (byteSizeOverCap(text)) return { ok: false, reason: 'OVERSIZED_BYTES' };
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { return { ok: false, reason: text.trimEnd().endsWith('}') ? 'MALFORMED_JSON' : 'TRUNCATED' }; }
  if (!isObject(value) || !isManifest(value['manifest'])) return { ok: false, reason: 'BAD_MANIFEST' };
  const manifest = value['manifest'];
  if (!Array.isArray(value['channels']) || value['channels'].length !== manifest.channels.length) return { ok: false, reason: 'BAD_SAMPLES' };
  const channels: SonarBundle['channels'][number][] = [];
  const indexes: ChannelIndex[] = [];
  let total = 0;
  for (const declared of manifest.channels) {
    const raw = value['channels'].find((item: unknown) => isObject(item) && item['id'] === declared.id);
    if (!isObject(raw) || !Array.isArray(raw['samples'])) return { ok: false, reason: 'BAD_SAMPLES' };
    if (raw['samples'].length > MAX_CHANNEL_SAMPLES) return { ok: false, reason: 'CHANNEL_SAMPLE_LIMIT' };
    total += raw['samples'].length;
    if (total > MAX_TOTAL_SAMPLES) return { ok: false, reason: 'TOTAL_SAMPLE_LIMIT' };
    if (!raw['samples'].every((sample: unknown) => sampleValid(sample, declared.depthUnit, declared.positionUnit))) return { ok: false, reason: 'BAD_SAMPLES' };
    const samples = raw['samples'] as SonarSample[];
    channels.push({ id: declared.id, samples });
    indexes.push({
      channelId: declared.id, unit: declared.unit,
      timeIndex: samples.flatMap((sample, sampleIndex) => sample.time === undefined ? [] : [{ sampleIndex, time: sample.time }]),
      positionIndex: samples.flatMap((sample, sampleIndex) => sample.position === undefined ? [] : [{ sampleIndex, ...sample.position, unit: 'degrees' as const }]),
    });
  }
  const bundle: SonarBundle = { manifest, channels };
  db.transaction(() => db.run('INSERT INTO sonar_bundles (id, manifest_json, bundle_json, indexes_json) VALUES (?, ?, ?, ?)',
    [manifest.id, JSON.stringify(manifest), text, JSON.stringify(indexes)]));
  return { ok: true, bundle, indexes };
}

export function listSonarBundles(db: SqlDb): readonly SonarBundle[] {
  return db.all('SELECT bundle_json FROM sonar_bundles ORDER BY rowid DESC').map(row => JSON.parse(String(row['bundle_json'])) as SonarBundle);
}
export function getChannelIndexes(db: SqlDb, bundleId: string): readonly ChannelIndex[] {
  const row = db.get('SELECT indexes_json FROM sonar_bundles WHERE id = ?', [bundleId]);
  return row === undefined ? [] : JSON.parse(String(row['indexes_json'])) as ChannelIndex[];
}
export function deleteSonarBundle(db: SqlDb, id: string): void {
  db.run('DELETE FROM sonar_bundles WHERE id = ?', [id]);
}

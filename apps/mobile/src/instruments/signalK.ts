/** Pure, offline Signal K-shaped delta parser. Values retain their declared units. */
export type InstrumentValue =
  | { kind: 'position'; latitude: number; longitude: number; unit: 'degrees' }
  | { kind: 'scalar'; value: number; unit: 'm/s' | 'rad' | 'm' | 'K' };

export type DeltaObservation =
  | { kind: 'recognized'; path: string; value: InstrumentValue; at: string | null }
  | { kind: 'unrecognized'; path: string; at: string | null }
  | { kind: 'unparseable'; path: string; at: string | null; reason: string };

export type DeltaResult =
  | { ok: true; observations: readonly DeltaObservation[] }
  | { ok: false; reason: 'malformed-json' | 'bad-document' };

const scalarUnits: Readonly<Record<string, 'm/s' | 'rad' | 'm' | 'K'>> = {
  'navigation.speedOverGround': 'm/s',
  'navigation.courseOverGroundTrue': 'rad',
  'environment.depth.belowTransducer': 'm',
  'environment.water.temperature': 'K',
};

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function parseSignalK(text: string): DeltaResult {
  let document: unknown;
  try { document = JSON.parse(text); }
  catch { return { ok: false, reason: 'malformed-json' }; }
  if (!object(document) || typeof document['self'] !== 'string' || !object(document['vessels'])) {
    return { ok: false, reason: 'bad-document' };
  }
  const self = document['self'];
  const vessel = document['vessels'][self] ?? document['vessels'][self.replace(/^vessels\./, '')];
  if (!object(vessel) || !Array.isArray(vessel['updates'])) return { ok: false, reason: 'bad-document' };
  const observations: DeltaObservation[] = [];
  for (const update of vessel['updates']) {
    if (!object(update) || !Array.isArray(update['values'])) return { ok: false, reason: 'bad-document' };
    for (const entry of update['values']) {
      if (!object(entry) || typeof entry['path'] !== 'string' || !('value' in entry)) return { ok: false, reason: 'bad-document' };
      const path = entry['path'];
      const at = typeof entry['timestamp'] === 'string' ? entry['timestamp'] : null;
      if (path === 'navigation.position') {
        const value = entry['value'];
        if (object(value) && finite(value['latitude']) && finite(value['longitude']) &&
          Math.abs(value['latitude']) <= 90 && Math.abs(value['longitude']) <= 180) {
          observations.push({ kind: 'recognized', path, at, value: { kind: 'position', latitude: value['latitude'], longitude: value['longitude'], unit: 'degrees' } });
        } else observations.push({ kind: 'unparseable', path, at, reason: 'invalid position' });
      } else if (Object.prototype.hasOwnProperty.call(scalarUnits, path)) {
        const unit = scalarUnits[path];
        if (unit !== undefined && finite(entry['value'])) observations.push({ kind: 'recognized', path, at, value: { kind: 'scalar', value: entry['value'], unit } });
        else observations.push({ kind: 'unparseable', path, at, reason: 'invalid number' });
      } else observations.push({ kind: 'unrecognized', path, at });
    }
  }
  return { ok: true, observations };
}

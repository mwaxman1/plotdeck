import type { SqlDb } from '../db/driver';
import { SECTION_KEYS, type CoastalSnapshot, type StationSelection } from './coastal';
import type { StationRef } from './coops';

const KEY = 'weather:obx-ne-nc:v2';
const STATIONS_KEY = 'weather:stations:v1';
const MAX_CACHE_CHARS = 200_000;

const read = (db: SqlDb, key: string): unknown => {
  const value = db.get('SELECT value FROM settings WHERE key = ?', [key])?.['value'];
  if (typeof value !== 'string' || value.length > MAX_CACHE_CHARS) return null;
  try { return JSON.parse(value) as unknown; } catch { return null; }
};
const write = (db: SqlDb, key: string, value: unknown, at: string) => {
  const json = JSON.stringify(value);
  if (json.length > MAX_CACHE_CHARS) throw new Error('Weather cache entry exceeds limit');
  db.run('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    [key, json, at]);
};
const isStation = (s: unknown, kind: StationRef['kind']): s is StationRef => {
  const r = s as StationRef | null;
  return r !== null && typeof r === 'object' && r.kind === kind && typeof r.id === 'string' && typeof r.name === 'string' &&
    Number.isFinite(r.lat) && Number.isFinite(r.lon) && (kind === 'tide' || Number.isFinite(r.bin));
};

/** Uses the existing settings KV table; no server, account or schema change. */
export function createCoastalCache(db: SqlDb) {
  return {
    get(): CoastalSnapshot | null {
      const data = read(db, KEY) as CoastalSnapshot | null;
      if (data === null || data.version !== 2 || data.region !== 'obx-ne-nc' || !Number.isFinite(Date.parse(data.retrievedAt))) return null;
      return SECTION_KEYS.every((k) => typeof data[k]?.ok === 'boolean') ? data : null;
    },
    put(snapshot: CoastalSnapshot): void { write(db, KEY, snapshot, snapshot.retrievedAt); },
    getStations(fallback: StationSelection): StationSelection {
      const data = read(db, STATIONS_KEY) as { tide?: unknown; current?: unknown } | null;
      return {
        tide: isStation(data?.tide, 'tide') ? data.tide : fallback.tide,
        current: isStation(data?.current, 'current') ? data.current : fallback.current,
      };
    },
    putStations(selection: StationSelection, at: string): void { write(db, STATIONS_KEY, selection, at); },
  };
}

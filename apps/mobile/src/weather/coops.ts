/** NOAA CO-OPS adapters: station metadata, tide (hi/lo) predictions, current predictions. */
import { inverse, isValidLatLon, type LatLon } from '../geo';
import { numeric, parseCoopsGmt, record, string, type Provenance, type Section } from './types';

export type StationKind = 'tide' | 'current';

export interface StationRef {
  readonly kind: StationKind;
  readonly id: string;
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  /** CO-OPS station type code as published (R reference, S subordinate, H harmonic) */
  readonly type: string;
  /** current bin number and depth (m) as published; null for tide stations */
  readonly bin: number | null;
  readonly depthM: number | null;
}

export interface TidePrediction {
  readonly at: string;
  readonly heightM: number;
  readonly type: 'H' | 'L';
}

/** `phase` is exactly the source's `Type`; it is never inferred from velocity sign or tide. */
export interface CurrentPrediction {
  readonly at: string;
  readonly phase: 'flood' | 'ebb' | 'slack' | 'unknown';
  readonly speed: number | null;
  readonly directionDeg: number | null;
}

export const TIDE_DATUM = 'MLLW';
const API = 'https://api.tidesandcurrents.noaa.gov';
export const STATION_LIST_URL: Record<StationKind, string> = {
  tide: `${API}/mdapi/prod/webapi/stations.json?type=tidepredictions`,
  current: `${API}/mdapi/prod/webapi/stations.json?type=currentpredictions&units=metric`,
};
/** Real CO-OPS metadata (retrieved 2026-09-28); the default until the user picks another. */
export const OREGON_INLET_STATION: StationRef = Object.freeze({
  kind: 'tide', id: '8652587', name: 'OREGON INLET MARINA', lat: 35.79569444444444, lon: -75.54819444444445, type: 'R', bin: null, depthM: null,
});

export function parseStations(payload: unknown, kind: StationKind): readonly StationRef[] {
  const stations = record(payload)?.['stations'];
  if (!Array.isArray(stations)) throw new Error('CO-OPS station list missing');
  return stations.flatMap((item) => {
    const row = record(item);
    const id = string(row?.['id']);
    const name = string(row?.['name']);
    const lat = numeric(row?.['lat']);
    const lon = numeric(row?.['lng']);
    const bin = kind === 'current' ? numeric(row?.['currbin']) : null;
    if (id === null || name === null || lat === null || lon === null || !isValidLatLon({ lat, lon })) return [];
    if (kind === 'current' && bin === null) return [];
    return [{ kind, id, name, lat, lon, type: string(row?.['type']) ?? 'unknown', bin, depthM: kind === 'current' ? numeric(row?.['depth']) : null }];
  });
}

export function nearestStations(stations: readonly StationRef[], from: LatLon, limit = 12): readonly { readonly station: StationRef; readonly distanceM: number }[] {
  return stations.map((station) => ({ station, distanceM: inverse(from, station).distanceM }))
    .sort((a, b) => a.distanceM - b.distanceM).slice(0, limit);
}

const day = (date: Date) => date.toISOString().slice(0, 10).replaceAll('-', '');
export const WINDOW_MS = 48 * 3_600_000;

export function tideUrl(station: StationRef, now: Date): string {
  return `${API}/api/prod/datagetter?begin_date=${day(now)}&end_date=${day(new Date(now.getTime() + WINDOW_MS))}&station=${encodeURIComponent(station.id)}&product=predictions&datum=${TIDE_DATUM}&time_zone=gmt&interval=hilo&units=metric&application=PlotDeck&format=json`;
}

export function currentUrl(station: StationRef, now: Date): string {
  return `${API}/api/prod/datagetter?begin_date=${day(now)}&end_date=${day(new Date(now.getTime() + WINDOW_MS))}&station=${encodeURIComponent(station.id)}&bin=${station.bin ?? ''}&product=currents_predictions&interval=MAX_SLACK&time_zone=gmt&units=metric&application=PlotDeck&format=json`;
}

function throwIfError(root: Record<string, unknown> | null): void {
  const error = record(root?.['error']);
  if (error !== null) throw new Error(string(error['message']) ?? 'NOAA CO-OPS returned an error');
}

/** Requested with `time_zone=gmt`, so rows are UTC. */
export function parseTidePredictions(payload: unknown): readonly TidePrediction[] {
  const root = record(payload);
  throwIfError(root);
  const values = root?.['predictions'];
  if (!Array.isArray(values)) return [];
  return values.slice(0, 64).flatMap((item) => {
    const row = record(item);
    const at = parseCoopsGmt(row?.['t']);
    const heightM = numeric(row?.['v']);
    const type = row?.['type'];
    return at === null || heightM === null || (type !== 'H' && type !== 'L') ? [] : [{ at, heightM, type }];
  });
}

const coopsProvenance = (product: string, station: StationRef, source: string, retrievedAt: string, rows: readonly { at: string }[], extra: Partial<Provenance>): Provenance => ({
  provider: 'NOAA CO-OPS', product, source, issuedAt: null,
  validFrom: rows[0]?.at ?? null,
  // A prediction series is usable until its last predicted event.
  validUntil: rows[rows.length - 1]?.at ?? null,
  observedAt: null, retrievedAt, coverage: `Station ${station.id} ${station.name} (${station.lat.toFixed(4)}, ${station.lon.toFixed(4)})`,
  units: 'unknown', directionConvention: null, datum: null, station: station.id, bin: null, ...extra,
});

export function tideSection(payload: unknown, station: StationRef, source: string, retrievedAt: string): Section<readonly TidePrediction[]> {
  const rows = parseTidePredictions(payload);
  if (rows.length === 0) return { ok: false, reason: `No usable tide predictions for station ${station.id}`, attemptedAt: retrievedAt, source };
  return { ok: true, data: rows, provenance: coopsProvenance('Tide predictions (high/low)', station, source, retrievedAt, rows, { units: 'm', datum: TIDE_DATUM }) };
}

export function parseCurrentPredictions(payload: unknown): { readonly units: string | null; readonly rows: readonly (CurrentPrediction & { readonly bin: string | null; readonly depth: number | null })[] } {
  const root = record(payload);
  throwIfError(root);
  const body = record(root?.['current_predictions']);
  const cp = body?.['cp'];
  if (!Array.isArray(cp)) return { units: null, rows: [] };
  return { units: string(body?.['units']), rows: cp.slice(0, 96).flatMap((item) => {
    const row = record(item);
    const at = parseCoopsGmt(row?.['Time']);
    if (at === null) return [];
    const stated = row?.['Type'];
    const phase = stated === 'flood' || stated === 'ebb' || stated === 'slack' ? stated : 'unknown';
    const directionDeg = phase === 'flood' ? numeric(row?.['meanFloodDir']) : phase === 'ebb' ? numeric(row?.['meanEbbDir']) : null;
    const speed = numeric(row?.['Velocity_Major']);
    return [{ at, phase, speed: speed === null ? null : Math.abs(speed), directionDeg, bin: string(row?.['Bin']), depth: numeric(row?.['Depth']) }];
  }) };
}

export function currentSection(payload: unknown, station: StationRef, source: string, retrievedAt: string): Section<readonly CurrentPrediction[]> {
  const { units, rows } = parseCurrentPredictions(payload);
  if (rows.length === 0) return { ok: false, reason: `CO-OPS returned no current predictions for ${station.id} bin ${station.bin ?? '?'}`, attemptedAt: retrievedAt, source };
  const binRow = rows[0]!;
  if (binRow.bin !== null && station.bin !== null && binRow.bin !== String(station.bin)) {
    return { ok: false, reason: `Response is for bin ${binRow.bin}, not requested bin ${station.bin}`, attemptedAt: retrievedAt, source };
  }
  // `units` is "meters, cm/s" for metric: depth unit, then speed unit.
  const [depthUnit, speedUnit] = units === null ? [null, null] : units.split(',').map((s) => s.trim());
  const depth = binRow.depth ?? station.depthM;
  return { ok: true, data: rows.map(({ at, phase, speed, directionDeg }) => ({ at, phase, speed, directionDeg })),
    provenance: coopsProvenance('Current predictions (max flood/ebb and slack)', station, source, retrievedAt, rows, {
      units: `speed ${speedUnit ?? 'unit not stated'}`,
      directionConvention: 'degrees true, direction the current flows toward (CO-OPS mean flood/ebb direction)',
      bin: `bin ${binRow.bin ?? station.bin ?? 'unknown'} · depth ${depth === null ? 'unknown' : `${depth} ${depthUnit ?? 'm (not stated)'}`}`,
    }) };
}

/** Cached tides only count for the selected station and requested datum. */
export function tidesFor(section: Section<readonly TidePrediction[]>, station: StationRef): Section<readonly TidePrediction[]> {
  if (!section.ok) return section;
  const p = section.provenance;
  if (p.datum !== TIDE_DATUM) return { ok: false, reason: `Cached tides are referenced to ${p.datum ?? 'an unknown datum'}, not ${TIDE_DATUM}; refresh`, attemptedAt: p.retrievedAt, source: p.source };
  if (p.station !== station.id) return { ok: false, reason: `Cached tides are for station ${p.station ?? 'unknown'}, not selected ${station.id}; refresh`, attemptedAt: p.retrievedAt, source: p.source };
  return section;
}

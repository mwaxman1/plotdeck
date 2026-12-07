import type { BuildVariant } from '../../src/buildmode';
import { parseLatLon, type LatLon } from '../../src/geo';
import type { StatusInputs } from '../../src/status/statusModel';
import type { UxState, UxStateKind } from '../../src/ui/uxState';

/**
 * SYNTHETIC UX-state catalog. Every value here is invented for rendering tests only:
 * no real coordinates, weather, telemetry or counts. A fixture that needs a position
 * uses 0.5/0.5 (Gulf of Guinea, nowhere near the trial area).
 */
export interface UxStateFixture {
  /** what the fixture stands for, e.g. "chart pack: none installed" */
  readonly name: string;
  readonly state: UxState;
  /** honest label a Row/Notice must show for `state` */
  readonly expected: string;
  /** equivalent StatusRegion inputs and the label the rail must show */
  readonly status: { readonly variant: BuildVariant; readonly inputs: StatusInputs; readonly expected: string };
  /** synthetic position carried by the fixture, if any */
  readonly position?: { readonly lat: number; readonly lon: number };
}

export const UX_STATES: Readonly<Record<UxStateKind, UxStateFixture>> = {
  loading: {
    name: 'position: permission granted, no fix yet',
    state: { kind: 'loading', label: 'waiting' },
    expected: 'waiting',
    status: { variant: 'preview-live', inputs: { batteryLevel: null, position: { kind: 'waiting' } }, expected: 'waiting' },
  },
  unavailable: {
    name: 'chart pack: none installed; phone battery not reported',
    state: { kind: 'unavailable', reason: 'no pack installed' },
    expected: 'no pack installed',
    status: { variant: 'preview-live', inputs: { batteryLevel: null }, expected: '—' },
  },
  stale: {
    name: 'weather: cached 34 min ago',
    state: { kind: 'stale', ageMs: 34 * 60_000, value: 'SYNTHETIC-FIXTURE' },
    expected: 'STALE 34m',
    status: { variant: 'preview-live', inputs: { batteryLevel: null, position: { kind: 'fix', ageMs: 45_000 } }, expected: 'STALE 45s' },
  },
  failed: {
    name: 'sync: offline',
    state: { kind: 'failed', failure: 'offline' },
    expected: 'FAILED: offline',
    status: {
      variant: 'preview-live',
      inputs: { batteryLevel: null, position: { kind: 'failed', failure: 'location service error' } },
      expected: 'FAILED: location service error',
    },
  },
  simulated: {
    name: 'position: simulator track',
    state: { kind: 'simulated', value: '0.5, 0.5' },
    expected: 'SIMULATED',
    status: { variant: 'preview-sim', inputs: { batteryLevel: null }, expected: 'SIMULATED' },
    position: { lat: 0.5, lon: 0.5 },
  },
};

/** Outer Banks trial area (generous box). Fixtures must never carry a position inside it. */
export const OBX_BOX = { minLat: 34.5, maxLat: 36.7, minLon: -76.8, maxLon: -75.2 } as const;

const inBox = (p: LatLon): boolean =>
  p.lat >= OBX_BOX.minLat && p.lat <= OBX_BOX.maxLat && p.lon >= OBX_BOX.minLon && p.lon <= OBX_BOX.maxLon;

/** Every position anywhere in `value` (a `{lat, lon}` object or a parseable string) inside the OBX box. */
export function findRealCoordinates(value: unknown): LatLon[] {
  if (typeof value === 'string') {
    const parsed = parseLatLon(value);
    return parsed.ok && inBox(parsed.value) ? [parsed.value] : [];
  }
  if (value === null || typeof value !== 'object') return [];
  const hits = Object.values(value).flatMap(findRealCoordinates);
  const { lat, lon } = value as { lat?: unknown; lon?: unknown };
  if (typeof lat === 'number' && typeof lon === 'number' && inBox({ lat, lon })) hits.push({ lat, lon });
  return hits;
}

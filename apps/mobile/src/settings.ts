import { parseBaseLayer, type BaseLayerId } from './map/baseLayers';
import type { PaletteName } from './theme/palette';

export const DISTANCE_UNITS = ['nm', 'mi', 'km'] as const;
export type DistanceUnit = (typeof DISTANCE_UNITS)[number];
export const DEPTH_UNITS = ['ft', 'm'] as const;
export type DepthUnit = (typeof DEPTH_UNITS)[number];
export const SPEED_UNITS = ['kn', 'mph', 'kmh'] as const;
export type SpeedUnit = (typeof SPEED_UNITS)[number];

export interface Units {
  readonly distance: DistanceUnit;
  readonly depth: DepthUnit;
  readonly speed: SpeedUnit;
}

/** Chart layer groups a user can hide; each maps to real layers of the active pack's style. */
export const LAYER_GROUP_IDS = ['depth', 'soundings', 'aids', 'hazards', 'land', 'coverage'] as const;
export type LayerGroupId = (typeof LAYER_GROUP_IDS)[number];

export interface ChartSettings {
  readonly hiddenLayers: readonly LayerGroupId[];
  /** range-ring radii in nautical miles, ascending */
  readonly ringRadiiNm: readonly number[];
  /** what is drawn under the user's data and the chart pack (src/map/baseLayers.ts) */
  readonly baseLayer: BaseLayerId;
}

export const MAX_RINGS = 6;
export const MAX_RING_NM = 50;

/** Ascending unique radii, or null when any radius is not a positive number up to MAX_RING_NM. */
export function validRingRadii(nums: readonly unknown[]): readonly number[] | null {
  if (nums.length === 0 || !nums.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= MAX_RING_NM)) return null;
  const out = [...new Set(nums as number[])].sort((a, b) => a - b);
  return out.length > MAX_RINGS ? null : out;
}

export interface AppSettings {
  readonly units: Units;
  readonly palette: PaletteName;
  /** the user turned own-ship position on; permission is only ever requested by that action */
  readonly positionEnabled: boolean;
  readonly chart: ChartSettings;
  /** `Large targets during trips` (docs/ux 03 §9): FISHING density while a trip is active */
  readonly largeTargets: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  units: { distance: 'nm', depth: 'ft', speed: 'kn' },
  palette: 'day',
  positionEnabled: false,
  chart: { hiddenLayers: [], ringRadiiNm: [0.25, 0.5, 1], baseLayer: 'sheet' },
  largeTargets: true,
};

export const DISTANCE_LABELS = { nm: 'Nautical miles', mi: 'Statute miles', km: 'Kilometers' } as const satisfies Record<DistanceUnit, string>;
export const DEPTH_LABELS = { ft: 'Feet', m: 'Meters' } as const satisfies Record<DepthUnit, string>;
export const SPEED_LABELS = { kn: 'Knots', mph: 'Miles per hour', kmh: 'Kilometers per hour' } as const satisfies Record<SpeedUnit, string>;

/** Compact presentation for measured-value contexts, e.g. `nm · ft · kn`. */
export function formatUnits(units: Units): string {
  return `${units.distance} · ${units.depth} · ${units.speed}`;
}

function asRecord(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
}

function pickUnit<T extends string>(list: readonly T[], value: unknown, fallback: T): T {
  return typeof value === 'string' && (list as readonly string[]).includes(value) ? (value as T) : fallback;
}

/**
 * Trust boundary: settings come from the local DB (possibly written by an older build or
 * hand-edited). Every field is validated; malformed values fall back to defaults instead
 * of crashing the boot path.
 */
export function parseSettings(raw: unknown): AppSettings {
  const o = asRecord(raw);
  const units = asRecord(o['units']);
  const chart = asRecord(o['chart']);
  return {
    units: {
      distance: pickUnit(DISTANCE_UNITS, units['distance'], DEFAULT_SETTINGS.units.distance),
      depth: pickUnit(DEPTH_UNITS, units['depth'], DEFAULT_SETTINGS.units.depth),
      speed: pickUnit(SPEED_UNITS, units['speed'], DEFAULT_SETTINGS.units.speed),
    },
    palette: o['palette'] === 'night' ? 'night' : o['palette'] === 'day' ? 'day' : DEFAULT_SETTINGS.palette,
    positionEnabled: o['positionEnabled'] === true,
    chart: {
      hiddenLayers: LAYER_GROUP_IDS.filter((g) => Array.isArray(chart['hiddenLayers']) && chart['hiddenLayers'].includes(g)),
      ringRadiiNm: (Array.isArray(chart['ringRadiiNm']) ? validRingRadii(chart['ringRadiiNm']) : null) ?? DEFAULT_SETTINGS.chart.ringRadiiNm,
      baseLayer: parseBaseLayer(chart['baseLayer']),
    },
    largeTargets: o['largeTargets'] === false ? false : DEFAULT_SETTINGS.largeTargets,
  };
}

import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import { BASE_LAYERS, type BaseLayerId } from './baseLayers';

/**
 * Saving a map area for offline use (the Google Maps "download this area" pattern): the tiles of
 * the chosen online map type inside the visible box, over a zoom range, kept by MapLibre's
 * offline store. Planning is pure; `expoOffline.ts` is the native glue. Sizes are never
 * estimated here: the download reports the real bytes as it goes.
 */

/** [west, south, east, north] in degrees, as MapLibre reports the visible region. */
export type Bounds = readonly [number, number, number, number];

/** MapLibre's default offline tile limit per pack; a plan above it is refused, not trimmed. */
export const MAX_AREA_TILES = 6000;
/** Detail choices offered above the current zoom. */
export const DETAIL_STEPS = [2, 3, 4] as const;

const MERC_MAX_LAT = 85.0511287798;

function tileX(lon: number, z: number): number {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}
function tileY(lat: number, z: number): number {
  const r = (Math.max(-MERC_MAX_LAT, Math.min(MERC_MAX_LAT, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
}

/** Tiles one source needs to cover `b` at every zoom from `minZ` to `maxZ` inclusive. */
export function tileCount(b: Bounds, minZ: number, maxZ: number): number {
  const [w, s, e, n] = b;
  let total = 0;
  for (let z = minZ; z <= maxZ; z++) {
    const max = 2 ** z - 1;
    const x0 = Math.max(0, Math.min(max, tileX(w, z)));
    const x1 = Math.max(0, Math.min(max, tileX(e, z)));
    const y0 = Math.max(0, Math.min(max, tileY(n, z)));
    const y1 = Math.max(0, Math.min(max, tileY(s, z)));
    total += (x1 - x0 + 1) * (y1 - y0 + 1);
  }
  return total;
}

export function validBounds(raw: unknown): Bounds | null {
  if (!Array.isArray(raw) || raw.length !== 4 || !raw.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const [w, s, e, n] = raw as [number, number, number, number];
  if (w < -180 || e > 180 || s < -90 || n > 90 || w >= e || s >= n) return null;
  return [w, s, e, n];
}

/** "w,s,e,n" as a route param, and back. */
export const boundsParam = (b: Bounds) => b.map((v) => v.toFixed(5)).join(',');
export const parseBoundsParam = (raw: unknown) => validBounds(typeof raw === 'string' ? raw.split(',').map(Number) : null);

export type AreaPlan =
  | {
      readonly ok: true;
      readonly base: BaseLayerId;
      readonly bounds: Bounds;
      readonly minZoom: number;
      readonly maxZoom: number;
      /** tiles over every source of the map type */
      readonly tiles: number;
    }
  | { readonly ok: false; readonly error: string };

/**
 * What one save would fetch: from the current zoom (floored) up `detail` levels, capped at the
 * deepest zoom any source of the map type serves. The plotting sheet has nothing to save.
 */
export function planArea(base: BaseLayerId, bounds: Bounds | null, zoom: number, detail: number): AreaPlan {
  const layer = BASE_LAYERS[base];
  if (layer.sources.length === 0) return { ok: false, error: 'The plotting sheet needs no download. Pick Satellite or NOAA chart first.' };
  if (bounds === null) return { ok: false, error: 'The chart has not reported its view yet.' };
  if (!Number.isFinite(zoom)) return { ok: false, error: 'The chart zoom is not known yet.' };
  const top = Math.max(...layer.sources.map((s) => s.def.maxzoom));
  const minZoom = Math.max(0, Math.min(top, Math.floor(zoom)));
  const maxZoom = Math.min(top, minZoom + detail);
  const tiles = tileCount(bounds, minZoom, maxZoom) * layer.sources.length;
  if (tiles > MAX_AREA_TILES)
    return { ok: false, error: `That is ${tiles.toLocaleString('en-US')} tiles, over the ${MAX_AREA_TILES.toLocaleString('en-US')} limit. Zoom in or pick less detail.` };
  return { ok: true, base, bounds, minZoom, maxZoom, tiles };
}

/**
 * The style an offline pack downloads: only the map type's raster sources, with the same tile
 * URLs as the live map so the live map reads the saved tiles from the same store.
 */
export function offlineStyle(base: BaseLayerId): StyleSpecification {
  const sources: StyleSpecification['sources'] = {};
  const layers: StyleSpecification['layers'] = [];
  for (const { def } of BASE_LAYERS[base].sources) {
    sources[def.id] = { type: 'raster', tiles: [...def.tiles], tileSize: def.tileSize, maxzoom: def.maxzoom, attribution: def.attribution };
    layers.push({ id: `${def.id}-layer`, type: 'raster', source: def.id });
  }
  return { version: 8, sources, layers };
}

export interface AreaMeta {
  readonly name: string;
  readonly base: BaseLayerId;
  readonly createdAt: string;
}

/** Trust boundary: metadata read back from the native store. */
export function parseAreaMeta(raw: unknown): AreaMeta | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const base = o['base'];
  if (typeof o['name'] !== 'string' || typeof o['createdAt'] !== 'string' || typeof base !== 'string' || !(base in BASE_LAYERS) || base === 'sheet') return null;
  return { name: o['name'], base: base as BaseLayerId, createdAt: o['createdAt'] };
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

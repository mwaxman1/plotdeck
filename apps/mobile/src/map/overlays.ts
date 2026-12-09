import type * as GeoJSON from 'geojson';

/**
 * Overlay slots over the base map for boat data (the Garmin UHD2 work): depth along the track and
 * sonar. Each slot draws only real, positioned samples from a qualified source; with no source it
 * is listed as unavailable with the reason, and its map source stays empty.
 */
export const OVERLAY_IDS = ['depth', 'sonar'] as const;
export type OverlayId = (typeof OVERLAY_IDS)[number];

export const OVERLAY_LABELS: Readonly<Record<OverlayId, string>> = { depth: 'Depth along track', sonar: 'Sonar imagery' };

export interface DepthSample {
  readonly lat: number;
  readonly lon: number;
  /** below the transducer, metres, as the source reported it */
  readonly depthM: number;
  readonly observedAt: string;
}

export interface OverlaySources {
  /** the qualified depth source's name, or null when none is connected */
  readonly depthSource: string | null;
  readonly depthSamples: readonly DepthSample[];
}

export const NO_SOURCES: OverlaySources = { depthSource: null, depthSamples: [] };

export type OverlayState = { readonly available: true; readonly detail: string } | { readonly available: false; readonly reason: string };

export function overlayState(id: OverlayId, s: OverlaySources): OverlayState {
  if (id === 'sonar') return { available: false, reason: 'No decoded sonar stream exists for the UHD2 (live sonar NOT BUILT).' };
  if (s.depthSource === null) return { available: false, reason: 'No depth source connected (Garmin UHD2 NMEA or Signal K not qualified yet).' };
  const n = depthFeatures(s.depthSamples).features.length;
  return { available: true, detail: `${n} depth sample${n === 1 ? '' : 's'} from ${s.depthSource}` };
}

/** Depth bands in metres for the circle colours: under 3 m, 3–6 m, deeper. */
export const DEPTH_BANDS_M = [3, 6] as const;

/** Positioned samples only: a sample without a finite position or a finite non-negative depth is dropped. */
export function depthFeatures(samples: readonly DepthSample[]): GeoJSON.FeatureCollection<GeoJSON.Point, { readonly depthM: number }> {
  return {
    type: 'FeatureCollection',
    features: samples
      .filter((d) => [d.lat, d.lon, d.depthM].every(Number.isFinite) && Math.abs(d.lat) <= 90 && Math.abs(d.lon) <= 180 && d.depthM >= 0)
      .map((d) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [d.lon, d.lat] }, properties: { depthM: d.depthM } })),
  };
}

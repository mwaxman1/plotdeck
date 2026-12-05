import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import type * as GeoJSON from 'geojson';
import type { Catch, Fix, Mark, RouteRevision, TrackPoint } from './db/library';
import type { LatLon } from './geo';
import type { Points } from './routeDraft';
import type { Palette } from './theme/palette';
import { displayTrack } from './trackDisplay';

export type FeatureKind = 'mark' | 'catch' | 'routept' | 'draftpt' | 'crew';

export interface PointProps {
  readonly kind: FeatureKind;
  /** entity id: mark/catch id, or route id for route points */
  readonly ref: string;
  readonly name: string;
  readonly style: string;
}

type Point = GeoJSON.Feature<GeoJSON.Point, PointProps>;
type Line = GeoJSON.Feature<GeoJSON.LineString, { readonly kind: 'route' | 'draft' | 'track' }>;

const at = (p: LatLon): [number, number] => [p.lon, p.lat];
const point = (p: LatLon, props: PointProps): Point => ({ type: 'Feature', geometry: { type: 'Point', coordinates: at(p) }, properties: props });
const line = (pts: readonly LatLon[], kind: Line['properties']['kind']): Line[] =>
  pts.length < 2 ? [] : [{ type: 'Feature', geometry: { type: 'LineString', coordinates: pts.map(at) }, properties: { kind } }];

export interface ChartInputs {
  readonly marks: readonly Mark[];
  readonly catches: readonly Catch[];
  readonly routes: readonly RouteRevision[];
  readonly draft: Points | null;
  readonly track: readonly TrackPoint[];
}

/**
 * Only the user's own saved data and real track fixes become features; with empty inputs
 * the sheet is empty. There is no base chart layer to invent anything from. The track is
 * drawn from a display-only subset of its fixes, broken at recording gaps.
 */
export function chartFeatures(d: ChartInputs): {
  readonly points: GeoJSON.FeatureCollection<GeoJSON.Point, PointProps>;
  readonly lines: GeoJSON.FeatureCollection<GeoJSON.LineString>;
} {
  const points: Point[] = [
    ...d.routes.flatMap((r) => r.points.map((p) => point(p, { kind: 'routept', ref: r.routeId, name: `${r.name} · ${p.name}`, style: 'routept' }))),
    ...d.marks.map((m) => point(m, { kind: 'mark', ref: m.id, name: m.name, style: m.kind === 'no-go' ? 'nogo' : 'mark' })),
    ...d.catches.flatMap((c) =>
      c.position === null ? [] : [point(c.position, { kind: 'catch', ref: c.id, name: c.species === '' ? 'Catch' : c.species, style: 'catch' })],
    ),
    ...(d.draft ?? []).map((p, i) => point(p, { kind: 'draftpt', ref: p.id, name: `${i + 1}. ${p.name}`, style: 'draftpt' })),
  ];
  const lines: Line[] = [
    ...displayTrack(d.track).flatMap((run) => line(run, 'track')),
    ...d.routes.flatMap((r) => line(r.points, 'route')),
    ...line(d.draft ?? [], 'draft'),
  ];
  return { points: { type: 'FeatureCollection', features: points }, lines: { type: 'FeatureCollection', features: lines } };
}

/** [west, south, east, north] around everything, or null with nothing to show. */
export function boundsOf(pts: readonly LatLon[]): [number, number, number, number] | null {
  if (pts.length === 0) return null;
  // ponytail: plain min/max, wrong for data straddling the date line; a coastal region never does.
  const lats = pts.map((p) => p.lat);
  const lons = pts.map((p) => p.lon);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

export function allPositions(d: ChartInputs, fix: Fix | null): readonly LatLon[] {
  return [
    ...d.marks,
    ...d.catches.flatMap((c) => (c.position === null ? [] : [c.position])),
    ...d.routes.flatMap((r) => r.points),
    ...(d.draft ?? []),
    ...d.track,
    ...(fix === null ? [] : [fix]),
  ];
}

/** Rendered-feature queries return a feature once per tile it touches; list each item once. */
export function uniquePicks(picks: readonly PointProps[]): readonly PointProps[] {
  const seen = new Set<string>();
  return picks.filter((p) => {
    const key = `${p.kind}|${p.ref}|${p.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** A blank offline sheet: no tiles, glyphs or sprites, so nothing is fetched or invented. */
export const sheetStyle = (palette: Palette): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: 'sheet', type: 'background', paint: { 'background-color': palette.canvas } }],
});

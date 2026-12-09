import type * as GeoJSON from 'geojson';
import type { Fix, Library } from './db/library';
import { direct, formatDistance, formatLatLon, inverse, parseLatLon, type Inverse, type LatLon, type ParseResult } from './geo';
import { LAYER_GROUP_IDS, validRingRadii, type LayerGroupId } from './settings';
import { formatAge, POSITION_EXPIRED_MS, POSITION_STALE_MS } from './status/statusModel';

// ---- layer toggles ------------------------------------------------------------------

/** Pack style layers are `b<band>-<name>` (tools/chartpack/tiles.py); `coverage` is the app's own outline. */
const GROUP_LAYERS: Record<Exclude<LayerGroupId, 'coverage'>, RegExp> = {
  depth: /^b\d+-(depth|unsurveyed|depcnt|depcnt-label)$/,
  soundings: /^b\d+-soundg-z\d+$/,
  aids: /^b\d+-(lights|buoys|beacons)$/,
  hazards: /^b\d+-(dangers|danger-area|cables)$/,
  land: /^b\d+-(land|shore)$/,
};

export const LAYER_GROUP_LABELS: Record<LayerGroupId, string> = {
  depth: 'Depth areas & contours',
  soundings: 'Soundings',
  aids: 'Aids to navigation',
  hazards: 'Hazards & obstructions',
  land: 'Land & coastline',
  coverage: 'Coverage outline',
};

export interface LayerGroup {
  readonly id: LayerGroupId;
  readonly label: string;
  readonly layerIds: readonly string[];
  readonly available: boolean;
  /** why the toggle is unavailable; null when available */
  readonly reason: string | null;
}

interface StyleLike {
  readonly layers: readonly { readonly id: string; readonly layout?: object }[];
}

/** Each group lists only layers the active pack's style actually has; a group with none is unavailable. */
export function layerGroups(style: StyleLike, coverage: GeoJSON.FeatureCollection): readonly LayerGroup[] {
  return LAYER_GROUP_IDS.map((id) => {
    const layerIds =
      id === 'coverage'
        ? coverage.features.some((f) => f.properties?.['role'] === 'region')
          ? ['pack-coverage-line']
          : []
        : style.layers.map((l) => l.id).filter((l) => GROUP_LAYERS[id].test(l));
    const available = layerIds.length > 0;
    return { id, label: LAYER_GROUP_LABELS[id], layerIds, available, reason: available ? null : `${LAYER_GROUP_LABELS[id]} are not in this chart pack.` };
  });
}

/** The same layers with hidden groups set to `visibility: none`; nothing is added. Unchanged style when nothing is hidden. */
export function styleWithToggles<S extends StyleLike>(style: S, hidden: readonly LayerGroupId[]): S {
  const hide = hidden.filter((g): g is Exclude<LayerGroupId, 'coverage'> => g !== 'coverage').map((g) => GROUP_LAYERS[g]);
  if (hide.length === 0) return style;
  return {
    ...style,
    layers: style.layers.map((l) => (hide.some((re) => re.test(l.id)) ? { ...l, layout: { ...l.layout, visibility: 'none' } } : l)),
  };
}

// ---- own-ship freshness --------------------------------------------------------------

/**
 * How own-ship is drawn (docs/ux 03 §6, rule R5): `current` up to 30 s, a lighter
 * `stale` ring up to 10 min, then nothing — the same thresholds as the status rail. A
 * fix whose age is not a number is treated as expired, never as current.
 */
export type OwnShipForm = 'current' | 'stale' | 'none';

export function ownShipForm(fix: Fix | null, now: number): { readonly form: OwnShipForm; readonly ageMs: number | null } {
  if (fix === null) return { form: 'none', ageMs: null };
  const ageMs = now - Date.parse(fix.observedAt);
  if (!(ageMs <= POSITION_EXPIRED_MS)) return { form: 'none', ageMs: Number.isFinite(ageMs) ? ageMs : null };
  return { form: ageMs > POSITION_STALE_MS ? 'stale' : 'current', ageMs };
}

/**
 * Decision D2, option A: `Mark spot` saves only a current fix. A stale fix would enter
 * the library as a GPS mark at a place the boat may have left; the refusal says why.
 * Catches are unaffected: they always save, with the fix age recorded.
 */
export function spotFix(fix: Fix | null, now: number): { readonly ok: true; readonly fix: Fix } | { readonly ok: false; readonly reason: string } {
  if (fix === null) return { ok: false, reason: 'Mark spot needs a position fix.' };
  const { form, ageMs } = ownShipForm(fix, now);
  if (form === 'current') return { ok: true, fix };
  if (form === 'stale' && ageMs !== null) return { ok: false, reason: `Mark spot needs a current fix: the last one is STALE ${formatAge(ageMs)}.` };
  return { ok: false, reason: 'Mark spot needs a current fix: the last one is too old to say where the boat is.' };
}

// ---- orientation and recenter -------------------------------------------------------

/** Course from a fix older than this is not used to rotate the chart. */
export const COURSE_FRESH_MS = 5_000;
/** Below ~1 kn the reported course over ground is noise. */
export const MIN_COURSE_SPEED_MPS = 0.5;

interface CourseSample {
  readonly fix: Fix;
  readonly courseDeg: number | null;
  readonly speedMps: number | null;
}

/**
 * Course-up needs the course reported with the latest fix. It is never derived from
 * successive positions, so a stale or single fix without course leaves the chart north-up.
 */
export function courseUp(
  sample: CourseSample | null,
  now: number,
): { readonly ok: true; readonly bearingDeg: number } | { readonly ok: false; readonly reason: string } {
  if (sample === null) return { ok: false, reason: 'No position fix — chart stays north-up.' };
  const ageMs = now - Date.parse(sample.fix.observedAt);
  if (!(ageMs <= COURSE_FRESH_MS)) return { ok: false, reason: `Fix is ${Math.round(ageMs / 1000)} s old — chart stays north-up.` };
  if (sample.courseDeg === null) return { ok: false, reason: 'The fix reports no course — chart stays north-up.' };
  if (sample.speedMps === null || sample.speedMps < MIN_COURSE_SPEED_MPS)
    return { ok: false, reason: 'Moving too slowly (or speed unknown) for a reliable course — chart stays north-up.' };
  return { ok: true, bearingDeg: sample.courseDeg };
}

export function recenterTarget(
  fix: Fix | null,
  inspected: LatLon | null,
  route: readonly LatLon[],
): { readonly at: LatLon; readonly label: string } | null {
  if (fix !== null) return { at: fix, label: 'Own ship' };
  if (inspected !== null) return { at: inspected, label: 'Last inspected point — no position fix' };
  const start = route[0];
  return start === undefined ? null : { at: start, label: 'Route start — no position fix' };
}

// ---- measure ------------------------------------------------------------------------

export function measureChain(points: readonly LatLon[]): { readonly legs: readonly Inverse[]; readonly totalM: number } {
  const legs = points.slice(1).map((p, i) => inverse(points[i]!, p));
  return { legs, totalM: legs.reduce((sum, l) => sum + l.distanceM, 0) };
}

export const formatNmMi = (m: number): string => `${formatDistance(m, 'nm')} · ${formatDistance(m, 'mi')}`;

// ---- range rings --------------------------------------------------------------------

type Ring = GeoJSON.Feature<GeoJSON.LineString, { readonly radiusNm: number; readonly label: string }>;

/** Geodesic circles (Vincenty direct every 5°). Geometry only: labelled with distance, nothing else. */
export function rangeRings(center: LatLon, radiiNm: readonly number[]): GeoJSON.FeatureCollection<GeoJSON.LineString, Ring['properties']> {
  return {
    type: 'FeatureCollection',
    features: radiiNm.map((r): Ring => {
      const coords = Array.from({ length: 72 }, (_, i) => {
        const p = direct(center, i * 5, r * 1852);
        return [p.lon, p.lat];
      });
      return { type: 'Feature', geometry: { type: 'LineString', coordinates: [...coords, coords[0]!] }, properties: { radiusNm: r, label: `${r} nm` } };
    }),
  };
}

export function parseRingRadii(text: string): { readonly ok: true; readonly value: readonly number[] } | { readonly ok: false; readonly error: string } {
  const parts = text.split(/[\s,;]+/).filter((t) => t !== '');
  const radii = validRingRadii(parts.map((t) => (/^\d*\.?\d+$/.test(t) ? Number(t) : NaN)));
  return radii === null ? { ok: false, error: 'Enter 1–6 radii in nm, each above 0 and at most 50, e.g. "0.25 0.5 1".' } : { ok: true, value: radii };
}

// ---- coordinate entry ---------------------------------------------------------------

export type CoordinatePreview = (ParseResult & { readonly ok: false }) | { readonly ok: true; readonly value: LatLon; readonly text: string };

/** Parsed point for display before commit. Pure: previewing never stores anything. */
export function coordinatePreview(input: string): CoordinatePreview {
  const r = parseLatLon(input);
  return r.ok ? { ok: true, value: r.value, text: formatLatLon(r.value) } : r;
}

/** The only save path for a typed position: refuses an invalid parse or a blank name. */
export function saveEnteredMark(lib: Library, preview: CoordinatePreview, name: string): string | null {
  if (!preview.ok || name.trim() === '') return null;
  return lib.marks.add({ name: name.trim(), kind: 'spot', source: 'entered', position: preview.value });
}

// ---- Chart screen: stale-safe recenter, accuracy outline, spot reason -------------------

/**
 * What the recenter tool says and does (F-MAP-06, rule R22). A current fix: animate to it.
 * A stale fix: the label carries the age and the camera jumps, never animates, and nothing
 * ever moves the camera by itself on a stale fix. An expired fix is not a place the boat
 * can be said to be, so it is skipped for the inspected point or route start.
 */
export function recenterPlan(
  fix: Fix | null,
  now: number,
  inspected: LatLon | null,
  route: readonly LatLon[],
): { readonly at: LatLon; readonly label: string; readonly animate: boolean } | null {
  const { form, ageMs } = ownShipForm(fix, now);
  if (fix !== null && form === 'current') return { at: fix, label: 'Recenter on own ship', animate: true };
  if (fix !== null && form === 'stale' && ageMs !== null) return { at: fix, label: `Recenter on last fix (STALE ${formatAge(ageMs)})`, animate: false };
  const other = recenterTarget(null, inspected, route);
  return other === null ? null : { at: other.at, label: `Recenter on ${other.label.toLowerCase()}`, animate: true };
}

/**
 * Follow mode: after Recenter on own ship the camera keeps own ship centred on each new fix until
 * the user pans. It only ever follows a current fix (rule R22): a stale or expired fix returns
 * null, so the camera stays where it is and resumes when a current fix arrives.
 */
export function followTarget(following: boolean, fix: Fix | null, now: number): LatLon | null {
  if (!following || fix === null) return null;
  return ownShipForm(fix, now).form === 'current' ? { lat: fix.lat, lon: fix.lon } : null;
}

/** How far (screen px) own ship may sit from the chart centre after a gesture before follow stops. */
export const FOLLOW_SLOP_PX = 48;

/**
 * A gesture that leaves own ship near the centre (a pinch zoom) keeps follow on; a pan that
 * carries it away stops it. MapLibre zoom levels are on 512 px tiles.
 */
export function followSurvives(center: LatLon, fix: Fix | null, zoom: number): boolean {
  if (fix === null) return false;
  const metresPerPx = (78271.517 * Math.cos((fix.lat * Math.PI) / 180)) / 2 ** zoom;
  return inverse(center, fix).distanceM <= FOLLOW_SLOP_PX * metresPerPx;
}

/**
 * Every line of the user's own data sits on a `panel` halo this much wider than the line, so it
 * reads on imagery and on a chart pack as well as on the plotting sheet. The route draft keeps
 * the widest casing, which is how it differs in shape from a saved route (docs/ux 03 §6).
 */
export const LINE_HALO = 2;
export const DRAFT_CASING = 7;
export const haloWidth = (lineWidth: number): number => lineWidth + LINE_HALO;

const ACCURACY_RING_POINTS = 72;

/**
 * Own-ship accuracy outline: a geodesic circle whose radius is the fix's reported
 * accuracy in metres, so it scales with the map. Absent when the fix does not report an
 * accuracy, when the accuracy is not a positive number, and unless the fix is current
 * (a stale fix is drawn without it, docs/ux 03 §6).
 */
export function accuracyRing(fix: Fix | null, now: number): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
  const empty: GeoJSON.FeatureCollection<GeoJSON.Polygon> = { type: 'FeatureCollection', features: [] };
  if (fix === null || ownShipForm(fix, now).form !== 'current') return empty;
  const r = fix.accuracyM;
  if (r === null || !Number.isFinite(r) || r <= 0) return empty;
  const ring = Array.from({ length: ACCURACY_RING_POINTS }, (_, i) => {
    const p = direct(fix, (i * 360) / ACCURACY_RING_POINTS, r);
    return [p.lon, p.lat];
  });
  return { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]!]] }, properties: { accuracyM: r } }] };
}

/** Why `Mark spot` is disabled, in the Chart's words; null when it is enabled. */
export function spotReason(fix: Fix | null, now: number): string | null {
  if (fix === null) return 'Needs a position fix.';
  const s = spotFix(fix, now);
  return s.ok ? null : s.reason;
}

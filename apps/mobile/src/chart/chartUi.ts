import type * as GeoJSON from 'geojson';
import type { Fix } from '../db/library';
import { formatBearing, formatDistance, formatLatLon, inverse, type LatLon } from '../geo';
import type { PointProps } from '../chartData';
import { ownShipForm, type OwnShipForm } from '../chartControls';
import type { DistanceUnit } from '../settings';
import { formatAge } from '../status/statusModel';
import { editionDates, type ChartManifest } from './manifest';

// ---- pack strip and overzoom (F-MAP-01, F-MAP-10) -----------------------------------------

/** The highest zoom any scale band of the pack supplies; null when the manifest lists none. */
export function maxScaleZoom(m: ChartManifest): number | null {
  const zooms = m.supportedScales.map((b) => b.maxzoom).filter((z) => Number.isFinite(z));
  return zooms.length === 0 ? null : Math.max(...zooms);
}

/** Overzoom means: a pack is active and the camera is past the highest band the pack carries. */
export function isOverzoom(zoom: number, m: ChartManifest | null): boolean {
  if (m === null || !Number.isFinite(zoom)) return false;
  const max = maxScaleZoom(m);
  return max !== null && zoom > max;
}

export type PackStripKind = 'none' | 'base' | 'active' | 'problem' | 'overzoom';

/** Said with every online base layer: imagery and the NOAA display service are not a certified chart. */
export const BASE_NOT_FOR_NAV = 'not for navigation';

export const OVERZOOM_TEXT = 'OVERZOOM · detail is enlarged, not added';
export const NO_PACK_TEXT = 'NO CHART PACK · plotting sheet only';
export const NO_PACK_DETAIL = 'No chart pack installed — plotting sheet only. No coastline, depths, hazards or aids are shown.';

/** The one line above the map. A load problem outranks overzoom; overzoom outranks the pack name. */
export function packStrip(input: {
  readonly manifest: ChartManifest | null;
  readonly problem: string | null;
  readonly overzoom: boolean;
  /** the base layer's strip name (baseLayers.ts); '' or absent for the plotting sheet */
  readonly base?: string;
}): {
  readonly kind: PackStripKind;
  readonly text: string;
  /** the full sentence for a screen reader (the visible line may truncate) */
  readonly label: string;
} {
  if (input.problem !== null) {
    const text = `CHART PROBLEM · ${input.problem}`;
    return { kind: 'problem', text, label: text };
  }
  const base = input.base ?? '';
  if (input.manifest === null) {
    if (base === '') return { kind: 'none', text: NO_PACK_TEXT, label: `${NO_PACK_TEXT}. ${NO_PACK_DETAIL}` };
    const text = `${base} · ${BASE_NOT_FOR_NAV}`;
    return { kind: 'base', text, label: `${text}. No chart pack installed; depths and hazards come only from the online layer, when it loads.` };
  }
  const name = `${input.manifest.name} · editions ${editionDates(input.manifest)}${base === '' ? '' : ` · over ${base}`}`;
  if (input.overzoom) return { kind: 'overzoom', text: OVERZOOM_TEXT, label: `${OVERZOOM_TEXT}. ${name}` };
  return { kind: 'active', text: name, label: name };
}

// ---- tool column (F-MAP-03) ----------------------------------------------------------------

export type ColumnTool = 'layers' | 'orientation' | 'recenter' | 'tools' | 'search';

/** 03 §4 and §9: five tools in PLANNING, three in FISHING, two in UNDERWAY; the order never changes. */
export function toolColumn(count: 5 | 3 | 2, searchBox = false): readonly ColumnTool[] {
  // With the search box over the map (PLANNING only) the column does not repeat Search.
  if (count === 5 && searchBox) return ['layers', 'orientation', 'recenter', 'tools'];
  if (count === 5) return ['layers', 'orientation', 'recenter', 'tools', 'search'];
  if (count === 3) return ['layers', 'orientation', 'recenter'];
  return ['orientation', 'recenter'];
}

// ---- context bar state (03 §4, 05 Chart) -----------------------------------------------------

export type ContextState = 'tool' | 'draft' | 'picked' | 'objects' | 'trip' | 'position';
export type ContextPrimary = 'panel' | 'done-review' | 'inspect' | 'mark-catch' | 'mark-spot' | 'turn-on-position';

/**
 * One state at a time: tool panel, then route draft, picked list, chart objects, active
 * trip, position. The primary action is per state; a tool panel, the picked list and the
 * chart-object list are choices, and own their actions.
 */
export function selectContext(input: {
  readonly tool: boolean;
  readonly drafting: boolean;
  readonly pickedCount: number;
  readonly objectsOpen: boolean;
  readonly tripActive: boolean;
  readonly positionOn: boolean;
}): { readonly state: ContextState; readonly primary: ContextPrimary } {
  if (input.tool) return { state: 'tool', primary: 'panel' };
  if (input.drafting) return { state: 'draft', primary: 'done-review' };
  if (input.pickedCount > 0) return { state: 'picked', primary: 'inspect' };
  if (input.objectsOpen) return { state: 'objects', primary: 'inspect' };
  if (input.tripActive) return { state: 'trip', primary: 'mark-catch' };
  return { state: 'position', primary: input.positionOn ? 'mark-spot' : 'turn-on-position' };
}

/** Tool column geometry (03 §4): 48dp tools, 8dp apart. */
export const COLUMN_TOOL = 48;
export const COLUMN_GAP = 8;

/** Whether `count` column tools fit in a box `height` dp tall without scrolling. */
export function columnFits(count: number, height: number): boolean {
  if (count <= 0) return true;
  return count * COLUMN_TOOL + (count - 1) * COLUMN_GAP <= height;
}

/**
 * Position and trip bars open short: their head, the position line and the primary action. The
 * rest (orientation, rings, hints) waits behind `Show more`, so the map keeps at least half the
 * height left after chrome (03 §4; measured 0.395 on the S22 before this, 2026-11-26).
 */
export function startsCollapsed(state: ContextState): boolean {
  return state === 'position' || state === 'trip';
}

/**
 * The context bar's tallest size. At 1.0x it may take 45% of the window; large font scales get
 * less, since their text already fills more height, so the map keeps a usable share (S22 at 2.0x
 * measured 0.195 with a 45% bar, 2026-11-27). The bar scrolls past this height.
 */
export function barMaxHeight(height: number, fontScale: number, collapsed: number | null): number {
  if (collapsed !== null) return collapsed;
  const share = fontScale >= 1.75 ? 0.28 : fontScale >= 1.3 ? 0.36 : 0.45;
  return height * share;
}

/** Lists, the tools menu and the layer panel shrink to the collapsed bar when the user pans the map. */
export function collapsesOnPan(state: ContextState, tool: string | null): boolean {
  if (state === 'picked' || state === 'objects') return true;
  return state === 'tool' && (tool === 'layers' || tool === 'tools');
}

// ---- user layers (F-MAP-03) ------------------------------------------------------------------

export const USER_LAYERS = ['marks', 'catches', 'routes', 'track', 'crew'] as const;
export type UserLayerId = (typeof USER_LAYERS)[number];

export const USER_LAYER_LABELS: Record<UserLayerId, string> = {
  marks: 'Marks',
  catches: 'Catches',
  routes: 'Routes',
  track: 'Track (active trip)',
  crew: 'Crew',
};

const POINT_LAYER: Partial<Record<string, UserLayerId>> = { mark: 'marks', catch: 'catches', routept: 'routes', crew: 'crew' };
const LINE_LAYER: Partial<Record<string, UserLayerId>> = { route: 'routes', track: 'track' };

/** Hides the user's saved items by layer. The draft being edited is never hidden. */
export function withoutHiddenUserLayers(
  f: { readonly points: GeoJSON.FeatureCollection<GeoJSON.Point, PointProps>; readonly lines: GeoJSON.FeatureCollection<GeoJSON.LineString> },
  hidden: readonly UserLayerId[],
): { readonly points: GeoJSON.FeatureCollection<GeoJSON.Point, PointProps>; readonly lines: GeoJSON.FeatureCollection<GeoJSON.LineString> } {
  if (hidden.length === 0) return f;
  return {
    points: { ...f.points, features: f.points.features.filter((p) => !hidden.includes(POINT_LAYER[p.properties.kind] ?? ('' as UserLayerId))) },
    lines: { ...f.lines, features: f.lines.features.filter((l) => !hidden.includes(LINE_LAYER[String(l.properties?.['kind'])] ?? ('' as UserLayerId))) },
  };
}

// ---- legend (F-MAP-09) -----------------------------------------------------------------------

export type SymbolId =
  | 'ownship'
  | 'ownship-stale'
  | 'accuracy'
  | 'route'
  | 'draft'
  | 'track'
  | 'mark'
  | 'nogo'
  | 'catch'
  | 'crew'
  | 'crew-stale'
  | 'coverage'
  | 'rings'
  | 'measure'
  | 'preview'
  | 'pin';

export interface LegendItem {
  readonly id: SymbolId;
  readonly word: string;
  /** the shape, so the legend never relies on colour (rule R3) */
  readonly shape: string;
}

const LEGEND: Readonly<Record<SymbolId, LegendItem>> = {
  ownship: { id: 'ownship', word: 'Own ship', shape: 'hollow ring, heavy outline' },
  'ownship-stale': { id: 'ownship-stale', word: 'Own ship, STALE position', shape: 'hollow ring, thin outline' },
  accuracy: { id: 'accuracy', word: 'Position accuracy', shape: 'thin circle around own ship, radius = reported accuracy' },
  route: { id: 'route', word: 'Saved route', shape: 'line with filled points' },
  draft: { id: 'draft', word: 'Route draft', shape: 'line with a wider casing' },
  track: { id: 'track', word: 'Recorded track', shape: 'thin line' },
  mark: { id: 'mark', word: 'Mark', shape: 'filled circle' },
  nogo: { id: 'nogo', word: 'No-go mark', shape: 'filled circle inside a ring' },
  catch: { id: 'catch', word: 'Catch', shape: 'small dot inside a ring' },
  crew: { id: 'crew', word: 'Crew boat', shape: 'ring with a centre dot' },
  'crew-stale': { id: 'crew-stale', word: 'Crew boat, STALE position', shape: 'ring without a centre dot' },
  coverage: { id: 'coverage', word: 'Chart pack coverage edge', shape: 'line' },
  rings: { id: 'rings', word: 'Range ring', shape: 'circle line, distance only' },
  measure: { id: 'measure', word: 'Measurement', shape: 'line with points' },
  preview: { id: 'preview', word: 'Entered position (preview)', shape: 'open circle, heavy outline' },
  pin: { id: 'pin', word: 'Dropped pin or search result', shape: 'heavy ring with a centre dot' },
};

/** Every symbol currently drawn on the map, in a fixed order. Absent things are not listed. */
export function legendItems(input: {
  readonly ownShip: OwnShipForm;
  readonly accuracy: boolean;
  readonly features: { readonly points: GeoJSON.FeatureCollection<GeoJSON.Point, PointProps>; readonly lines: GeoJSON.FeatureCollection<GeoJSON.LineString> };
  readonly coverage: boolean;
  readonly rings: boolean;
  readonly measure: boolean;
  readonly preview: boolean;
  readonly pin?: boolean;
}): readonly LegendItem[] {
  const styles = new Set(input.features.points.features.map((p) => p.properties.style));
  const lines = new Set(input.features.lines.features.map((l) => String(l.properties?.['kind'])));
  const on: Record<SymbolId, boolean> = {
    ownship: input.ownShip === 'current',
    'ownship-stale': input.ownShip === 'stale',
    accuracy: input.accuracy,
    route: lines.has('route') || styles.has('routept'),
    draft: lines.has('draft') || styles.has('draftpt'),
    track: lines.has('track'),
    mark: styles.has('mark'),
    nogo: styles.has('nogo'),
    catch: styles.has('catch'),
    crew: styles.has('crewcur'),
    'crew-stale': styles.has('crewstale'),
    coverage: input.coverage,
    rings: input.rings,
    measure: input.measure,
    preview: input.preview,
    pin: input.pin === true,
  };
  return (Object.keys(LEGEND) as SymbolId[]).filter((id) => on[id]).map((id) => LEGEND[id]);
}

export interface MapEntry {
  readonly kind: 'ownship' | 'mark' | 'nogo' | 'catch' | 'route' | 'crew';
  /** a crew boat's name is its whole line (`crewLine`): id, position and age */
  readonly name: string;
  /** the entry's position (a route: its first point); null when it has none */
  readonly at: LatLon | null;
  readonly extra?: string;
}

export interface ListedEntry {
  readonly key: string;
  readonly text: string;
}

/**
 * The screen-reader route to the map's content: the same things the legend names, by kind,
 * with distance and bearing from own ship only when the fix is current. Without a current
 * fix the line carries the coordinates and says so, never a distance from an old position.
 */
export function accessibleMapList(entries: readonly MapEntry[], fix: Fix | null, now: number, unit: DistanceUnit): readonly ListedEntry[] {
  const { form, ageMs } = ownShipForm(fix, now);
  const from = fix !== null && form === 'current' ? fix : null;
  const word = { ownship: 'Own ship', mark: 'Mark', nogo: 'No-go mark', catch: 'Catch', route: 'Route', crew: 'Boat' } as const;
  const rows = entries.map((e, i) => {
    const rel = from !== null && e.at !== null && e.kind !== 'ownship' ? inverse(from, e.at) : null;
    const where = e.at === null || e.kind === 'crew' ? '' : ` · ${formatLatLon(e.at)}`;
    const how = rel !== null ? ` · ${formatDistance(rel.distanceM, unit)} ${formatBearing(rel.bearingDeg)} from own ship` : '';
    const stale = e.kind === 'ownship' && form === 'stale' && ageMs !== null ? ` · STALE ${formatAge(ageMs)}` : '';
    const head = e.kind === 'crew' ? e.name : `${word[e.kind]}: ${e.name}`;
    return { key: `${e.kind}-${i}`, own: e.kind === 'ownship', distanceM: rel?.distanceM ?? null, text: `${head}${e.extra === undefined ? '' : ` · ${e.extra}`}${where}${stale}${how}` };
  });
  // Own ship first, then nearest first when distances exist; the rest keep their order after them.
  const rank = (r: { own: boolean; distanceM: number | null }) => (r.own ? 0 : r.distanceM === null ? 2 : 1);
  return [...rows].sort((a, b) => rank(a) - rank(b) || (a.distanceM ?? 0) - (b.distanceM ?? 0)).map(({ key, text }) => ({ key, text }));
}

// ---- sheets (03 §3: one at a time, never a sheet over a sheet) ---------------------------------

export type ChartSheet = 'legend' | 'weather';

/** Asking for a sheet while one is open changes nothing; the open one closes first. */
export function openSheet(current: ChartSheet | null, want: ChartSheet): ChartSheet {
  return current ?? want;
}

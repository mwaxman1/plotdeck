import type { Library } from './db/library';
import { prepareGarminExport, type GarminExportItem } from './garmin/exchange';
import { formatLatLon } from './geo';
import type { GpxRoute, GpxTrack, GpxWaypoint } from './gpx';
import type { ShareContent } from './ui/SharePreview';

/**
 * What a GPX export contains, as a share preview (rules R14 and F-RTE-06 / F-FSH-08).
 *
 * Every row is derived from the same data `toGpx` writes, and `test/exportPreview.test.ts`
 * checks the rows against the real GPX output, so the preview cannot list a field the file
 * does not contain or omit one it does. `toGpx` writes only: waypoint name, position and
 * (when not empty) description; route name and each point's name and position; track name
 * and each point's position and time. Nothing else is in the file.
 */
export interface GpxData {
  readonly waypoints: readonly GpxWaypoint[];
  readonly routes: readonly GpxRoute[];
  readonly tracks: readonly GpxTrack[];
}

export const GPX_AUDIENCE = 'a GPX file you choose where to send';
export const GPX_PRECISION = 'exact: as recorded';
export const GPX_ACTION = 'Share file';

type Row = { readonly label: string; readonly value: string };

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

function waypointRows(waypoints: readonly GpxWaypoint[]): Row[] {
  const [only] = waypoints;
  if (only !== undefined && waypoints.length === 1) {
    return [
      { label: 'Waypoint name', value: only.name },
      { label: 'Waypoint position', value: formatLatLon(only) },
      ...(only.notes === '' ? [] : [{ label: 'Waypoint note', value: only.notes }]),
    ];
  }
  if (waypoints.length === 0) return [];
  const noted = waypoints.filter((w) => w.notes !== '').length;
  return [
    { label: 'Waypoints', value: `${plural(waypoints.length, 'waypoint')}, each with its name and position` },
    ...(noted === 0 ? [] : [{ label: 'Waypoint notes', value: `${noted} of ${waypoints.length}` }]),
  ];
}

function routeRows(routes: readonly GpxRoute[]): Row[] {
  const [only] = routes;
  if (only !== undefined && routes.length === 1) {
    const first = only.points[0];
    const last = only.points[only.points.length - 1];
    const span = first === undefined || last === undefined ? '' : `, from ${formatLatLon(first)} to ${formatLatLon(last)}`;
    return [
      { label: 'Route name', value: only.name },
      { label: 'Route points', value: `${plural(only.points.length, 'named point')}${span}` },
    ];
  }
  if (routes.length === 0) return [];
  const points = routes.reduce((n, r) => n + r.points.length, 0);
  return [{ label: 'Routes', value: `${plural(routes.length, 'route')}, ${plural(points, 'named point')} in all` }];
}

function trackRows(tracks: readonly GpxTrack[]): Row[] {
  const [only] = tracks;
  if (only !== undefined && tracks.length === 1) {
    const first = only.points[0];
    const last = only.points[only.points.length - 1];
    return [
      { label: 'Track name', value: only.name },
      { label: 'Track points', value: `${plural(only.points.length, 'point')}, each with a position and a time` },
      ...(first === undefined || last === undefined ? [] : [{ label: 'Track times', value: `${first.t} to ${last.t}` }]),
    ];
  }
  if (tracks.length === 0) return [];
  const points = tracks.reduce((n, t) => n + t.points.length, 0);
  return [{ label: 'Tracks', value: `${plural(tracks.length, 'track')}, ${plural(points, 'point')} in all, each with a position and a time` }];
}

/** Fields that stay on the phone, by what the file holds. Photos and catches never go in GPX. */
function withheldFor(data: GpxData): string[] {
  return [
    'Photos',
    data.waypoints.length > 0 || data.routes.length > 0 || data.tracks.length > 0 ? 'Catch details' : 'Catches',
    ...(data.waypoints.length > 0 ? ['Mark type, tags, accuracy and capture source'] : []),
    ...(data.routes.length > 0 ? ['Unsaved route drafts', 'Route folder, tags and PlotDeck-only route settings'] : []),
    ...(data.tracks.length > 0 ? ['Trip notes, effort statistics and point accuracy'] : []),
  ];
}

/** The share preview for one GPX file holding `data`. `filename` is shown when the file is named. */
export function gpxShareContent(data: GpxData, filename?: string): ShareContent {
  return {
    audience: GPX_AUDIENCE,
    leaving: [
      ...(filename === undefined ? [] : [{ label: 'File name', value: filename }]),
      ...waypointRows(data.waypoints),
      ...routeRows(data.routes),
      ...trackRows(data.tracks),
    ],
    withheld: withheldFor(data),
    precision: GPX_PRECISION,
    action: GPX_ACTION,
  };
}

/** The GPX data of a Garmin-oriented single export, as `prepareGarminExport` writes it. */
export function garminItemData(item: GarminExportItem): GpxData {
  return {
    waypoints: item.kind === 'waypoint' ? [item.value] : [],
    routes: item.kind === 'route' ? [item.value] : [],
    tracks: item.kind === 'track' ? [item.value] : [],
  };
}

/**
 * The preview for one mark, saved route revision or trip track. Throws what the export would
 * throw (no name, no positions), so a refusal appears before any sheet opens.
 */
export function garminSharePreview(item: GarminExportItem): ShareContent {
  const bundle = prepareGarminExport(item);
  return gpxShareContent(garminItemData(item), bundle.filename);
}

export const libraryGpxFilename = (now: Date): string => `plotdeck-${now.toISOString().slice(0, 10)}.gpx`;

/** What Library `Export GPX` writes: every mark, each route's latest saved revision, every trip with a track. */
export function libraryGpxData(lib: Library): GpxData {
  return {
    waypoints: lib.marks.list().map((m) => ({ name: m.name, lat: m.lat, lon: m.lon, notes: m.notes })),
    routes: lib.routes.allLatest().map((r) => ({ name: r.name, points: r.points })),
    tracks: lib.trips
      .list()
      .filter((t) => lib.tracks.count(t.id) > 0)
      .map((t) => ({ name: t.name, points: lib.tracks.points(t.id) })),
  };
}

/** After the share sheet: only what the app knows, that a file was made (copy rule 7). */
export function libraryCompletion(name: string, data: GpxData): string {
  return `${name} holds ${data.waypoints.length} mark(s) as waypoints, ${data.routes.length} route(s) at their latest saved revision and ${data.tracks.length} track(s). Unsaved route drafts, catch details and PlotDeck-only fields are not in GPX.`;
}

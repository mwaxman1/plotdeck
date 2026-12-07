import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { isValidLatLon, type LatLon } from './geo';
import { MAX_ROUTE_POINTS } from './routeDraft';

export interface NamedPoint extends LatLon {
  readonly name: string;
}

export interface GpxWaypoint extends NamedPoint {
  readonly notes: string;
}

export interface GpxRoute {
  readonly name: string;
  readonly points: readonly NamedPoint[];
}

export interface GpxTrack {
  readonly name: string;
  readonly points: readonly (LatLon & { readonly t: string })[];
}

// ---- export ----------------------------------------------------------------------

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const ll = (p: LatLon): string => `lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}"`;

/** GPX 1.1. PlotDeck-only fields (leg modes, authority, dwell) have no GPX meaning and are not written. */
export function toGpx(data: {
  readonly waypoints: readonly GpxWaypoint[];
  readonly routes: readonly GpxRoute[];
  readonly tracks: readonly GpxTrack[];
}): string {
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="PlotDeck" xmlns="http://www.topografix.com/GPX/1/1">',
  ];
  for (const w of data.waypoints) {
    out.push(`  <wpt ${ll(w)}><name>${esc(w.name)}</name>${w.notes === '' ? '' : `<desc>${esc(w.notes)}</desc>`}</wpt>`);
  }
  for (const r of data.routes) {
    out.push(`  <rte><name>${esc(r.name)}</name>`);
    for (const p of r.points) out.push(`    <rtept ${ll(p)}><name>${esc(p.name)}</name></rtept>`);
    out.push('  </rte>');
  }
  for (const t of data.tracks) {
    out.push(`  <trk><name>${esc(t.name)}</name><trkseg>`);
    for (const p of t.points) out.push(`    <trkpt ${ll(p)}><time>${esc(p.t)}</time></trkpt>`);
    out.push('  </trkseg></trk>');
  }
  out.push('</gpx>', '');
  return out.join('\n');
}

// ---- import (untrusted input) ------------------------------------------------------

export const GPX_MAX_BYTES = 20 * 1024 * 1024;
export const GPX_MAX_TRACK_POINTS = 50_000;

export interface GpxImport {
  readonly waypoints: readonly GpxWaypoint[];
  readonly routes: readonly GpxRoute[];
  readonly tracks: readonly GpxTrack[];
  /** every skipped item and every dropped field, so nothing is lost silently */
  readonly problems: readonly string[];
  /** every dropped field, per item, by its source path (e.g. `wpt.extensions.WaypointExtension.Depth`) */
  readonly fieldLoss: readonly FieldLoss[];
}

export interface FieldLoss {
  readonly item: string;
  readonly field: string;
  readonly value: string;
}

const ARRAYS = new Set(['wpt', 'rte', 'rtept', 'trk', 'trkseg', 'trkpt']);
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  htmlEntities: false,
  isArray: (name) => ARRAYS.has(name),
});

type Node = Record<string, unknown>;
const asNode = (v: unknown): Node => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Node) : {});
const asList = (v: unknown): Node[] => (Array.isArray(v) ? v.map(asNode) : []);
function text(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number') return String(v);
  const t = asNode(v)['#text'];
  return typeof t === 'string' || typeof t === 'number' ? String(t).trim() : '';
}
function coords(n: Node): LatLon | null {
  const lat = Number(text(n['@lat']));
  const lon = Number(text(n['@lon']));
  const p = { lat, lon };
  return text(n['@lat']) === '' || text(n['@lon']) === '' || !isValidLatLon(p) ? null : p;
}

/** Leaf paths under a dropped value, so nested extensions (depth, temperature) are named, not hidden. */
function leaves(path: string, v: unknown, out: { field: string; value: string }[]): void {
  if (Array.isArray(v)) v.forEach((x) => leaves(path, x, out));
  else if (typeof v === 'object' && v !== null) {
    const entries = Object.entries(v as Node);
    if (entries.length === 0) out.push({ field: path, value: '' });
    for (const [k, x] of entries) leaves(k === '#text' ? path : `${path}.${k.replace(/^@/, '')}`, x, out);
  } else out.push({ field: path, value: String(v ?? '').trim() });
}

/**
 * Child elements/attributes PlotDeck does not keep: the tag name goes into the one-line
 * summary, and each leaf goes into the per-item loss list with its source path.
 */
function dropped(
  nodes: readonly Node[],
  kept: readonly string[],
  into: Set<string>,
  source: string,
  item: (index: number) => string,
  loss: FieldLoss[],
): void {
  nodes.forEach((n, i) => {
    for (const key of Object.keys(n)) {
      if (kept.includes(key)) continue;
      into.add(key.replace(/^@/, ''));
      const found: { field: string; value: string }[] = [];
      leaves(`${source}.${key.replace(/^@/, '')}`, n[key], found);
      for (const f of found) loss.push({ item: item(i), ...f });
    }
  });
}

/**
 * Parses GPX 1.0/1.1 waypoints and routes. Rejects DOCTYPE/entity declarations outright
 * (GPX never needs them), invalid XML and oversize input. Invalid waypoints are skipped;
 * a route with any invalid point, or more than 100 points, is skipped whole rather than
 * silently reshaped. A track is accepted only when it has one valid, time-ordered
 * segment; multi-segment tracks are skipped whole rather than joined deceptively.
 */
export function parseGpx(xml: string): GpxImport {
  // The byte limit is enforced on the file size before reading (app/import.tsx); this bounds
  // the decoded text as well, in characters, which is never more than its UTF-8 bytes.
  if (xml.length > GPX_MAX_BYTES) throw new Error('File is larger than the 20 MiB import limit.');
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('GPX with DOCTYPE or entity declarations is not accepted.');
  const valid = XMLValidator.validate(xml);
  if (valid !== true) throw new Error(`Not valid XML (line ${valid.err.line}): ${valid.err.msg}`);
  const gpx = asNode(asNode(parser.parse(xml))['gpx']);
  if (Object.keys(gpx).length === 0) throw new Error('No <gpx> root element.');

  const problems: string[] = [];
  const lost = new Set<string>();
  const fieldLoss: FieldLoss[] = [];
  // gpx attributes (version, creator, namespaces) describe the file, not user data.
  dropped([gpx], ['wpt', 'rte', 'trk'].concat(Object.keys(gpx).filter((k) => k.startsWith('@'))), lost, 'gpx', () => 'File', fieldLoss);

  const wpts = asList(gpx['wpt']);
  dropped(wpts, ['name', 'desc', '@lat', '@lon'], lost, 'wpt', (i) => `Waypoint "${text(wpts[i]!['name']) || `Waypoint ${i + 1}`}"`, fieldLoss);
  const waypoints: GpxWaypoint[] = [];
  wpts.forEach((w, i) => {
    const p = coords(w);
    const name = text(w['name']) || `Waypoint ${i + 1}`;
    if (p === null) problems.push(`Skipped waypoint "${name}": invalid or missing coordinates.`);
    else waypoints.push({ ...p, name, notes: text(w['desc']) });
  });

  const routes: GpxRoute[] = [];
  asList(gpx['rte']).forEach((r, i) => {
    const name = text(r['name']) || `Route ${i + 1}`;
    const pts = asList(r['rtept']);
    dropped([r], ['name', 'rtept'], lost, 'rte', () => `Route "${name}"`, fieldLoss);
    dropped(pts, ['name', '@lat', '@lon'], lost, 'rtept', (j) => `Route "${name}" point ${j + 1}`, fieldLoss);
    const points = pts.map((p, j) => {
      const c = coords(p);
      return c === null ? null : { ...c, name: text(p['name']) || `RP${j + 1}` };
    });
    if (points.length === 0) problems.push(`Skipped route "${name}": no points.`);
    else if (points.length > MAX_ROUTE_POINTS) {
      problems.push(`Skipped route "${name}": ${points.length} points exceeds the ${MAX_ROUTE_POINTS}-point limit (not truncated).`);
    } else if (points.some((p) => p === null)) {
      problems.push(`Skipped route "${name}": one or more points have invalid coordinates.`);
    } else routes.push({ name, points: points.filter((p): p is NamedPoint => p !== null) });
  });

  const tracks: GpxTrack[] = [];
  asList(gpx['trk']).forEach((trk, i) => {
    const name = text(trk['name']) || `Track ${i + 1}`;
    dropped([trk], ['name', 'trkseg'], lost, 'trk', () => `Track "${name}"`, fieldLoss);
    const segments = asList(trk['trkseg']);
    if (segments.length !== 1) {
      problems.push(`Skipped track "${name}": ${segments.length} segments; only one continuous segment is supported.`);
      return;
    }
    dropped(segments, ['trkpt'], lost, 'trkseg', () => `Track "${name}"`, fieldLoss);
    const raw = asList(segments[0]!['trkpt']);
    dropped(raw, ['@lat', '@lon', 'time'], lost, 'trkpt', (j) => `Track "${name}" point ${j + 1}`, fieldLoss);
    if (raw.length === 0 || raw.length > GPX_MAX_TRACK_POINTS) {
      problems.push(`Skipped track "${name}": ${raw.length} points; supported range is 1–${GPX_MAX_TRACK_POINTS}.`);
      return;
    }
    const points = raw.map((p) => {
      const c = coords(p);
      const ms = Date.parse(text(p['time']));
      return c === null || !Number.isFinite(ms) ? null : { ...c, t: new Date(ms).toISOString() };
    });
    if (points.some((p) => p === null)) {
      problems.push(`Skipped track "${name}": one or more points have invalid coordinates or missing/invalid time.`);
      return;
    }
    const validPoints = points.filter((p): p is NonNullable<typeof p> => p !== null);
    if (validPoints.some((p, j) => j > 0 && p.t < validPoints[j - 1]!.t)) {
      problems.push(`Skipped track "${name}": point times are out of order.`);
      return;
    }
    tracks.push({ name, points: validPoints });
  });
  if (lost.size > 0) problems.push(`Fields not kept: ${[...lost].sort().join(', ')}.`);
  return { waypoints, routes, tracks, problems, fieldLoss };
}

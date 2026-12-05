import type * as GeoJSON from 'geojson';
import type { Row, SqlDb } from '../db/driver';
import type { LatLon } from '../geo';

/**
 * Queries over a pack's feature-index.sqlite (schema: tools/chartpack/extract.py). The file is
 * read-only; every value shown comes from a stored source record — nothing is interpolated.
 */
export interface FeatureSummary {
  readonly fid: string;
  readonly objl: string;
  readonly className: string;
  readonly name: string | null;
  readonly cell: string;
  readonly band: number;
  readonly depthMin: number | null;
  readonly depthMax: number | null;
  readonly center: LatLon;
}

export interface AttributeLine {
  readonly acronym: string;
  readonly value: string;
  /** decoded enumeration meaning(s) from GDAL's S-57 tables, when the attribute is enumerated */
  readonly meaning: string | null;
}

export interface CellInfo {
  readonly name: string;
  readonly title: string;
  readonly band: number;
  readonly cscale: number;
  readonly compilationScale: number | null;
  readonly edition: number;
  readonly update: number;
  readonly issueDate: string | null;
  readonly updateDate: string | null;
  readonly horizontalDatum: string;
  readonly soundingDatum: string;
  readonly verticalDatum: string;
  readonly depthUnits: string;
}

export interface FeatureDetail extends FeatureSummary {
  readonly rcid: number;
  readonly rver: number | null;
  readonly lnam: string | null;
  readonly fidn: number | null;
  readonly fids: number | null;
  readonly prim: string;
  readonly geometry: GeoJSON.Geometry;
  readonly attributes: readonly AttributeLine[];
  readonly cellInfo: CellInfo;
  /** sounding datum that applies at this feature (M_SDAT override or the cell's DSPM) */
  readonly datum: DatumAt | null;
}

export interface DatumAt {
  readonly cell: string;
  readonly band: number;
  readonly code: number | null;
  readonly name: string;
  readonly source: 'M_SDAT' | 'DSPM';
  readonly depthUnits: string;
}

export const BAND_NAMES: Record<number, string> = { 1: 'overview', 2: 'general', 3: 'coastal', 4: 'approach', 5: 'harbour', 6: 'berthing' };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

// --- geometry --------------------------------------------------------------------------

type Pos = readonly number[];

function inRing(p: LatLon, ring: readonly Pos[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as [number, number];
    const [xj, yj] = ring[j] as [number, number];
    if (yi > p.lat !== yj > p.lat && p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function polygonsOf(g: GeoJSON.Geometry): readonly (readonly (readonly Pos[])[])[] {
  if (g.type === 'Polygon') return [g.coordinates];
  if (g.type === 'MultiPolygon') return g.coordinates;
  if (g.type === 'GeometryCollection') return g.geometries.flatMap(polygonsOf);
  return [];
}

export function containsPoint(g: GeoJSON.Geometry, p: LatLon): boolean {
  return polygonsOf(g).some((poly) => poly[0] !== undefined && inRing(p, poly[0]) && !poly.slice(1).some((hole) => inRing(p, hole)));
}

/** Metres per degree at a latitude (local equirectangular; fine for tap tolerances of tens of metres). */
function mPerDeg(lat: number): { x: number; y: number } {
  return { x: 111_320 * Math.cos((lat * Math.PI) / 180), y: 110_574 };
}

function segDistM(p: LatLon, a: Pos, b: Pos): number {
  const k = mPerDeg(p.lat);
  const ax = (a[0]! - p.lon) * k.x, ay = (a[1]! - p.lat) * k.y;
  const bx = (b[0]! - p.lon) * k.x, by = (b[1]! - p.lat) * k.y;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Distance in metres from p to a point/line geometry; 0 inside an area. */
export function distanceM(g: GeoJSON.Geometry, p: LatLon): number {
  switch (g.type) {
    case 'Point':
      return segDistM(p, g.coordinates, g.coordinates);
    case 'MultiPoint':
      return Math.min(...g.coordinates.map((c) => segDistM(p, c, c)));
    case 'LineString':
      return Math.min(...g.coordinates.slice(1).map((c, i) => segDistM(p, g.coordinates[i]!, c)));
    case 'MultiLineString':
      return Math.min(...g.coordinates.map((l) => distanceM({ type: 'LineString', coordinates: l }, p)));
    case 'Polygon':
    case 'MultiPolygon':
      return containsPoint(g, p) ? 0 : Math.min(...polygonsOf(g).flatMap((poly) => poly.map((r) => distanceM({ type: 'LineString', coordinates: r as Pos[] as GeoJSON.Position[] }, p))));
    case 'GeometryCollection':
      return Math.min(...g.geometries.map((x) => distanceM(x, p)));
  }
}

// --- queries ---------------------------------------------------------------------------

function summary(r: Row): FeatureSummary {
  return {
    fid: String(r['fid']),
    objl: String(r['objl']),
    className: strOrNull(r['class_name']) ?? String(r['objl']),
    name: strOrNull(r['name']),
    cell: String(r['cell']),
    band: Number(r['band']),
    depthMin: num(r['depth_min']),
    depthMax: num(r['depth_max']),
    center: { lon: (Number(r['minx']) + Number(r['maxx'])) / 2, lat: (Number(r['miny']) + Number(r['maxy'])) / 2 },
  };
}

const SELECT = `SELECT f.fid, f.objl, c.name AS class_name, f.name, f.cell, f.band, f.depth_min, f.depth_max, f.minx, f.miny, f.maxx, f.maxy
                FROM features f LEFT JOIN classes c ON c.acronym = f.objl`;

/** Search by object name, class acronym/name or any raw attribute value. */
export function searchFeatures(db: SqlDb, query: string, limit = 50): readonly FeatureSummary[] {
  const q = query.trim();
  if (q === '') return [];
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  return db
    .all(
      `${SELECT}
       WHERE f.name LIKE ? ESCAPE '\\' OR f.objl = ? OR c.name LIKE ? ESCAPE '\\' OR f.attrs LIKE ? ESCAPE '\\'
       ORDER BY (f.name LIKE ? ESCAPE '\\') DESC, f.band DESC, f.name
       LIMIT ?`,
      [like, q.toUpperCase(), like, like, like, limit],
    )
    .map(summary);
}

// Map-structure classes: shown as coverage/datum/quality context, not as tapped objects.
const META = new Set(['M_COVR', 'M_QUAL', 'M_SDAT', 'M_VDAT', 'M_NPUB', 'M_NSYS', 'M_CSCL', 'M_HOPA', 'M_ACCY', 'M_SREL']);

/**
 * Chart objects at a tapped point: points/lines within `tolM`, areas containing the point.
 * Points first, then lines, then areas (finest band first within each). Each fid once.
 */
export function featuresAt(db: SqlDb, p: LatLon, tolM: number, limit = 30): readonly FeatureSummary[] {
  const k = mPerDeg(p.lat);
  const dx = tolM / k.x, dy = tolM / k.y;
  const rows = db.all(
    `SELECT f.fid, f.objl, c.name AS class_name, f.name, f.cell, f.band, f.depth_min, f.depth_max, f.minx, f.miny, f.maxx, f.maxy, f.geom
     FROM features f LEFT JOIN classes c ON c.acronym = f.objl
     WHERE f.minx <= ? AND f.maxx >= ? AND f.miny <= ? AND f.maxy >= ?`,
    [p.lon + dx, p.lon - dx, p.lat + dy, p.lat - dy],
  );
  const hits: { s: FeatureSummary; rank: number }[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const s = summary(r);
    if (META.has(s.objl) || seen.has(s.fid)) continue;
    const g = JSON.parse(String(r['geom'])) as GeoJSON.Geometry;
    const d = distanceM(g, p);
    if (d > tolM) continue;
    seen.add(s.fid);
    const rank = g.type.includes('Point') ? 0 : g.type.includes('Line') ? 1 : 2;
    hits.push({ s, rank });
  }
  return hits.sort((a, b) => a.rank - b.rank || b.s.band - a.s.band).slice(0, limit).map((h) => h.s);
}

function decodeValue(enums: Map<string, string>, acronym: string, v: unknown): AttributeLine | null {
  if (v === null || v === undefined || (Array.isArray(v) && v.length === 0)) return null;
  const parts = Array.isArray(v) ? v.map(String) : [String(v)];
  const meanings = parts.map((x) => enums.get(`${acronym}|${x}`));
  return {
    acronym,
    value: parts.join(', '),
    meaning: meanings.some((m) => m !== undefined) ? meanings.map((m, i) => m ?? `code ${parts[i]}`).join(', ') : null,
  };
}

const PROVENANCE = new Set(['RCID', 'PRIM', 'GRUP', 'OBJL', 'RVER', 'AGEN', 'FIDN', 'FIDS', 'LNAM', 'LNAM_REFS', 'FFPT_RIND']);

function enumName(db: SqlDb, attr: string, code: unknown): string {
  if (code === null || code === undefined) return 'unknown';
  const r = db.get(`SELECT meaning FROM enums WHERE attr = ? AND code = ?`, [attr, String(code)]);
  return r === undefined ? `code ${String(code)}` : String(r['meaning']);
}

export function cellInfo(db: SqlDb, name: string): CellInfo | undefined {
  const c = db.get(`SELECT * FROM cells WHERE name = ?`, [name]);
  if (c === undefined) return undefined;
  const dsid = JSON.parse(String(c['dsid_json'])) as Record<string, unknown>;
  return {
    name,
    title: String(c['title']),
    band: Number(c['band']),
    cscale: Number(c['cscale']),
    compilationScale: num(dsid['DSPM_CSCL']),
    edition: Number(c['edtn']),
    update: Number(c['updn']),
    issueDate: strOrNull(c['isdt']),
    updateDate: strOrNull(c['uadt']),
    horizontalDatum: enumName(db, 'HORDAT', c['hdat']),
    soundingDatum: enumName(db, 'VERDAT', c['sdat']),
    verticalDatum: enumName(db, 'VERDAT', c['vdat']),
    depthUnits: enumName(db, 'DUNITS', c['duni']),
  };
}

interface AreaRow {
  readonly cell: string;
  readonly band: number;
  readonly objl: string;
  readonly attrs: Record<string, unknown>;
  readonly verdat: number | null;
  readonly geom: GeoJSON.Geometry;
}

/** Meta areas (M_COVR, M_SDAT, M_QUAL) whose bbox holds p, parsed. */
function metaAreasAt(db: SqlDb, p: LatLon, classes: readonly string[]): readonly AreaRow[] {
  return db
    .all(
      `SELECT cell, band, objl, attrs, verdat, geom FROM features
       WHERE objl IN (${classes.map(() => '?').join(',')}) AND minx <= ? AND maxx >= ? AND miny <= ? AND maxy >= ?`,
      [...classes, p.lon, p.lon, p.lat, p.lat],
    )
    .map((r) => ({
      cell: String(r['cell']),
      band: Number(r['band']),
      objl: String(r['objl']),
      attrs: JSON.parse(String(r['attrs'])) as Record<string, unknown>,
      verdat: num(r['verdat']),
      geom: JSON.parse(String(r['geom'])) as GeoJSON.Geometry,
    }))
    .filter((a) => containsPoint(a.geom, p));
}

/** Finest-band cell whose M_COVR (CATCOV = 1, coverage available) contains p; null outside the pack. */
export function coverageAt(db: SqlDb, p: LatLon): { readonly cell: string; readonly band: number } | null {
  const covs = metaAreasAt(db, p, ['M_COVR']).filter((a) => a.attrs['CATCOV'] === 1);
  const best = [...covs].sort((a, b) => b.band - a.band || a.cell.localeCompare(b.cell))[0];
  return best === undefined ? null : { cell: best.cell, band: best.band };
}

/**
 * Effective sounding datum at p, in `inCell` or else the finest covering cell: an M_SDAT
 * area of that cell containing p overrides the cell's DSPM sounding datum.
 */
export function datumAt(db: SqlDb, p: LatLon, inCell?: { readonly cell: string; readonly band: number }): DatumAt | null {
  const cov = inCell ?? coverageAt(db, p);
  if (cov === null) return null;
  const info = cellInfo(db, cov.cell);
  const local = metaAreasAt(db, p, ['M_SDAT']).find((a) => a.cell === cov.cell && a.verdat !== null);
  const c = db.get(`SELECT sdat FROM cells WHERE name = ?`, [cov.cell]);
  const code = local !== undefined ? local.verdat : num(c?.['sdat']);
  return {
    cell: cov.cell,
    band: cov.band,
    code,
    name: enumName(db, 'VERDAT', code),
    source: local !== undefined ? 'M_SDAT' : 'DSPM',
    depthUnits: info?.depthUnits ?? 'unknown',
  };
}

/** M_QUAL zone of confidence at p in a given cell, or null when that cell has no quality area there. */
export function qualityAt(db: SqlDb, p: LatLon, cell: string): { readonly catzoc: number | null; readonly meaning: string } | null {
  const q = metaAreasAt(db, p, ['M_QUAL']).find((a) => a.cell === cell);
  if (q === undefined) return null;
  const catzoc = num(q.attrs['CATZOC']);
  return { catzoc, meaning: enumName(db, 'CATZOC', catzoc) };
}

export function featureDetail(db: SqlDb, fid: string): FeatureDetail | undefined {
  const r = db.get(
    `SELECT f.*, c.name AS class_name FROM features f LEFT JOIN classes c ON c.acronym = f.objl WHERE f.fid = ?`,
    [fid],
  );
  if (r === undefined) return undefined;
  const s = summary(r);
  const attrs = JSON.parse(String(r['attrs'])) as Record<string, unknown>;
  const acronyms = Object.keys(attrs).filter((a) => !PROVENANCE.has(a));
  const enums = new Map<string, string>();
  if (acronyms.length > 0) {
    for (const e of db.all(`SELECT attr, code, meaning FROM enums WHERE attr IN (${acronyms.map(() => '?').join(',')})`, acronyms)) {
      enums.set(`${String(e['attr'])}|${String(e['code'])}`, String(e['meaning']));
    }
  }
  const info = cellInfo(db, s.cell);
  if (info === undefined) return undefined;
  const prim = { 1: 'point', 2: 'line', 3: 'area', 255: 'none' }[Number(r['prim'])] ?? `code ${String(r['prim'])}`;
  return {
    ...s,
    rcid: Number(r['rcid']),
    rver: num(r['rver']),
    lnam: strOrNull(r['lnam']),
    fidn: num(r['fidn']),
    fids: num(r['fids']),
    prim,
    geometry: JSON.parse(String(r['geom'])) as GeoJSON.Geometry,
    attributes: acronyms.flatMap((a) => decodeValue(enums, a, attrs[a]) ?? []),
    cellInfo: info,
    datum: datumAt(db, s.center, { cell: s.cell, band: s.band }),
  };
}

/** "2.1 – 5 metres" / "3.4 metres" from stored depth values; null when the record has none. */
export function depthText(min: number | null, max: number | null, units: string): string | null {
  if (min === null && max === null) return null;
  if (min === null || max === null || min === max) return `${String(min ?? max)} ${units}`;
  return `${min} – ${max} ${units}`;
}

/** One-line list subtitle: class, band, depth (if recorded) and source cell. */
export function summaryLine(s: FeatureSummary, units: string): string {
  const depth = depthText(s.depthMin, s.depthMax, units);
  return [`${s.className} (${s.objl})`, depth, `${BAND_NAMES[s.band] ?? `band ${s.band}`} · ${s.cell}`].filter((x) => x !== null).join(' · ');
}

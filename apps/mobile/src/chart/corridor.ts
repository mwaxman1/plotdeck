import type * as GeoJSON from 'geojson';
import type { SqlDb } from '../db/driver';
import { inverse, type LatLon } from '../geo';
import { containsPoint, polygonsOf } from './featureIndex';

/**
 * Route clearance screening against charted depth areas. It answers one narrow question —
 * does a leg cross a charted DEPARE/DRGARE whose minimum depth (DRVAL1) is shallower than the
 * clearance the user entered? — and only where the answer is comparable: the depth must be
 * in metres below the reference sounding datum, inside chart coverage, in a surveyed area
 * with a stated zone of confidence. Everywhere else the leg is "unchecked" with the
 * reason. A clear result is not proof of obstacle-free water, and routes are never generated.
 */
export const CLEARANCE_CAVEAT =
  'Advisory screening only. Charted depth areas only. Dense bathymetry is not proof of obstacle-free water: wrecks, obstructions, rocks, uncharted shoaling, tide and your own draft are not checked here.';

export const SAMPLE_SPACING_M = 25;

export interface Finding {
  readonly fid: string;
  readonly objl: string;
  readonly cell: string;
  readonly band: number;
  readonly depthMin: number | null;
  readonly at: LatLon;
}

export interface LegResult {
  readonly leg: number;
  readonly from: LatLon;
  readonly to: LatLon;
  readonly status: 'clear' | 'shallow' | 'unchecked';
  readonly shallow: readonly Finding[];
  readonly land: readonly Finding[];
  readonly reasons: readonly string[];
}

interface Area {
  readonly fid: string;
  readonly cell: string;
  readonly band: number;
  readonly objl: string;
  readonly depthMin: number | null;
  readonly verdat: number | null;
  readonly attrs: Record<string, unknown>;
  readonly geom: GeoJSON.Geometry;
  readonly bbox: readonly [number, number, number, number];
}

const CLASSES = ['M_COVR', 'M_SDAT', 'M_QUAL', 'DEPARE', 'DRGARE', 'UNSARE', 'LNDARE'];

function loadAreas(db: SqlDb, a: LatLon, b: LatLon): readonly Area[] {
  return db
    .all(
      `SELECT fid, cell, band, objl, depth_min, verdat, attrs, geom, minx, miny, maxx, maxy FROM features
       WHERE objl IN (${CLASSES.map(() => '?').join(',')}) AND minx <= ? AND maxx >= ? AND miny <= ? AND maxy >= ?`,
      [...CLASSES, Math.max(a.lon, b.lon), Math.min(a.lon, b.lon), Math.max(a.lat, b.lat), Math.min(a.lat, b.lat)],
    )
    .map((r) => ({
      fid: String(r['fid']),
      cell: String(r['cell']),
      band: Number(r['band']),
      objl: String(r['objl']),
      depthMin: typeof r['depth_min'] === 'number' ? r['depth_min'] : null,
      verdat: typeof r['verdat'] === 'number' ? r['verdat'] : null,
      attrs: JSON.parse(String(r['attrs'])) as Record<string, unknown>,
      geom: JSON.parse(String(r['geom'])) as GeoJSON.Geometry,
      bbox: [Number(r['minx']), Number(r['miny']), Number(r['maxx']), Number(r['maxy'])] as const,
    }))
    .filter((x) => polygonsOf(x.geom).length > 0);
}

const inBox = (p: LatLon, b: Area['bbox']) => p.lon >= b[0] && p.lon <= b[2] && p.lat >= b[1] && p.lat <= b[3];

function cross(o: readonly number[], a: readonly number[], b: readonly number[]): number {
  return (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
}

/**
 * Smallest t in [0, 1] where segment a->b enters the area (0 if a is inside), else null.
 * ponytail: straight segment in lon/lat. Over coastal legs of a few km the offset from the
 * geodesic is centimetres; use a geodesic intersection before screening ocean passages.
 */
export function entryParam(a: LatLon, b: LatLon, g: GeoJSON.Geometry): number | null {
  if (containsPoint(g, a)) return 0;
  const p = [a.lon, a.lat];
  const q = [b.lon, b.lat];
  let best: number | null = null;
  for (const poly of polygonsOf(g)) {
    for (const ring of poly) {
      for (let i = 1; i < ring.length; i++) {
        const r = ring[i - 1]!;
        const s = ring[i]!;
        const d1 = cross(r, s, p), d2 = cross(r, s, q), d3 = cross(p, q, r), d4 = cross(p, q, s);
        if (d1 * d2 < 0 && d3 * d4 < 0) {
          const t = d1 / (d1 - d2);
          if (best === null || t < best) best = t;
        }
      }
    }
  }
  return best;
}

const lerp = (a: LatLon, b: LatLon, t: number): LatLon => ({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t });

export interface Reference {
  /** S-57 VERDAT code of the sounding datum the clearance is stated against */
  readonly code: number;
  readonly name: string;
}

export function checkLeg(db: SqlDb, leg: number, a: LatLon, b: LatLon, clearanceM: number, ref: Reference): LegResult {
  const areas = loadAreas(db, a, b);
  const byCell = (cell: string, objl: string, p: LatLon) => areas.filter((x) => x.cell === cell && x.objl === objl && inBox(p, x.bbox) && containsPoint(x.geom, p));
  const cellRow = new Map<string, { sdat: number | null; duni: number | null }>();
  const cellMeta = (cell: string) => {
    let c = cellRow.get(cell);
    if (c === undefined) {
      const r = db.get(`SELECT sdat, duni FROM cells WHERE name = ?`, [cell]);
      c = { sdat: typeof r?.['sdat'] === 'number' ? r['sdat'] : null, duni: typeof r?.['duni'] === 'number' ? r['duni'] : null };
      cellRow.set(cell, c);
    }
    return c;
  };
  const reasons = new Map<string, number>();
  const note = (text: string) => reasons.set(text, (reasons.get(text) ?? 0) + 1);
  const bestCells = new Set<string>();

  const n = Math.max(1, Math.ceil(inverse(a, b).distanceM / SAMPLE_SPACING_M));
  for (let i = 0; i <= n; i++) {
    const p = lerp(a, b, i / n);
    const cov = areas
      .filter((x) => x.objl === 'M_COVR' && x.attrs['CATCOV'] === 1 && inBox(p, x.bbox) && containsPoint(x.geom, p))
      .sort((x, y) => y.band - x.band)[0];
    if (cov === undefined) {
      note('outside chart pack coverage');
      continue;
    }
    bestCells.add(cov.cell);
    const meta = cellMeta(cov.cell);
    if (meta.duni !== 1) note(`${cov.cell}: depth units are not metres`);
    const sdat = byCell(cov.cell, 'M_SDAT', p)[0]?.verdat ?? meta.sdat;
    if (sdat !== ref.code) note(`${cov.cell}: depths here refer to a different sounding datum (S-57 VERDAT ${sdat ?? 'unknown'}), not ${ref.name}`);
    const qual = byCell(cov.cell, 'M_QUAL', p)[0];
    if (qual === undefined) note(`${cov.cell}: no survey quality (M_QUAL) recorded`);
    else if (qual.attrs['CATZOC'] === 6 || qual.attrs['CATZOC'] === null || qual.attrs['CATZOC'] === undefined) note(`${cov.cell}: survey quality not assessed (zone of confidence U or missing)`);
    if (byCell(cov.cell, 'UNSARE', p).length > 0) note(`${cov.cell}: unsurveyed area`);
    const depth = [...byCell(cov.cell, 'DEPARE', p), ...byCell(cov.cell, 'DRGARE', p), ...byCell(cov.cell, 'LNDARE', p)];
    if (depth.length === 0) note(`${cov.cell}: no depth area charted here`);
    else if (depth.some((d) => d.objl !== 'LNDARE' && d.depthMin === null)) note(`${cov.cell}: depth area without a minimum depth (DRVAL1)`);
  }

  const finding = (x: Area, t: number): Finding => ({ fid: x.fid, objl: x.objl, cell: x.cell, band: x.band, depthMin: x.depthMin, at: lerp(a, b, t) });
  const shallow: Finding[] = [];
  const land: Finding[] = [];
  for (const x of areas) {
    if (!bestCells.has(x.cell)) continue;
    const isLand = x.objl === 'LNDARE';
    const isShallow = (x.objl === 'DEPARE' || x.objl === 'DRGARE') && x.depthMin !== null && x.depthMin < clearanceM;
    if (!isLand && !isShallow) continue;
    const t = entryParam(a, b, x.geom);
    if (t === null) continue;
    (isLand ? land : shallow).push(finding(x, t));
  }
  const byPosition = (f1: Finding, f2: Finding) => inverse(a, f1.at).distanceM - inverse(a, f2.at).distanceM;
  const reasonList = [...reasons.entries()].map(([text, count]) => (count > 1 ? `${text} (${count} of ${n + 1} sample points)` : text));
  // Depth comparisons are only reported where every reference matched along the leg.
  const status = reasonList.length > 0 ? 'unchecked' : shallow.length > 0 || land.length > 0 ? 'shallow' : 'clear';
  return { leg, from: a, to: b, status, shallow: status === 'unchecked' ? [] : shallow.sort(byPosition), land: land.sort(byPosition), reasons: reasonList };
}

export function checkRoute(db: SqlDb, points: readonly LatLon[], clearanceM: number, ref: Reference): readonly LegResult[] {
  if (!(clearanceM > 0)) throw new Error('clearance must be a positive number of metres');
  return points.slice(1).map((p, i) => checkLeg(db, i + 1, points[i]!, p, clearanceM, ref));
}

/**
 * Screen a route against the active pack. With no pack, a datum problem or no known reference
 * datum there is no verified basis for any depth comparison, so every leg is `unchecked`.
 */
export function screenRoute(
  db: SqlDb | null,
  datumProblem: string | null,
  ref: { readonly code: number | null; readonly name: string } | undefined,
  points: readonly LatLon[],
  clearanceM: number,
): readonly LegResult[] {
  if (db !== null && datumProblem === null && ref !== undefined && ref.code !== null) {
    return checkRoute(db, points, clearanceM, { code: ref.code, name: ref.name });
  }
  const reason = db === null ? 'no chart pack is active' : (datumProblem ?? 'the pack sounding datum is unknown');
  return points.slice(1).map((to, i) => ({ leg: i + 1, from: points[i]!, to, status: 'unchecked', shallow: [], land: [], reasons: [reason] }));
}

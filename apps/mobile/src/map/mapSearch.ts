import type { Catch, Mark, RouteRevision } from '../db/library';
import { formatLatLon, parseLatLon, type LatLon } from '../geo';
import type { FeatureSummary } from '../chart/featureIndex';

/**
 * One search over everything the chart can show (the Google Maps search box): a typed position,
 * the user's marks, routes and catches, the chart pack's objects, and online places. Local
 * results come first and never wait for the network; online places are labelled as such.
 */
export type SearchKind = 'position' | 'mark' | 'route' | 'catch' | 'chart' | 'place';

export interface SearchResult {
  readonly kind: SearchKind;
  /** stable key for lists */
  readonly key: string;
  readonly title: string;
  readonly subtitle: string;
  readonly at: LatLon;
  /** the library item or chart object to open, when there is one */
  readonly ref?: string;
}

export const SEARCH_KIND_LABELS: Readonly<Record<SearchKind, string>> = {
  position: 'Position',
  mark: 'Mark',
  route: 'Route',
  catch: 'Catch',
  chart: 'Chart object',
  place: 'Place (online)',
};

export const MAX_LOCAL_RESULTS = 30;

const norm = (s: string) => s.trim().toLowerCase();

/** Every word of the query appears in the text, in any order. */
function matches(text: string, words: readonly string[]): boolean {
  const t = text.toLowerCase();
  return words.every((w) => t.includes(w));
}

export function searchLocal(
  query: string,
  data: {
    readonly marks: readonly Mark[];
    readonly routes: readonly RouteRevision[];
    readonly catches: readonly Catch[];
    readonly chart: readonly FeatureSummary[];
  },
): readonly SearchResult[] {
  const q = norm(query);
  if (q === '') return [];
  const out: SearchResult[] = [];
  const pos = parseLatLon(query);
  if (pos.ok) out.push({ kind: 'position', key: 'position', title: formatLatLon(pos.value), subtitle: 'Typed position', at: pos.value });
  const words = q.split(/\s+/);
  for (const m of data.marks) {
    if (matches(`${m.name} ${m.tags} ${m.notes}`, words))
      out.push({ kind: 'mark', key: `mark-${m.id}`, title: m.name, subtitle: formatLatLon(m), at: { lat: m.lat, lon: m.lon }, ref: m.id });
  }
  for (const r of data.routes) {
    const first = r.points[0];
    if (first !== undefined && matches(r.name, words))
      out.push({
        kind: 'route',
        key: `route-${r.routeId}`,
        title: r.name,
        subtitle: `${r.points.length} point${r.points.length === 1 ? '' : 's'} · starts ${formatLatLon(first)}`,
        at: { lat: first.lat, lon: first.lon },
        ref: r.routeId,
      });
  }
  for (const c of data.catches) {
    const name = c.species === '' ? 'Catch' : c.species;
    if (c.position !== null && matches(`${name} ${c.bait} ${c.technique} ${c.tags} ${c.notes}`, words))
      out.push({
        kind: 'catch',
        key: `catch-${c.id}`,
        title: name,
        subtitle: `${c.capturedAt.slice(0, 10)} · ${formatLatLon(c.position)}`,
        at: { lat: c.position.lat, lon: c.position.lon },
        ref: c.id,
      });
  }
  for (const f of data.chart) {
    out.push({ kind: 'chart', key: `chart-${f.fid}`, title: f.name ?? f.className, subtitle: `${f.className} · ${f.cell}`, at: f.center, ref: f.fid });
  }
  return out.slice(0, MAX_LOCAL_RESULTS);
}

// ---- online places (Photon geocoder over OpenStreetMap) -------------------------------------

export const PLACE_SEARCH_ORIGIN = 'https://photon.komoot.io';
export const PLACE_ATTRIBUTION = 'Places: Photon, © OpenStreetMap contributors';
export const MIN_PLACE_QUERY = 3;

/**
 * The request for a place search. The bias point is rounded to 0.1° (about 11 km) so the query
 * never carries the boat's exact position off the phone.
 */
export function placeSearchUrl(query: string, near: LatLon | null, limit = 8): string {
  const p = new URLSearchParams({ q: query.trim(), limit: String(limit) });
  if (near !== null) {
    p.set('lat', (Math.round(near.lat * 10) / 10).toFixed(1));
    p.set('lon', (Math.round(near.lon * 10) / 10).toFixed(1));
  }
  return `${PLACE_SEARCH_ORIGIN}/api/?${p.toString()}`;
}

/** Trust boundary: a Photon GeoJSON response. Features without a finite point or a name are dropped. */
export function parsePlaces(raw: unknown): readonly SearchResult[] {
  const feats = typeof raw === 'object' && raw !== null && Array.isArray((raw as { features?: unknown }).features) ? (raw as { features: unknown[] }).features : [];
  const out: SearchResult[] = [];
  const seen = new Set<string>();
  for (const f of feats) {
    if (typeof f !== 'object' || f === null) continue;
    const g = (f as { geometry?: { type?: unknown; coordinates?: unknown } }).geometry;
    const props = ((f as { properties?: unknown }).properties ?? {}) as Record<string, unknown>;
    const c = g?.type === 'Point' && Array.isArray(g.coordinates) ? g.coordinates : null;
    const lon = c?.[0];
    const lat = c?.[1];
    const name = typeof props['name'] === 'string' ? props['name'].trim() : '';
    if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || name === '') continue;
    const where = ['city', 'county', 'state', 'country'].map((k) => props[k]).filter((v): v is string => typeof v === 'string' && v !== '' && v !== name);
    const type = typeof props['osm_value'] === 'string' ? props['osm_value'].replace(/_/g, ' ') : '';
    const key = `place-${String(props['osm_type'] ?? '')}${String(props['osm_id'] ?? `${lat},${lon}`)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: 'place', key, title: name, subtitle: [type, ...where].filter((s) => s !== '').join(' · '), at: { lat, lon } });
  }
  return out;
}

export type PlaceOutcome = { readonly ok: true; readonly results: readonly SearchResult[] } | { readonly ok: false; readonly error: string };

/** One online place search; any failure is a message, never a throw, and never a made-up result. */
export async function searchPlaces(
  query: string,
  near: LatLon | null,
  fetchFn: (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>,
  timeoutMs = 8_000,
): Promise<PlaceOutcome> {
  if (query.trim().length < MIN_PLACE_QUERY) return { ok: true, results: [] };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchFn(placeSearchUrl(query, near), { signal: ctl.signal, headers: { Accept: 'application/json', 'User-Agent': 'PlotDeck' } });
    if (!res.ok) return { ok: false, error: `Place search failed (HTTP ${res.status}).` };
    return { ok: true, results: parsePlaces(await res.json()) };
  } catch {
    return { ok: false, error: ctl.signal.aborted ? 'Place search timed out — no signal?' : 'Place search needs a signal.' };
  } finally {
    clearTimeout(timer);
  }
}

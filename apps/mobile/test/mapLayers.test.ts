import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packStrip } from '../src/chart/chartUi';
import { sheetStyle } from '../src/chartData';
import type { Catch, Mark, RouteRevision } from '../src/db/library';
import { BASE_LAYER_IDS, BASE_LAYERS, NOAA_CHART, USGS_IMAGERY, baseAttribution, parseBaseLayer, withBaseLayer } from '../src/map/baseLayers';
import { MAX_LOCAL_RESULTS, parsePlaces, placeSearchUrl, searchLocal, searchPlaces } from '../src/map/mapSearch';
import * as mapActions from '../src/motor/mapActions';
import { MAP_MOTOR_ACTIONS, MAP_MOTOR_GATES, mapMotorAvailability, mapMotorBlockedReason } from '../src/motor/mapActions';
import { parseSettings } from '../src/settings';
import { PALETTES } from '../src/theme/palette';

const chart = readFileSync(join(__dirname, '../app/(tabs)/chart.tsx'), 'utf8');
const search = readFileSync(join(__dirname, '../app/chart/search.tsx'), 'utf8');
const blocks = readFileSync(join(__dirname, '../src/ui/Blocks.tsx'), 'utf8');
const sheet = sheetStyle(PALETTES.day);

describe('base layers (Google-like map types)', () => {
  it('the plotting sheet adds nothing and is the default for unknown or missing settings', () => {
    expect(withBaseLayer(sheet, 'sheet')).toBe(sheet);
    expect(parseBaseLayer(undefined)).toBe('sheet');
    expect(parseBaseLayer('google')).toBe('sheet');
    expect(parseBaseLayer(3)).toBe('sheet');
    expect(parseSettings({}).chart.baseLayer).toBe('sheet');
    for (const id of BASE_LAYER_IDS) expect(parseBaseLayer(id)).toBe(id);
  });

  it('slots rasters right above the background and under every pack layer', () => {
    const pack = {
      ...sheet,
      sources: { enc: { type: 'vector' as const, tiles: ['pack://x/{z}/{x}/{y}.pbf'] } },
      layers: [...sheet.layers, { id: 'depth-area', type: 'fill' as const, source: 'enc', 'source-layer': 'DEPARE' }],
    };
    const s = withBaseLayer(pack, 'hybrid');
    expect(s.layers.map((l) => l.id)).toEqual(['sheet', 'base-usgs-imagery-layer', 'base-noaa-chart-layer', 'depth-area']);
    expect(Object.keys(s.sources).sort()).toEqual(['base-noaa-chart', 'base-usgs-imagery', 'enc']);
    expect(s.layers[2]).toMatchObject({ type: 'raster', paint: { 'raster-opacity': 0.75 } });
    // the input style is not modified
    expect(pack.layers).toHaveLength(2);
  });

  it('each online layer names its source and fetches only from public US government hosts', () => {
    for (const id of BASE_LAYER_IDS) {
      const b = BASE_LAYERS[id];
      if (id === 'sheet') {
        expect(b.sources).toEqual([]);
        expect(b.strip).toBe('');
        continue;
      }
      expect(b.strip).not.toBe('');
      expect(baseAttribution(id)).not.toBe('');
      for (const { def } of b.sources) for (const t of def.tiles) expect(new URL(t.replace(/\{[^}]+\}/g, '0')).hostname).toMatch(/\.(gov)$/);
    }
    expect(USGS_IMAGERY.tiles[0]).toContain('/tile/{z}/{y}/{x}');
    expect(NOAA_CHART.tiles[0]).toContain('CRS=EPSG:3857');
    expect(NOAA_CHART.tiles[0]).toContain('BBOX={bbox-epsg-3857}');
  });

  it('the strip says not for navigation whenever an online layer is on', () => {
    expect(packStrip({ manifest: null, problem: null, overzoom: false, base: '' }).kind).toBe('none');
    const s = packStrip({ manifest: null, problem: null, overzoom: false, base: BASE_LAYERS.satellite.strip });
    expect(s).toMatchObject({ kind: 'base', text: 'SATELLITE · USGS · not for navigation' });
    expect(packStrip({ manifest: null, problem: 'broken', overzoom: false, base: 'SATELLITE · USGS' }).kind).toBe('problem');
  });

  it('the chart screen draws the chosen layer and saves the choice', () => {
    expect(chart).toContain('withBaseLayer(pack === null ? sheetStyle(palette) : styleWithToggles(pack.style, hidden), baseLayer)');
    expect(chart).toContain("setBase={(id) => saveChart({ ...settings.chart, baseLayer: id })}");
  });
});

const mark = (id: string, name: string, lat: number, lon: number): Mark =>
  ({ id, name, lat, lon, kind: 'spot', accuracyM: null, observedAt: null, source: 'chart', tags: 'drum', notes: '', createdAt: '' }) as Mark;

describe('map search', () => {
  const data = {
    marks: [mark('m1', 'North ledge', 35.9, -75.6), mark('m2', 'Bridge pilings', 35.8, -75.5)],
    routes: [
      { id: 'r', routeId: 'r1', revision: 1, name: 'Ledge run', points: [{ id: 'p', name: 'A', lat: 35.1, lon: -75.1 }], createdAt: '' },
      { id: 'e', routeId: 'r2', revision: 1, name: 'Empty ledge', points: [], createdAt: '' },
    ] as unknown as RouteRevision[],
    catches: [
      { id: 'c1', species: 'Red drum', position: { lat: 35.2, lon: -75.2 }, capturedAt: '2026-10-01T10:00:00Z', bait: '', technique: '', tags: '', notes: '' },
      { id: 'c2', species: 'Red drum', position: null, capturedAt: '2026-10-01T10:00:00Z', bait: '', technique: '', tags: '', notes: '' },
    ] as unknown as Catch[],
    chart: [],
  };

  it('finds a typed position first, then marks, routes and catches by every word', () => {
    expect(searchLocal('', data)).toEqual([]);
    const r = searchLocal('35 54.000 N 075 36.000 W', data);
    expect(r[0]).toMatchObject({ kind: 'position', at: { lat: 35.9, lon: -75.6 } });
    expect(searchLocal('ledge', data).map((x) => x.key)).toEqual(['mark-m1', 'route-r1']);
    expect(searchLocal('ledge north', data).map((x) => x.key)).toEqual(['mark-m1']);
    // tags match too; a catch without a position cannot be shown and is left out
    expect(searchLocal('drum', data).map((x) => x.key)).toEqual(['mark-m1', 'mark-m2', 'catch-c1']);
  });

  it('caps local results', () => {
    const many = { ...data, marks: Array.from({ length: 50 }, (_, i) => mark(`m${i}`, `Spot ${i}`, 35, -75)) };
    expect(searchLocal('spot', many)).toHaveLength(MAX_LOCAL_RESULTS);
  });

  it('never sends the exact position: the bias point is rounded to 0.1°', () => {
    const u = new URL(placeSearchUrl(' Oregon Inlet ', { lat: 35.7712, lon: -75.5371 }));
    expect(u.origin).toBe('https://photon.komoot.io');
    expect(u.searchParams.get('q')).toBe('Oregon Inlet');
    expect(u.searchParams.get('lat')).toBe('35.8');
    expect(u.searchParams.get('lon')).toBe('-75.5');
    expect(u.toString()).not.toMatch(/7712|5371/);
    expect(new URL(placeSearchUrl('x', null)).searchParams.has('lat')).toBe(false);
  });

  it('parses Photon results as [lon, lat] and drops anything malformed', () => {
    const raw = {
      features: [
        { geometry: { type: 'Point', coordinates: [-75.55, 35.77] }, properties: { name: 'Oregon Inlet', osm_type: 'N', osm_id: 1, osm_value: 'strait', state: 'North Carolina' } },
        { geometry: { type: 'Point', coordinates: [-75.55, 35.77] }, properties: { name: 'Oregon Inlet', osm_type: 'N', osm_id: 1 } },
        { geometry: { type: 'Point', coordinates: [-75.5, 95] }, properties: { name: 'Bad lat' } },
        { geometry: { type: 'Point', coordinates: ['x', 1] }, properties: { name: 'Bad lon' } },
        { geometry: { type: 'Point', coordinates: [1, 1] }, properties: {} },
        { geometry: { type: 'LineString', coordinates: [[1, 1]] }, properties: { name: 'Line' } },
        null,
      ],
    };
    expect(parsePlaces(raw)).toEqual([
      { kind: 'place', key: 'place-N1', title: 'Oregon Inlet', subtitle: 'strait · North Carolina', at: { lat: 35.77, lon: -75.55 } },
    ]);
    expect(parsePlaces('nope')).toEqual([]);
    expect(parsePlaces({ features: 'x' })).toEqual([]);
  });

  it('a place search failure is a message, never a throw or a made-up result', async () => {
    expect(await searchPlaces('ab', null, () => Promise.reject(new Error('unused')))).toEqual({ ok: true, results: [] });
    expect(await searchPlaces('oregon', null, () => Promise.reject(new Error('offline')))).toEqual({ ok: false, error: 'Place search needs a signal.' });
    expect(await searchPlaces('oregon', null, async () => ({ ok: false, status: 503, json: async () => ({}) }))).toEqual({
      ok: false,
      error: 'Place search failed (HTTP 503).',
    });
    const hang = (_u: string, init: { signal: AbortSignal }) =>
      new Promise<never>((_r, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
    expect(await searchPlaces('oregon', null, hang, 10)).toEqual({ ok: false, error: 'Place search timed out — no signal?' });
  });

  it('the search screen sends a chosen result to the chart as a pin', () => {
    expect(search).toContain("router.dismissTo({ pathname: '/(tabs)/chart', params: { at: `${r.at.lon},${r.at.lat}`, pin: r.title, pinKind: r.kind, pinRef: r.ref ?? '' } })");
    expect(chart).toContain('title: params.pin,');
    expect(chart).toContain("...(typeof params.pinRef === 'string' && params.pinRef !== '' ? { ref: params.pinRef } : {}),");
  });
});

describe('motor actions on the map stay off until every gate passes', () => {
  it('every action is unavailable with the recorded gates, with each closed gate as a reason', () => {
    expect(MAP_MOTOR_GATES.every((g) => !g.passed)).toBe(true);
    for (const a of MAP_MOTOR_ACTIONS) {
      const v = mapMotorAvailability(a);
      expect(v.available).toBe(false);
      if (!v.available) expect(v.reasons).toEqual(MAP_MOTOR_GATES.map((g) => g.reason));
    }
  });

  it('one closed gate is enough to block, and no gates at all is not a pass', () => {
    const gates = MAP_MOTOR_GATES.map((g) => ({ ...g, passed: true }));
    expect(mapMotorAvailability('goto', gates)).toEqual({ available: true });
    const one = gates.map((g, i) => (i === 1 ? { ...g, passed: false } : g));
    expect(mapMotorAvailability('spotlock', one)).toMatchObject({ available: false, reasons: [MAP_MOTOR_GATES[1]!.reason], stage: 'WP-07' });
    expect(mapMotorAvailability('follow-route', [])).toMatchObject({ available: false, stage: 'WP-08' });
  });

  it('the module is data plus two pure checks: no imports, no sender', () => {
    const src = readFileSync(join(__dirname, '../src/motor/mapActions.ts'), 'utf8');
    expect(src).not.toMatch(/\bimport\b|\brequire\(/);
    expect(Object.entries(mapActions).filter(([, v]) => typeof v === 'function').map(([k]) => k)).toEqual(['mapMotorBlockedReason', 'mapMotorAvailability']);
  });

  it('the disabled row names the next closed gate and how many follow; null only when all pass', () => {
    expect(mapMotorBlockedReason()).toBe(`${MAP_MOTOR_GATES[0]!.reason} 2 more gates after that.`);
    const open = MAP_MOTOR_GATES.map((g) => ({ ...g, passed: true }));
    expect(mapMotorBlockedReason(open)).toBeNull();
    const last = open.map((g, i) => (i === 2 ? { ...g, passed: false } : g));
    expect(mapMotorBlockedReason(last)).toBe(MAP_MOTOR_GATES[2]!.reason);
    const two = open.map((g, i) => (i === 0 ? g : { ...g, passed: false }));
    expect(mapMotorBlockedReason(two)).toBe(`${MAP_MOTOR_GATES[1]!.reason} 1 more gate after that.`);
    // no recorded gates is not a pass
    expect(mapMotorBlockedReason([])).toBe('No motor gates are recorded.');
  });

  it('the place card shows motor actions as one DisabledRow with its reason, never a button (R9)', () => {
    const card = chart.slice(chart.indexOf('function PlaceCard('), chart.indexOf('function ToolsMenu('));
    expect(card).toContain('const motorReason = mapMotorBlockedReason();');
    expect(card).toMatch(/\{motorReason !== null \? \(\n\s+<DisabledRow action=\{`\$\{MAP_MOTOR_LABELS\.goto\} · \$\{MAP_MOTOR_LABELS\.spotlock\}`\} reason=\{motorReason\}/);
    // a motor label is never the label of something pressable, anywhere on the chart
    expect(chart.match(/MAP_MOTOR_LABELS/g)).toHaveLength(3);
    expect(chart).not.toMatch(/label=\{[^}]*MAP_MOTOR_LABELS/);
    expect(chart).not.toMatch(/mapMotorAvailability|MAP_MOTOR_ACTIONS/);
    const row = blocks.slice(blocks.indexOf('export function DisabledRow('), blocks.indexOf('export function', blocks.indexOf('export function DisabledRow(') + 1));
    expect(row).not.toMatch(/Pressable|onPress/);
    expect(chart).not.toMatch(/modules\/plotdeck-motor-diagnostics|handshake/);
  });
});

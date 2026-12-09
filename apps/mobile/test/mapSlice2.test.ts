import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { barMaxHeight } from '../src/chart/chartUi';
import { sheetStyle } from '../src/chartData';
import { withBaseLayer } from '../src/map/baseLayers';
import {
  MAX_AREA_TILES,
  boundsParam,
  formatBytes,
  offlineStyle,
  parseAreaMeta,
  parseBoundsParam,
  planArea,
  tileCount,
  validBounds,
} from '../src/map/offlineAreas';
import { NO_SOURCES, depthFeatures, overlayState } from '../src/map/overlays';
import { relocatePoint, type Points } from '../src/routeDraft';
import { PALETTES } from '../src/theme/palette';

const chart = readFileSync(join(__dirname, '../app/(tabs)/chart.tsx'), 'utf8');
const offline = readFileSync(join(__dirname, '../app/chart/offline.tsx'), 'utf8');
const chrome = readFileSync(join(__dirname, '../src/chart/ui/ChartChrome.tsx'), 'utf8');

const OBX = [-75.7, 35.7, -75.4, 35.95] as const;

describe('offline map areas', () => {
  it('counts web mercator tiles per zoom, inclusive', () => {
    expect(tileCount([-180, -85, 180, 85], 0, 0)).toBe(1);
    expect(tileCount([-180, -85, 180, 85], 1, 1)).toBe(4);
    expect(tileCount([-180, -85, 180, 85], 0, 2)).toBe(1 + 4 + 16);
    // a small box at z12 is a handful of tiles, and more zooms only add
    const z12 = tileCount(OBX, 12, 12);
    expect(z12).toBeGreaterThan(0);
    expect(tileCount(OBX, 12, 13)).toBeGreaterThan(z12);
  });

  it('plans from the current zoom up the chosen detail, counting every source of the map type', () => {
    const sat = planArea('satellite', OBX, 11.6, 3);
    expect(sat).toMatchObject({ ok: true, minZoom: 11, maxZoom: 14 });
    const hyb = planArea('hybrid', OBX, 11.6, 3);
    if (!sat.ok || !hyb.ok) throw new Error('plan failed');
    expect(hyb.tiles).toBe(sat.tiles * 2);
    expect(sat.tiles).toBe(tileCount(OBX, 11, 14));
    // capped at the deepest zoom a source serves (USGS imagery here: 16)
    expect(planArea('satellite', OBX, 15.2, 4)).toMatchObject({ ok: true, minZoom: 15, maxZoom: 16 });
  });

  it('refuses the sheet, an unknown view and a plan over the tile limit', () => {
    expect(planArea('sheet', OBX, 12, 2).ok).toBe(false);
    expect(planArea('satellite', null, 12, 2).ok).toBe(false);
    expect(planArea('satellite', OBX, Number.NaN, 2).ok).toBe(false);
    const big = planArea('satellite', [-80, 30, -70, 40], 8, 4);
    expect(big.ok).toBe(false);
    if (!big.ok) expect(big.error).toContain(`${MAX_AREA_TILES.toLocaleString('en-US')} limit`);
  });

  it('the offline style uses exactly the live map tile URLs, so saved tiles serve the live map', () => {
    const live = withBaseLayer(sheetStyle(PALETTES.day), 'hybrid');
    const off = offlineStyle('hybrid');
    for (const [id, src] of Object.entries(off.sources)) expect(src).toEqual(live.sources[id]);
    expect(off.layers.every((l) => l.type === 'raster')).toBe(true);
    expect(Object.keys(offlineStyle('sheet').sources)).toEqual([]);
  });

  it('bounds survive the route param and bad bounds are refused', () => {
    expect(parseBoundsParam(boundsParam(OBX))).toEqual([-75.7, 35.7, -75.4, 35.95]);
    expect(validBounds([1, 2, 0, 3])).toBeNull();
    expect(validBounds([0, 3, 1, 2])).toBeNull();
    expect(validBounds([-181, 0, 1, 1])).toBeNull();
    expect(validBounds([0, 0, 1])).toBeNull();
    expect(parseBoundsParam('a,b,c,d')).toBeNull();
    expect(parseBoundsParam(undefined)).toBeNull();
  });

  it('reads back only well-formed area metadata', () => {
    expect(parseAreaMeta({ name: 'Inlet', base: 'noaa', createdAt: '2026-12-09T00:00:00Z' })).toEqual({ name: 'Inlet', base: 'noaa', createdAt: '2026-12-09T00:00:00Z' });
    expect(parseAreaMeta({ name: 'Inlet', base: 'sheet', createdAt: 'x' })).toBeNull();
    expect(parseAreaMeta({ name: 'Inlet', base: 'google', createdAt: 'x' })).toBeNull();
    expect(parseAreaMeta({ base: 'noaa', createdAt: 'x' })).toBeNull();
    expect(parseAreaMeta(null)).toBeNull();
    expect(formatBytes(Number.NaN)).toBe('—');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  });

  it('the screens: Layers always reaches the saved areas and offers the save for online types; delete asks first', () => {
    expect(chart).toContain("<AppButton label={base === 'sheet' ? 'Offline areas' : 'Save this area for offline'} icon=\"download-outline\" onPress={saveArea} palette={palette} />");
    // the screen itself refuses to plan a download of the plotting sheet
    expect(offline).toContain("{bounds === null || base === 'sheet' ? (");
    expect(planArea('sheet', [-76, 35, -75, 36], 10, 2).ok).toBe(false);
    expect(chart).toContain("bounds: boundsParam(v.bounds), zoom: String(zoom.current)");
    expect(offline).toContain("Alert.alert(`Delete ${a.meta.name}?`");
    expect(offline).toContain("disabled={!plan.ok || name.trim() === ''}");
  });
});

describe('dragging route points', () => {
  const pts: Points = [
    { id: 'a', name: 'WP1', lat: 35, lon: -75 },
    { id: 'b', name: 'WP2', lat: 35.1, lon: -75.1 },
  ];

  it('moves one point and keeps its id, name and order', () => {
    expect(relocatePoint(pts, 'b', { lat: 35.2, lon: -75.3 })).toEqual([pts[0], { id: 'b', name: 'WP2', lat: 35.2, lon: -75.3 }]);
  });

  it('an unknown id, an invalid position or no movement changes nothing (no empty undo step)', () => {
    expect(relocatePoint(pts, 'z', { lat: 1, lon: 1 })).toBe(pts);
    expect(relocatePoint(pts, 'a', { lat: 91, lon: 1 })).toBe(pts);
    expect(relocatePoint(pts, 'a', { lat: Number.NaN, lon: 1 })).toBe(pts);
    expect(relocatePoint(pts, 'a', { lat: 35, lon: -75 })).toBe(pts);
  });

  it('the chart draws draggable handles for the draft and saves a drag as one draft edit', () => {
    expect(chart).toMatch(/<ViewAnnotation[\s\S]{0,200}draggable\s+onDragEnd=\{\(e\) => moveDraftPoint\(p\.id/);
    expect(chart).toContain('applyDraft(edit(draft, relocatePoint(draft.present, id, at)));');
    expect(chart).toContain('draft !== null && draft.present.length <= MAX_DRAGGABLE');
  });
});

describe('boat-data overlay slot', () => {
  it('is unavailable with a reason while no source is qualified', () => {
    for (const id of ['depth', 'sonar'] as const) expect(overlayState(id, NO_SOURCES).available).toBe(false);
    expect(overlayState('sonar', { depthSource: 'UHD2', depthSamples: [] }).available).toBe(false);
    expect(overlayState('depth', { depthSource: 'UHD2', depthSamples: [] })).toEqual({ available: true, detail: '0 depth samples from UHD2' });
  });

  it('draws only positioned samples with a real depth', () => {
    const f = depthFeatures([
      { lat: 35, lon: -75, depthM: 4.2, observedAt: 't' },
      { lat: Number.NaN, lon: -75, depthM: 4, observedAt: 't' },
      { lat: 35, lon: -75, depthM: -1, observedAt: 't' },
      { lat: 35, lon: 200, depthM: 1, observedAt: 't' },
      { lat: 35, lon: -75, depthM: Number.POSITIVE_INFINITY, observedAt: 't' },
    ]);
    expect(f.features).toEqual([{ type: 'Feature', geometry: { type: 'Point', coordinates: [-75, 35] }, properties: { depthM: 4.2 } }]);
  });

  it('the chart wires the slot to no source and lists it in Layers', () => {
    expect(chart).toContain('const overlaySources = NO_SOURCES;');
    expect(chart).toContain('<GeoJSONSource id="overlay-depth" data={depthOverlay}>');
    expect(chart).toContain('BOAT DATA');
  });
});

describe('large-font map share and sheet first frame', () => {
  it('the context bar gets less of the window at large font scales', () => {
    expect(barMaxHeight(1000, 1, null)).toBe(450);
    expect(barMaxHeight(1000, 1.4, null)).toBe(360);
    expect(barMaxHeight(1000, 2, null)).toBe(280);
    expect(barMaxHeight(1000, 2, 96)).toBe(96);
    expect(chart).toContain('barMaxHeight(height, fontScale, panCollapsed && collapsesOnPan(ctx.state, tool) ? COLLAPSED_BAR : null)');
  });

  it('both chart sheets open edge-to-edge and pad the bottom inset themselves', () => {
    expect(chrome.match(/statusBarTranslucent\n\s+navigationBarTranslucent/g)).toHaveLength(2);
    expect(chrome.match(/paddingBottom: GUTTER \+ insets\.bottom/g)).toHaveLength(2);
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DRAFT_CASING, FOLLOW_SLOP_PX, LINE_HALO, followSurvives, followTarget, haloWidth } from '../src/chartControls';
import type { PointProps } from '../src/chartData';
import type { Fix } from '../src/db/library';
import { direct } from '../src/geo';
import { firstRunMapHint, pairs, pinTarget, soleOwnPick } from '../src/map/placeCard';

/**
 * Guards for the 2026-12-09 design review fixes (docs/ux/12-MAP-DESIGN-REVIEW-2026-12-09.md).
 * The motor row and the search-box guards live with their subjects in mapLayers.test.ts and
 * chartScreen.test.ts.
 */
const chart = readFileSync(join(__dirname, '../app/(tabs)/chart.tsx'), 'utf8');

const t = Date.parse('2026-12-09T18:00:00Z');
const aged = (ms: number): Fix => ({ lat: 35.9, lon: -75.6, accuracyM: 5, observedAt: new Date(t - ms).toISOString() });

describe('follow own ship (F4)', () => {
  it('follows a current fix only while follow is on', () => {
    expect(followTarget(true, aged(2_000), t)).toEqual({ lat: 35.9, lon: -75.6 });
    expect(followTarget(false, aged(2_000), t)).toBeNull();
    expect(followTarget(true, null, t)).toBeNull();
  });

  it('never moves the camera to a stale or expired fix (R22)', () => {
    expect(followTarget(true, aged(90_000), t)).toBeNull();
    expect(followTarget(true, aged(3_600_000), t)).toBeNull();
  });

  it('survives a gesture that leaves own ship near the centre, stops when a pan carries it away', () => {
    const fix = aged(1_000);
    const zoom = 14;
    const metresPerPx = (78271.517 * Math.cos((fix.lat * Math.PI) / 180)) / 2 ** zoom;
    const off = (px: number) => direct(fix, 90, px * metresPerPx);
    expect(followSurvives(fix, fix, zoom)).toBe(true);
    expect(followSurvives(off(FOLLOW_SLOP_PX - 4), fix, zoom)).toBe(true);
    expect(followSurvives(off(FOLLOW_SLOP_PX + 4), fix, zoom)).toBe(false);
    // the same ground distance is fewer pixels when zoomed out
    expect(followSurvives(off(FOLLOW_SLOP_PX + 4), fix, zoom - 1)).toBe(true);
    expect(followSurvives(fix, null, zoom)).toBe(false);
  });

  it('the chart follows on a new fix, holds off during the Recenter fly-to, and a stale Recenter does not turn follow on', () => {
    expect(chart).toContain('if (courseBearing !== null || Date.now() < followHold.current) return;');
    expect(chart).toContain('const at = followTarget(following, fix, Date.now());');
    expect(chart).toContain("setFollowing(shipForm === 'current');");
    expect(chart).toContain('setFollowing((f) => f && followSurvives({ lon: c[0], lat: c[1] }, fix, e.nativeEvent.zoom));');
    // selection is never colour alone: outline glyph off, filled glyph on
    expect(chart).toMatch(/icon: 'locate-outline',\n\s+selectedIcon: 'locate',\n\s+selected: following,/);
  });
});

describe('lines and rings read on imagery (F3)', () => {
  it('a halo is wider than its line, and the draft casing is wider than a saved route with its halo', () => {
    expect(LINE_HALO).toBeGreaterThanOrEqual(2);
    expect(haloWidth(3)).toBe(3 + LINE_HALO);
    expect(DRAFT_CASING).toBeGreaterThan(haloWidth(3));
  });

  it('every own-data line layer has a panel halo layer drawn before it', () => {
    const lines = { 'pack-coverage': 'pack-coverage-line', track: 'track', route: 'route', 'range-rings': 'range-rings', measure: 'measure-line', 'ownship-accuracy': 'ownship-accuracy' };
    for (const [id, lineId] of Object.entries(lines)) {
      const halo = chart.indexOf(`id="${id}-halo"`);
      const line = chart.indexOf(`id="${lineId}"`);
      expect(halo, `${id} halo`).toBeGreaterThan(-1);
      expect(line, `${id} line`).toBeGreaterThan(halo);
      const haloLayer = chart.slice(chart.lastIndexOf('<Layer', halo), chart.indexOf('/>', halo));
      expect(haloLayer, id).toContain("'line-color': palette.panel");
      expect(haloLayer, id).toMatch(/'line-width': haloWidth\(/);
    }
    expect(chart).toContain("id=\"draft-casing\" filter={['==', ['get', 'kind'], 'draft']} paint={{ 'line-color': palette.panel, 'line-width': DRAFT_CASING }}");
  });

  it('the no-go and catch rings sit on panel under-rings', () => {
    for (const id of ['nogo', 'catch']) {
      const halo = chart.indexOf(`id="${id}-halo"`);
      expect(halo).toBeGreaterThan(-1);
      expect(chart.indexOf(`id="${id}-ring"`)).toBeGreaterThan(halo);
      expect(chart.slice(halo, chart.indexOf('/>', halo))).toContain("'circle-stroke-color': palette.panel, 'circle-stroke-width': haloWidth(2)");
    }
  });
});

describe('the place card (F5, F6)', () => {
  const mark: PointProps = { kind: 'mark', ref: 'm1', name: 'North ledge', style: 'mark' };
  const catchPt: PointProps = { kind: 'catch', ref: 'c1', name: 'Striped bass', style: 'catch' };

  it('one tapped mark or catch with nothing under it gets the card', () => {
    expect(soleOwnPick([mark], 0)).toEqual(mark);
    expect(soleOwnPick([catchPt], 0)).toEqual(catchPt);
  });

  it('an overlap, a chart object under the tap, a route point or a crew boat stays a list', () => {
    expect(soleOwnPick([mark, catchPt], 0)).toBeNull();
    expect(soleOwnPick([mark], 1)).toBeNull();
    expect(soleOwnPick([{ kind: 'routept', ref: 'r1', name: 'Run · 1', style: 'routept' }], 0)).toBeNull();
    expect(soleOwnPick([{ kind: 'crew', ref: 'b1', name: 'Boat', style: 'crewcur' }], 0)).toBeNull();
    expect(soleOwnPick([], 0)).toBeNull();
  });

  it('opens the saved item a pin stands on; a bare pin, a place or a typed position opens nothing', () => {
    expect(pinTarget('mark', 'm1')).toEqual({ pathname: '/mark/[id]', params: { id: 'm1' } });
    expect(pinTarget('catch', 'c1')).toEqual({ pathname: '/catch/[id]', params: { id: 'c1' } });
    expect(pinTarget('route', 'r1')).toEqual({ pathname: '/route/[id]', params: { id: 'r1' } });
    expect(pinTarget('chart', 'f9')).toEqual({ pathname: '/chart/feature/[fid]', params: { fid: 'f9' } });
    expect(pinTarget('mark', undefined)).toBeNull();
    expect(pinTarget('mark', '')).toBeNull();
    expect(pinTarget('pin', 'x')).toBeNull();
    expect(pinTarget('place', 'x')).toBeNull();
    expect(pinTarget('position', 'x')).toBeNull();
  });

  it('lays buttons out two to a row', () => {
    expect(pairs([1, 2, 3, 4, 5])).toEqual([[1, 2], [3, 4], [5]]);
    expect(pairs([])).toEqual([]);
  });

  it('the card: close at the top, Open first on a saved item, no second mark for a saved mark, no second confirmation', () => {
    const card = chart.slice(chart.indexOf('function PlaceCard('), chart.indexOf('function ToolsMenu('));
    expect(card.indexOf('label="Close place card"')).toBeGreaterThan(-1);
    expect(card.indexOf('label="Close place card"')).toBeLessThan(card.indexOf('pairs(actions)'));
    expect(card).not.toContain('label="Close"');
    expect(card).toContain("...(open === null ? [] : [{ label: `Open ${kind.toLowerCase()}`");
    expect(card).toContain("...(addMark === null ? [] : [{ label: 'Add mark here'");
    expect(chart).toContain("addMark={pin.kind === 'mark' && pin.ref !== undefined ? null : () => saveMarkAt(pin.at, pin.kind === 'place' ? pin.title : undefined)}");
    expect(chart).toContain('open={pinTarget(pin.kind, pin.ref) === null ? null : () => openPin(pin)}');
    // the chart-centre path has no card to read first, so it still asks
    expect(chart).toMatch(/function addMarkAt\(p: LatLon\) \{\n\s+Alert\.alert\('Add a mark here\?'/);
    expect(chart).toContain('const own = at === null ? null : soleOwnPick(picks, under?.hits.length ?? 0);');
    // on a saved mark or catch the pin is a hollow ring, so the item's own symbol still shows
    expect(chart).toContain("const pinHollow = pin !== null && (pin.kind === 'mark' || pin.kind === 'catch') && pin.ref !== undefined;");
  });
});

describe('layers panel and first run (F7, F8, F9)', () => {
  it('map types are a two-column grid with only the chosen type described', () => {
    expect(chart).toContain('{pairs(BASE_LAYER_IDS).map((row) => (');
    expect(chart).toContain('<Text style={[styles.small, { color: palette.secondary }]}>{BASE_LAYERS[base].detail}</Text>');
    expect(chart).not.toContain('BASE_LAYERS[id].detail');
  });

  it('the legend is told about the pin', () => {
    expect(chart).toContain('pin: pin !== null,');
  });

  it('points at the map types only on an empty first run of the plotting sheet', () => {
    expect(firstRunMapHint({ hasData: false, pack: false, base: 'sheet' })).toBe(true);
    expect(firstRunMapHint({ hasData: true, pack: false, base: 'sheet' })).toBe(false);
    expect(firstRunMapHint({ hasData: false, pack: true, base: 'sheet' })).toBe(false);
    expect(firstRunMapHint({ hasData: false, pack: false, base: 'satellite' })).toBe(false);
    expect(chart).toContain("<AppButton label=\"Choose a map type\" icon=\"layers-outline\" onPress={() => setTool('layers')} palette={palette} />");
  });
});

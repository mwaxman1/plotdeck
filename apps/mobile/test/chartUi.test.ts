import { describe, expect, it } from 'vitest';
import {
  accessibleMapList,
  collapsesOnPan,
  columnFits,
  startsCollapsed,
  isOverzoom,
  legendItems,
  maxScaleZoom,
  NO_PACK_TEXT,
  OVERZOOM_TEXT,
  packStrip,
  selectContext,
  toolColumn,
  withoutHiddenUserLayers,
} from '../src/chart/chartUi';
import type { ChartManifest } from '../src/chart/manifest';
import { chartFeatures, type ChartInputs } from '../src/chartData';
import type { Fix } from '../src/db/library';

const now = Date.parse('2026-11-25T12:00:00Z');
const fixAged = (ageMs: number): Fix => ({ lat: 35.9, lon: -75.6, accuracyM: 5, observedAt: new Date(now - ageMs).toISOString() });

const manifest = (maxzooms: number[]): ChartManifest =>
  ({
    name: 'Outer Banks',
    sourceCells: [
      { issueDate: '2026-01-27' },
      { issueDate: '2026-09-21' },
    ],
    supportedScales: maxzooms.map((maxzoom, i) => ({ band: i + 1, name: `band ${i + 1}`, compilationScales: [], minzoom: 0, maxzoom })),
  }) as unknown as ChartManifest;

describe('overzoom (F-MAP-10)', () => {
  it('is the highest maxzoom over the scale bands', () => {
    expect(maxScaleZoom(manifest([8, 14, 11]))).toBe(14);
    expect(maxScaleZoom(manifest([]))).toBeNull();
  });

  it('is true only above that zoom, with a pack', () => {
    const m = manifest([10, 14]);
    expect(isOverzoom(14, m)).toBe(false);
    expect(isOverzoom(14.1, m)).toBe(true);
    expect(isOverzoom(20, null)).toBe(false);
    expect(isOverzoom(20, manifest([]))).toBe(false);
    expect(isOverzoom(Number.NaN, m)).toBe(false);
  });
});

describe('pack strip (F-MAP-01)', () => {
  it('says there is no pack, in the spec words', () => {
    const s = packStrip({ manifest: null, problem: null, overzoom: false });
    expect(s.kind).toBe('none');
    expect(s.text).toBe('NO CHART PACK · plotting sheet only');
    expect(s.text).toBe(NO_PACK_TEXT);
    expect(s.label).toContain('No coastline, depths, hazards or aids are shown.');
  });

  it('names the pack and its editions', () => {
    const s = packStrip({ manifest: manifest([14]), problem: null, overzoom: false });
    expect(s).toMatchObject({ kind: 'active', text: 'Outer Banks · editions 2026-01-27 – 2026-09-21' });
  });

  it('shows the overzoom disclosure in place of the name, keeping the name for a screen reader', () => {
    const s = packStrip({ manifest: manifest([14]), problem: null, overzoom: true });
    expect(s.text).toBe('OVERZOOM · detail is enlarged, not added');
    expect(s.text).toBe(OVERZOOM_TEXT);
    expect(s.label).toContain('Outer Banks');
  });

  it('a load problem is CHART PROBLEM plus its text and outranks everything', () => {
    const s = packStrip({ manifest: manifest([14]), problem: 'The active chart pack (1.0) is missing files; reinstall it.', overzoom: true });
    expect(s).toMatchObject({ kind: 'problem', text: 'CHART PROBLEM · The active chart pack (1.0) is missing files; reinstall it.' });
  });
});

describe('tool column by density (F-MAP-03)', () => {
  it('five, three, two tools in the fixed order', () => {
    expect(toolColumn(5)).toEqual(['layers', 'orientation', 'recenter', 'tools', 'search']);
    // with the search box over the map the column does not offer Search a second time
    expect(toolColumn(5, true)).toEqual(['layers', 'orientation', 'recenter', 'tools']);
    expect(toolColumn(3, true)).toEqual(['layers', 'orientation', 'recenter']);
    expect(toolColumn(2, true)).toEqual(['orientation', 'recenter']);
    expect(toolColumn(3)).toEqual(['layers', 'orientation', 'recenter']);
    expect(toolColumn(2)).toEqual(['orientation', 'recenter']);
  });
});

describe('context bar state priority and primary action', () => {
  const base = { tool: false, drafting: false, pickedCount: 0, objectsOpen: false, tripActive: false, positionOn: false };
  const all = { tool: true, drafting: true, pickedCount: 2, objectsOpen: true, tripActive: true, positionOn: true };

  it('walks the priority list: tool panel, draft, picked, objects, trip, position', () => {
    expect(selectContext(all).state).toBe('tool');
    expect(selectContext({ ...all, tool: false }).state).toBe('draft');
    expect(selectContext({ ...all, tool: false, drafting: false }).state).toBe('picked');
    expect(selectContext({ ...all, tool: false, drafting: false, pickedCount: 0 }).state).toBe('objects');
    expect(selectContext({ ...base, tripActive: true }).state).toBe('trip');
    expect(selectContext(base).state).toBe('position');
  });

  it('gives each state its one primary action', () => {
    expect(selectContext({ ...base, drafting: true }).primary).toBe('done-review');
    expect(selectContext({ ...base, tripActive: true }).primary).toBe('mark-catch');
    expect(selectContext({ ...base, positionOn: true }).primary).toBe('mark-spot');
    expect(selectContext({ ...base, positionOn: false }).primary).toBe('turn-on-position');
    // a trip with position off still marks the catch; the catch records no position
    expect(selectContext({ ...base, tripActive: true, positionOn: false }).primary).toBe('mark-catch');
  });

  it('only lists and the tools or layers panels fold on a pan', () => {
    expect(collapsesOnPan('picked', null)).toBe(true);
    expect(collapsesOnPan('objects', null)).toBe(true);
    expect(collapsesOnPan('tool', 'layers')).toBe(true);
    expect(collapsesOnPan('tool', 'tools')).toBe(true);
    expect(collapsesOnPan('tool', 'measure')).toBe(false);
    expect(collapsesOnPan('tool', 'enter')).toBe(false);
    expect(collapsesOnPan('trip', null)).toBe(false);
    expect(collapsesOnPan('position', null)).toBe(false);
  });
});

const inputs: ChartInputs = {
  marks: [
    { id: 'm1', name: 'Ledge', kind: 'spot', lat: 35.91, lon: -75.6, accuracyM: null, observedAt: null, source: 'chart' },
    { id: 'm2', name: 'Wreck', kind: 'no-go', lat: 35.92, lon: -75.6, accuracyM: null, observedAt: null, source: 'chart' },
  ] as unknown as ChartInputs['marks'],
  catches: [{ id: 'c1', species: 'Red drum', position: { lat: 35.93, lon: -75.6, accuracyM: 5, observedAt: new Date(now).toISOString() } }] as unknown as ChartInputs['catches'],
  routes: [
    { routeId: 'r1', name: 'Inlet run', points: [{ lat: 35.94, lon: -75.6, name: 'A' }, { lat: 35.95, lon: -75.6, name: 'B' }] },
  ] as unknown as ChartInputs['routes'],
  draft: null,
  track: [],
};

describe('user layers hide their own items (F-MAP-03)', () => {
  const f = chartFeatures(inputs);

  it('removes marks, catches, routes (points and lines) by layer and nothing else', () => {
    expect(withoutHiddenUserLayers(f, [])).toBe(f);
    const noMarks = withoutHiddenUserLayers(f, ['marks']);
    expect(noMarks.points.features.some((p) => p.properties.kind === 'mark')).toBe(false);
    expect(noMarks.points.features.some((p) => p.properties.kind === 'catch')).toBe(true);
    expect(noMarks.lines.features).toHaveLength(f.lines.features.length);
    const noRoutes = withoutHiddenUserLayers(f, ['routes']);
    expect(noRoutes.points.features.some((p) => p.properties.kind === 'routept')).toBe(false);
    expect(noRoutes.lines.features).toHaveLength(0);
    expect(withoutHiddenUserLayers(f, ['catches']).points.features.some((p) => p.properties.kind === 'catch')).toBe(false);
  });

  it('never hides the draft being edited', () => {
    const d = chartFeatures({ ...inputs, draft: [{ id: 'd1', lat: 35.9, lon: -75.7, name: 'Start' }, { id: 'd2', lat: 35.91, lon: -75.7, name: 'End' }] as never });
    const hiddenAll = withoutHiddenUserLayers(d, ['marks', 'catches', 'routes', 'track']);
    expect(hiddenAll.points.features.map((p) => p.properties.kind)).toEqual(['draftpt', 'draftpt']);
    expect(hiddenAll.lines.features.map((l) => l.properties?.['kind'])).toEqual(['draft']);
  });
});

describe('legend lists exactly what is on the map (F-MAP-09)', () => {
  const none = { ownShip: 'none' as const, accuracy: false, coverage: false, rings: false, measure: false, preview: false };

  it('an empty sheet has no items', () => {
    expect(legendItems({ ...none, features: chartFeatures({ ...inputs, marks: [], catches: [], routes: [] }) })).toEqual([]);
  });

  it('names each symbol present, with a shape word', () => {
    const items = legendItems({ ...none, ownShip: 'current', accuracy: true, coverage: true, features: chartFeatures(inputs) });
    expect(items.map((i) => i.word)).toEqual(['Own ship', 'Position accuracy', 'Saved route', 'Mark', 'No-go mark', 'Catch', 'Chart pack coverage edge']);
    for (const i of items) expect(i.shape).not.toBe('');
  });

  it('lists the stale ring instead of the current one, and nothing for an expired position', () => {
    const f = chartFeatures({ ...inputs, marks: [], catches: [], routes: [] });
    expect(legendItems({ ...none, ownShip: 'stale', features: f }).map((i) => i.word)).toEqual(['Own ship, STALE position']);
    expect(legendItems({ ...none, ownShip: 'none', features: f })).toEqual([]);
  });

  it('lists the pin while one is on the map', () => {
    const f = chartFeatures({ ...inputs, marks: [], catches: [], routes: [] });
    expect(legendItems({ ...none, features: f, pin: true }).map((i) => i.word)).toEqual(['Dropped pin or search result']);
    expect(legendItems({ ...none, features: f, pin: false })).toEqual([]);
  });

  it('follows hidden user layers', () => {
    const f = withoutHiddenUserLayers(chartFeatures(inputs), ['marks', 'catches']);
    expect(legendItems({ ...none, features: f }).map((i) => i.id)).toEqual(['route']);
  });
});

describe('accessible map list', () => {
  const entries = [
    { kind: 'ownship' as const, name: 'position', at: fixAged(0), extra: '±5 m' },
    { kind: 'mark' as const, name: 'Far', at: { lat: 36.5, lon: -75.6 } },
    { kind: 'catch' as const, name: 'Near', at: { lat: 35.91, lon: -75.6 } },
    { kind: 'route' as const, name: 'No points', at: null, extra: '0 points' },
  ];

  it('gives distance and bearing from a current fix, nearest first, own ship first', () => {
    const rows = accessibleMapList(entries, fixAged(5_000), now, 'nm').map((r) => r.text);
    expect(rows[0]).toMatch(/^Own ship: position · ±5 m/);
    expect(rows[1]).toMatch(/^Catch: Near .* nm 0\d\d°T from own ship$|^Catch: Near .* nm \d{3}°T from own ship$/);
    expect(rows[2]).toMatch(/^Mark: Far .* from own ship$/);
    expect(rows[3]).toBe('Route: No points · 0 points');
  });

  it('gives no distance from a stale or missing fix, and says the position is stale', () => {
    const stale = accessibleMapList(entries, fixAged(90_000), now, 'nm').map((r) => r.text);
    expect(stale.some((t) => t.includes('from own ship'))).toBe(false);
    expect(stale[0]).toContain('STALE 1m');
    expect(accessibleMapList(entries, null, now, 'nm').some((r) => r.text.includes('from own ship'))).toBe(false);
  });
});

describe('chart viewport budget (S22 Session A, 2026-11-26)', () => {
  it('opens only the position and trip bars short', () => {
    expect(startsCollapsed('position')).toBe(true);
    expect(startsCollapsed('trip')).toBe(true);
    for (const s of ['tool', 'draft', 'picked', 'objects'] as const) expect(startsCollapsed(s)).toBe(false);
  });

  it('fits five 48dp tools 8dp apart in 272dp and no less', () => {
    expect(columnFits(5, 272)).toBe(true);
    expect(columnFits(5, 271)).toBe(false);
    expect(columnFits(1, 48)).toBe(true);
    expect(columnFits(1, 47)).toBe(false);
    expect(columnFits(0, 0)).toBe(true);
  });
});


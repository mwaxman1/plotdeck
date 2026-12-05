import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { accessibleMapList, legendItems, USER_LAYER_LABELS, USER_LAYERS, withoutHiddenUserLayers } from '../src/chart/chartUi';
import { CREW_CURRENT_MS, crewLine, crewPoints } from '../src/chart/crewLayer';
import { chartFeatures } from '../src/chartData';
import type { BoatSample } from '../src/crew/model';

const read = (p: string) => readFileSync(join(__dirname, p), 'utf8');
const chart = read('../app/(tabs)/chart.tsx');
const chrome = read('../src/chart/ui/ChartChrome.tsx');

const NOW = Date.parse('2026-11-25T12:00:00Z');
const boat = (receivedAgoMs: number, ageS = 0, lat = 35.9, lon = -75.6): BoatSample => ({ lat, lon, ageS, receivedMs: NOW - receivedAgoMs });
const empty = chartFeatures({ marks: [], catches: [], routes: [], draft: null, track: [] });
const withCrew = (pts: ReturnType<typeof crewPoints>) => ({ ...empty, points: { ...empty.points, features: [...empty.points.features, ...pts] } });

describe('crew boats on the chart (F-CRE-05)', () => {
  it('a sample up to 30 s old is current, older is stale (03 §6)', () => {
    expect(CREW_CURRENT_MS).toBe(30_000);
    const pts = crewPoints({ a: boat(30_000), b: boat(30_001), c: boat(5_000, 26) }, true, NOW);
    const style = (id: string) => pts.find((p) => p.properties.ref === id)?.properties.style;
    expect(style('a')).toBe('crewcur');
    expect(style('b')).toBe('crewstale');
    // the age the service reported at delivery counts too
    expect(style('c')).toBe('crewstale');
  });

  it('a boat older than 5 minutes is not drawn at all', () => {
    expect(crewPoints({ a: boat(5 * 60_000) }, true, NOW)).toEqual([]);
    expect(crewPoints({ a: boat(5 * 60_000 - 1) }, true, NOW)).toHaveLength(1);
  });

  it('draws exactly the received position, as [lon, lat], never moved', () => {
    const [p] = crewPoints({ a: boat(1_000, 0, 35.123, -75.456) }, true, NOW);
    expect(p!.geometry.coordinates).toEqual([-75.456, 35.123]);
    expect(crewPoints({ a: boat(1_000, 0, 35.123, -75.456) }, true, NOW + 20_000)[0]!.geometry.coordinates).toEqual([-75.456, 35.123]);
  });

  it('no active session draws nothing, even with samples in memory (S09)', () => {
    expect(crewPoints({ a: boat(1_000) }, false, NOW)).toEqual([]);
  });

  it('the picked line is `Boat <id>: <position> · <age> old` for a current boat', () => {
    expect(crewLine('a', { a: boat(10_000, 2) }, NOW)).toMatch(/^Boat a: 35°54\.000′N 075°36\.000′W · 12s old$/);
  });

  it('lists a stale boat as STALE with its age, and a dropped boat as having no recent position', () => {
    expect(crewLine('a', { a: boat(90_000, 5) }, NOW)).toMatch(/^Boat a: .* · 1m old · STALE$/);
    expect(crewLine('a', { a: boat(6 * 60_000) }, NOW)).toBe('Boat a: no recent position');
  });

  it('the legend names both crew symbols only when they are drawn', () => {
    const input = { ownShip: 'none' as const, accuracy: false, coverage: false, rings: false, measure: false, preview: false };
    expect(legendItems({ ...input, features: empty }).map((i) => i.id)).toEqual([]);
    const cur = legendItems({ ...input, features: withCrew(crewPoints({ a: boat(1_000) }, true, NOW)) });
    expect(cur.map((i) => [i.id, i.shape])).toEqual([['crew', 'ring with a centre dot']]);
    const both = legendItems({ ...input, features: withCrew(crewPoints({ a: boat(1_000), b: boat(60_000) }, true, NOW)) });
    expect(both.map((i) => i.id)).toEqual(['crew', 'crew-stale']);
    expect(both[1]!.shape).toBe('ring without a centre dot');
  });

  it('the Crew layer row hides crew boats and nothing else', () => {
    expect(USER_LAYERS).toContain('crew');
    expect(USER_LAYER_LABELS.crew).toBe('Crew');
    const all = withCrew(crewPoints({ a: boat(1_000) }, true, NOW));
    expect(withoutHiddenUserLayers(all, ['crew']).points.features).toHaveLength(0);
    expect(withoutHiddenUserLayers(all, ['marks']).points.features).toHaveLength(1);
  });

  it('screen-reader list carries the crew line and a distance only from a current fix', () => {
    const fix = { lat: 35.9, lon: -75.7, accuracyM: 5, observedAt: new Date(NOW - 1000).toISOString() };
    const entry = { kind: 'crew' as const, name: crewLine('a', { a: boat(1_000) }, NOW), at: { lat: 35.9, lon: -75.6 } };
    const [line] = accessibleMapList([entry], fix, NOW, 'nm');
    expect(line!.text.startsWith('Boat a: ')).toBe(true);
    expect(line!.text).toContain('from own ship');
    const [noFix] = accessibleMapList([entry], null, NOW, 'nm');
    expect(noFix!.text).not.toContain('from own ship');
  });
});

describe('crew boat wiring', () => {
  it('reads boats from the crew session, gated on an active session', () => {
    expect(chart).toContain('useCrewSession()');
    expect(chart).toContain('crewPoints(crew.boats, crew.active, now)');
  });

  it('draws a panel ring radius 9 stroke 2, a centre dot only for current, stale in warning', () => {
    expect(chart).toContain("id=\"crew-ring\"");
    expect(chart).toMatch(/'circle-radius': 9,\n\s+'circle-color': palette\.panel,\n\s+'circle-stroke-color': \['match', \['get', 'style'\], 'crewstale', palette\.warning, palette\.accent\],\n\s+'circle-stroke-width': 2,/);
    expect(chart).toContain("id=\"crew-dot\"");
    expect(chart).toContain("filter={['==', ['get', 'style'], 'crewcur']}");
    // the ordinary point layer must not paint over the crew rings
    expect(chart).toContain("filter={['match', ['get', 'style'], ['crewcur', 'crewstale'], false, true]}");
  });

  it('never animates or interpolates crew markers', () => {
    expect(chart).not.toMatch(/crew[^\n]*(easeTo|flyTo|interpolat|Animated)/i);
    const code = read('../src/chart/crewLayer.ts').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/interpolat|extrapolat|Animated|setInterval/);
  });

  it('picking a boat lists it in the context bar with its age; there is nothing to open', () => {
    expect(chart).toContain("if (p.kind === 'crew')");
    expect(chart).toContain('crewLine(p.ref, boats, now)');
    expect(chart).toContain("else if (p.kind === 'crew') return;");
  });

  it('the legend sheet has swatches for both crew symbols', () => {
    expect(chrome).toContain("case 'crew':");
    expect(chrome).toContain("case 'crew-stale':");
  });
});

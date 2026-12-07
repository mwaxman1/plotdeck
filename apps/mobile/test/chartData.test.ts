import { describe, expect, it } from 'vitest';
import { allPositions, boundsOf, chartFeatures, uniquePicks, type ChartInputs } from '../src/chartData';
import type { Catch, Mark } from '../src/db/library';

const empty: ChartInputs = { marks: [], catches: [], routes: [], draft: null, track: [] };

const mark = (kind: Mark['kind']): Mark => ({
  id: `m-${kind}`,
  name: kind,
  kind,
  lat: 41,
  lon: -70,
  accuracyM: null,
  observedAt: null,
  source: 'entered',
  tags: '',
  notes: '',
  createdAt: '',
});

describe('chart features come only from saved data', () => {
  it('an empty library and no fix draw nothing — no invented base features', () => {
    const f = chartFeatures(empty);
    expect(f.points.features).toEqual([]);
    expect(f.lines.features).toEqual([]);
    expect(boundsOf(allPositions(empty, null))).toBeNull();
  });

  it('draws marks (no-go styled apart), located catches only, routes and a draft', () => {
    const noFix = { id: 'c1', position: null, species: '' } as unknown as Catch;
    const located = { id: 'c2', position: { lat: 41.1, lon: -70.1, accuracyM: 5, observedAt: '' }, species: 'Bass' } as unknown as Catch;
    const f = chartFeatures({
      ...empty,
      marks: [mark('spot'), mark('no-go')],
      catches: [noFix, located],
      routes: [
        {
          id: 'rv',
          routeId: 'r1',
          revision: 1,
          name: 'R',
          createdAt: '',
          points: [
            { id: 'a', name: 'A', lat: 41, lon: -70 },
            { id: 'b', name: 'B', lat: 41.1, lon: -70 },
          ],
        },
      ],
      draft: [{ id: 'd', name: 'WP1', lat: 41.2, lon: -70 }],
    });
    expect(f.points.features.map((p) => [p.properties.kind, p.properties.style, p.properties.name])).toEqual([
      ['routept', 'routept', 'R · A'],
      ['routept', 'routept', 'R · B'],
      ['mark', 'mark', 'spot'],
      ['mark', 'nogo', 'no-go'],
      ['catch', 'catch', 'Bass'],
      ['draftpt', 'draftpt', '1. WP1'],
    ]);
    // A one-point draft has no line yet; the two-point route does.
    expect(f.lines.features.map((l) => l.properties?.['kind'])).toEqual(['route']);
    expect(f.points.features[0]?.geometry.coordinates).toEqual([-70, 41]); // GeoJSON is [lon, lat]
  });

  it('bounds wrap every position including the own-ship fix', () => {
    const pts = allPositions({ ...empty, marks: [mark('spot')] }, { lat: 42, lon: -71, accuracyM: 3, observedAt: '' });
    expect(boundsOf(pts)).toEqual([-71, 41, -70, 42]);
  });
});

describe('feature picks', () => {
  it('lists a feature returned once per tile only once, but keeps distinct overlapping items', () => {
    const wp2 = { kind: 'routept' as const, ref: 'r1', name: 'R · WP2', style: 'routept' };
    const mark = { kind: 'mark' as const, ref: 'm1', name: 'Ledge', style: 'mark' };
    expect(uniquePicks([wp2, { ...wp2 }, mark])).toEqual([wp2, mark]);
  });
});

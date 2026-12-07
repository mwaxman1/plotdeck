import { describe, expect, it } from 'vitest';
import { prepareGarminExport } from '../src/garmin/exchange';
import { parseGpx } from '../src/gpx';

describe('Garmin GPX preparation (file-level only)', () => {
  it('exports exactly one chosen waypoint with a safe filename', () => {
    const result = prepareGarminExport({ kind: 'waypoint', value: { name: 'Reef / East', lat: 41.5, lon: -70.5, notes: 'Kelp & rocks' } });
    expect(result.filename).toBe('plotdeck-waypoint-Reef-East.gpx');
    expect(parseGpx(result.xml).waypoints).toEqual([{ name: 'Reef / East', lat: 41.5, lon: -70.5, notes: 'Kelp & rocks' }]);
    expect(parseGpx(result.xml).routes).toHaveLength(0);
  });

  it('keeps a selected saved route’s ordered points and names without implying steering', () => {
    const points = [
      { name: 'Start', lat: 41.1, lon: -70.1 },
      { name: 'Middle', lat: 41.2, lon: -70.2 },
      { name: 'Finish', lat: 41.3, lon: -70.3 },
    ];
    const result = prepareGarminExport({ kind: 'route', value: { name: 'Three stops', points }, revision: 4 });
    expect(parseGpx(result.xml).routes).toEqual([{ name: 'Three stops', points }]);
    expect(result.summary).toContain('saved revision 4');
    expect(result.limitations).toContain('does not control');
  });

  it('exports a timestamped track but reports that catches and trip data are absent', () => {
    const result = prepareGarminExport({
      kind: 'track',
      value: { name: 'Morning trip', points: [{ lat: 41, lon: -70, t: '2026-09-25T12:00:00Z' }] },
    });
    expect(result.xml).toContain('<time>2026-09-25T12:00:00Z</time>');
    expect(result.limitations).toContain('catches');
    expect(parseGpx(result.xml).tracks).toEqual([{ name: 'Morning trip', points: [{ lat: 41, lon: -70, t: '2026-09-25T12:00:00.000Z' }] }]);
  });

  it('rejects invalid coordinates, timestamps and empty items before writing a file', () => {
    expect(() => prepareGarminExport({ kind: 'waypoint', value: { name: 'Bad', lat: 99, lon: 0, notes: '' } })).toThrow('valid positions');
    expect(() => prepareGarminExport({ kind: 'route', value: { name: 'Empty', points: [] }, revision: 1 })).toThrow('valid positions');
    expect(() => prepareGarminExport({ kind: 'track', value: { name: 'Bad time', points: [{ lat: 1, lon: 2, t: 'nope' }] } })).toThrow('timestamp');
  });
});

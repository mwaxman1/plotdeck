import { describe, expect, it } from 'vitest';
import { toGpx } from '../src/gpx';
import { compareGarminRoundTrip } from '../src/garmin/roundTrip';

const waypoint = { name: 'PD-TEST-A', lat: 35.5, lon: -75.5, notes: '' };
const route = {
  name: 'PD-TEST-ROUTE',
  points: [
    { name: 'A', lat: 35.5, lon: -75.5 },
    { name: 'B', lat: 35.6, lon: -75.6 },
    { name: 'C', lat: 35.7, lon: -75.7 },
  ],
};
const track = {
  name: 'PD-TEST-TRACK',
  points: [
    { lat: 35.5, lon: -75.5, t: '2026-09-25T12:00:00.000Z' },
    { lat: 35.6, lon: -75.6, t: '2026-09-25T12:01:00.000Z' },
  ],
};
const gpx = (data: Parameters<typeof toGpx>[0]) => toGpx(data);
const original = gpx({ waypoints: [waypoint], routes: [route], tracks: [track] });

describe('Garmin GPX round-trip file comparison', () => {
  it('compares names, point order, coordinates and timestamps without claiming device access', () => {
    const result = compareGarminRoundTrip(original, original);
    expect(result.filesEquivalent).toBe(true);
    expect(result.differences).toEqual([]);
  });

  it('detects route point reordering', () => {
    const returned = gpx({ waypoints: [waypoint], routes: [{ ...route, points: [route.points[1]!, route.points[0]!, route.points[2]!] }], tracks: [track] });
    const result = compareGarminRoundTrip(original, returned);
    expect(result.filesEquivalent).toBe(false);
    expect(result.differences.some((d) => d.detail.includes('order changed'))).toBe(true);
  });

  it('detects missing items and timestamp changes', () => {
    const returned = gpx({ waypoints: [], routes: [route], tracks: [{ ...track, points: [{ ...track.points[0]!, t: '2026-09-25T12:00:01.000Z' }, track.points[1]!] }] });
    const result = compareGarminRoundTrip(original, returned);
    expect(result.filesEquivalent).toBe(false);
    expect(result.items.find((i) => i.kind === 'Waypoint')?.verdict).toBe('missing');
    expect(result.differences.some((d) => d.detail.includes('timestamp changed'))).toBe(true);
  });

  it('rejects an unbounded comparison tolerance', () => {
    expect(() => compareGarminRoundTrip(original, original, 100)).toThrow('between 0 and 10');
  });

  it('fails when the returned track is skipped as invalid', () => {
    const invalid = original.replace('2026-09-25T12:01:00.000Z', 'bad-time');
    const result = compareGarminRoundTrip(original, invalid);
    expect(result.filesEquivalent).toBe(false);
    expect(result.returnedProblems.some((p) => p.includes('Skipped track'))).toBe(true);
  });
});


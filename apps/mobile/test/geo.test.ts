import { describe, expect, it } from 'vitest';
import { formatBearing, formatDistance, formatLatLon, inverse, parseLatLon } from '../src/geo';

const dms = (d: number, m: number, s: number) => Math.sign(d) * (Math.abs(d) + m / 60 + s / 3600);

describe('geodesic inverse (WGS84)', () => {
  it("reproduces Vincenty's published Flinders Peak → Buninyong example", () => {
    const flinders = { lat: dms(-37, 57, 3.7203), lon: dms(144, 25, 29.5244) };
    const buninyong = { lat: dms(-37, 39, 10.1561), lon: dms(143, 55, 35.3839) };
    const r = inverse(flinders, buninyong);
    expect(r.distanceM).toBeCloseTo(54972.271, 2);
    expect(r.bearingDeg).toBeCloseTo(dms(306, 52, 5.37), 4);
  });

  it('coincident points have zero distance and no bearing', () => {
    expect(inverse({ lat: 41.5, lon: -70.25 }, { lat: 41.5, lon: -70.25 })).toEqual({ distanceM: 0, bearingDeg: null });
  });

  it('crosses the date line the short way', () => {
    const r = inverse({ lat: 0, lon: 179.9 }, { lat: 0, lon: -179.9 });
    expect(r.distanceM).toBeCloseTo(22263.9, 0); // 0.2° of equator
    expect(r.bearingDeg).toBeCloseTo(90, 6);
  });

  it('one minute of latitude near 45°N is about one nautical mile', () => {
    const r = inverse({ lat: 45, lon: -70 }, { lat: 45 + 1 / 60, lon: -70 });
    expect(r.distanceM).toBeGreaterThan(1850);
    expect(r.distanceM).toBeLessThan(1854);
    expect(r.bearingDeg).toBeCloseTo(0, 6);
  });

  it('falls back instead of hanging on nearly antipodal points', () => {
    const r = inverse({ lat: 0, lon: 0 }, { lat: 0.5, lon: 179.7 });
    expect(r.distanceM).toBeGreaterThan(19_900_000);
    expect(Number.isFinite(r.distanceM)).toBe(true);
  });
});

describe('coordinate entry', () => {
  it.each([
    ['41.5, -70.25', 41.5, -70.25],
    ['41 30 N 70 15 W', 41.5, -70.25],
    ["41°30.000'N 070°15.000'W", 41.5, -70.25],
    ['N 41 30.5 W 70 15.25', dms(41, 30.5, 0), -dms(70, 15.25, 0)],
    ['41 30 36 S 70 15 0 E', -dms(41, 30, 36), 70.25],
    ['-41 30 70 15', -41.5, 70.25],
    ['70 15 W 41 30 N', 41.5, -70.25],
  ])('parses %s', (input, lat, lon) => {
    const r = parseLatLon(input);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.lat).toBeCloseTo(lat, 9);
    expect(r.value.lon).toBeCloseTo(lon, 9);
  });

  it.each([
    [''],
    ['41.5'],
    ['91 0 N 70 0 W'],
    ['41 60 N 70 0 W'],
    ['41.5 30 N 70 0 W'],
    ['41 30 N 70 15 E W'],
    ['41 30 N 70 15'],
    ['-41 30 N 70 15 W'],
    ['41 30 N 181 0 W'],
    ['abc def'],
    ['1 2 3 4 5 6 7 8'],
  ])('rejects %j without guessing', (input) => {
    expect(parseLatLon(input).ok).toBe(false);
  });

  it('formats degrees and decimal minutes, round-tripping through the parser', () => {
    const p = { lat: -dms(41, 30.5, 0), lon: dms(8, 0.25, 0) };
    const text = formatLatLon(p);
    expect(text).toBe('41°30.500′S 008°00.250′E');
    const back = parseLatLon(text);
    expect(back.ok && back.value.lat).toBeCloseTo(p.lat, 9);
    expect(back.ok && back.value.lon).toBeCloseTo(p.lon, 9);
  });

  it('never prints 60 minutes', () => {
    expect(formatLatLon({ lat: 41.99999999, lon: 0 })).toBe('42°00.000′N 000°00.000′E');
  });
});

describe('presentation', () => {
  it('converts distance by unit without mutating meters', () => {
    expect(formatDistance(1852, 'nm')).toBe('1.00 nm');
    expect(formatDistance(18520, 'nm')).toBe('10.0 nm');
    expect(formatDistance(1609.344, 'mi')).toBe('1.00 mi');
    expect(formatDistance(2500, 'km')).toBe('2.50 km');
  });

  it('shows true bearings as three digits, and — when undefined', () => {
    expect(formatBearing(5.4)).toBe('005°T');
    expect(formatBearing(359.7)).toBe('000°T');
    expect(formatBearing(null)).toBe('—');
  });
});

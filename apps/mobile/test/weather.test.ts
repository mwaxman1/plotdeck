import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import { migrate } from '../src/db/migrations';
import { createCoastalCache } from '../src/weather/cache';
import { DEFAULT_STATIONS, loadCoastal, mergeSnapshot, nextSlack, type CoastalSnapshot } from '../src/weather/coastal';
import {
  OREGON_INLET_STATION, currentSection, nearestStations, parseCurrentPredictions, parseStations, parseTidePredictions, tideSection, tidesFor,
} from '../src/weather/coops';
import { alertSummary } from '../src/weather/alerts';
import { alertsSection, gridSection, parseGridSeries, ugcCovers, ugcExpiry, valueAt, zoneForecastSection } from '../src/weather/nws';
import { MAX_PROVIDER_BYTES, boundedJson, formatLocal, freshness, parseCoopsGmt, parseZonedIso, provenanceLines } from '../src/weather/types';

// Real provider responses retrieved 2026-09-28 (see docs/test-results/wp-weather-adapters-2026-09-28.md).
const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`fixtures/weather/${name}`, import.meta.url), 'utf8'));
const point = fixture('nws-point-obx.json');
const grid = fixture('nws-grid-mhx-94-112.json');
const cwfList = fixture('cwf-list-mhx.json');
const cwf = fixture('cwf-mhx.json');
const noAlerts = fixture('nws-alerts-obx-empty.json');
const tides = fixture('tides-8652226-mllw.json');
const navdError = fixture('tides-8652226-navd-error.json');
const currents = fixture('currents-act6271-bin1.json');
const currentStations = parseStations(fixture('stations-currentpredictions-obx.json'), 'current');
const tideStations = parseStations(fixture('stations-tidepredictions-obx.json'), 'tide');
const JENNETTE = tideStations.find((s) => s.id === '8652226')!;
const BODIE_BIN1 = currentStations.find((s) => s.id === 'ACT6271' && s.bin === 1)!;
const NOW = new Date('2026-09-28T15:00:00Z');
const T = NOW.toISOString();
const GRID_URL = 'https://api.weather.gov/gridpoints/MHX/94,112';

const providers = (overrides: Record<string, () => unknown> = {}) => async (url: string) => {
  const table: [string, () => unknown][] = [
    ['/points/', () => point], ['/gridpoints/', () => grid], ['/products/types/CWF', () => cwfList], ['/products/', () => cwf],
    ['/alerts/', () => noAlerts], ['product=predictions', () => tides], ['currents_predictions', () => currents],
  ];
  const hit = table.find(([key]) => url.includes(key));
  if (hit === undefined) throw new Error(`unexpected ${url}`);
  const override = overrides[hit[0]];
  return (override ?? hit[1])();
};
const offline = () => { throw new Error('offline'); };

describe('provider time zones and DST', () => {
  it('parses only timestamps with a stated zone', () => {
    expect(parseZonedIso('2026-09-28T10:01:00-04:00')).toBe('2026-09-28T14:01:00.000Z');
    expect(parseZonedIso('2026-09-28T14:01:00+00:00')).toBe('2026-09-28T14:01:00.000Z');
    // A zoneless time would be read in the phone's zone; reject it.
    expect(parseZonedIso('2026-09-28T10:01:00')).toBeNull();
    expect(parseCoopsGmt('2026-09-28 00:35')).toBe('2026-09-28T00:35:00.000Z');
    expect(parseCoopsGmt('2026-09-28T00:35')).toBeNull();
  });
  it('spring forward: two UTC hours an hour apart straddle the skipped local hour', () => {
    expect(formatLocal(parseCoopsGmt('2026-03-08 06:30')!, 'America/New_York')).toBe('Sun, Mar 8, 01:30 EST');
    expect(formatLocal(parseCoopsGmt('2026-03-08 07:30')!, 'America/New_York')).toBe('Sun, Mar 8, 03:30 EDT');
  });
  it('fall back: the repeated 01:30 is labelled distinctly', () => {
    expect(formatLocal(parseCoopsGmt('2026-11-01 05:30')!, 'America/New_York')).toBe('Sun, Nov 1, 01:30 EDT');
    expect(formatLocal(parseCoopsGmt('2026-11-01 06:30')!, 'America/New_York')).toBe('Sun, Nov 1, 01:30 EST');
  });
  it('round trips UTC → local offset string → UTC', () => {
    const utc = parseCoopsGmt('2026-11-01 06:30')!;
    const local = '2026-11-01T01:30:00-05:00'; // EST wall clock of the second 01:30
    expect(parseZonedIso(local)).toBe(utc);
    expect(parseZonedIso('2026-11-01T01:30:00-04:00')).toBe('2026-11-01T05:30:00.000Z');
  });
});

describe('NWS adapters', () => {
  it('keeps each grid value interval so expiry is exact', () => {
    const { unit, values } = parseGridSeries(grid, 'waveHeight');
    expect(unit).toBe('wmoUnit:m');
    expect(values[1]).toEqual({ validFrom: '2026-09-28T17:00:00.000Z', validUntil: '2026-10-03T18:00:00.000Z', value: 0.3048 });
    expect(valueAt(values, Date.parse('2026-09-28T16:59:00Z'))?.value).toBe(0.6096);
    expect(valueAt(values, Date.parse('2026-10-05T00:00:00Z'))).toBeNull();
  });
  it('missing fields: no uom → units unknown; bad values dropped; no values → explicit failure', () => {
    const partial = { properties: { windSpeed: { values: [{ validTime: '2026-09-28T07:00:00+00:00/PT3H', value: 16 }, { validTime: 'bad', value: 5 }, { validTime: '2026-09-28T10:00:00+00:00/PT3H', value: null }] } } };
    const s = gridSection(partial, 'windSpeed', GRID_URL, T);
    expect(s.ok && s.data).toHaveLength(1);
    expect(s.ok && s.provenance.units).toBe('unknown (provider omitted uom)');
    expect(s.ok && s.provenance.issuedAt).toBeNull();
    const none = gridSection(partial, 'waveHeight', GRID_URL, T);
    expect(none.ok).toBe(false);
  });
  it('wind direction states its convention', () => {
    const s = gridSection(grid, 'windDirection', GRID_URL, T);
    expect(s.ok && s.provenance.directionConvention).toMatch(/blows from/);
    expect(s.ok && s.provenance.issuedAt).toBe('2026-09-28T14:00:00.000Z');
  });
  it('extracts the marine zone from the real CWF with its UGC expiry', () => {
    const s = zoneForecastSection(cwf, 'AMZ231', 'https://api.weather.gov/products/x', T);
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    expect(s.data.name).toMatch(/Croatan and Roanoke Sounds/);
    expect(s.data.text).toMatch(/^\.REST OF TODAY/);
    expect(s.provenance.issuedAt).toBe('2026-09-28T14:01:00.000Z');
    expect(s.provenance.validUntil).toBe('2026-09-29T03:15:00.000Z');
    expect(zoneForecastSection(cwf, 'AMZ999', 'u', T).ok).toBe(false);
    expect(zoneForecastSection({ productText: 'x' }, 'AMZ231', 'u', T).ok).toBe(false);
  });
  it('UGC ranges and month roll-over', () => {
    expect(ugcCovers('AMZ135>137-152-290315-', 'AMZ136')).toBe(true);
    expect(ugcCovers('AMZ135>137-152-290315-', 'AMZ152')).toBe(true);
    expect(ugcCovers('AMZ135>137-152-290315-', 'AMZ150')).toBe(false);
    expect(ugcCovers('AMZ150-290315-', 'ANZ150')).toBe(false);
    expect(ugcExpiry('AMZ150-010315-', '2026-09-30T20:00:00Z')).toBe('2026-10-01T03:15:00.000Z');
  });
});

describe('no alert returned is never all-clear', () => {
  const now = NOW.getTime();
  it('empty response → "none returned", explicitly not an all-clear', () => {
    const summary = alertSummary(alertsSection(noAlerts, 'u', T), now);
    expect(summary.kind).toBe('none returned');
    expect(summary.text).toContain('not an all-clear');
  });
  it('failed feed → unknown; stale response → stale, never "none returned"', () => {
    expect(alertSummary({ ok: false, reason: 'offline', attemptedAt: T, source: 'u' }, now).kind).toBe('unknown');
    expect(alertSummary(alertsSection(noAlerts, 'u', T), now + 31 * 60_000).kind).toBe('stale');
  });
  it('expired and cancelled alerts are separated from active ones', () => {
    const payload = { features: [
      { id: 'a', properties: { headline: 'Small Craft Advisory', severity: 'Minor', messageType: 'Alert', expires: '2026-09-28T20:00:00Z' } },
      { id: 'b', properties: { headline: 'Gale Warning', severity: 'Moderate', messageType: 'Alert', expires: '2026-09-28T14:00:00Z' } },
      { id: 'c', properties: { headline: 'Cancelled SCA', severity: 'Minor', messageType: 'Cancel' } },
    ] };
    const summary = alertSummary(alertsSection(payload, 'u', T), now);
    expect(summary.entries.map((e) => [e.alert.id, e.state])).toEqual([['a', 'active'], ['b', 'expired'], ['c', 'canceled']]);
  });
  it('a malformed alert payload is a failure, not an empty list', async () => {
    const snap = await loadCoastal(providers({ '/alerts/': () => ({ title: 'no features' }) }), DEFAULT_STATIONS, NOW);
    expect(alertSummary(snap.alerts, NOW.getTime()).kind).toBe('unknown');
  });
});

describe('CO-OPS stations, tides and currents', () => {
  it('parses real station metadata and orders by WGS84 distance', () => {
    expect(tideStations.find((s) => s.id === '8652587')).toEqual(OREGON_INLET_STATION);
    const near = nearestStations([...tideStations, ...currentStations], { lat: 35.795, lon: -75.5483 }, 3);
    expect(near[0]?.station.id).toBe('8652587');
    // Pilot point → station: Δlat 0.00069° ≈ 77 m, Δlon 0.0001° ≈ 10 m (flat-earth cross-check).
    expect(near[0]!.distanceM).toBeGreaterThan(70);
    expect(near[0]!.distanceM).toBeLessThan(85);
    const bodie = nearestStations(currentStations, OREGON_INLET_STATION, 1)[0]!;
    // Oregon Inlet Marina → ACT6271 (35.77667, -75.535): Δlat 2112 m, Δlon 1191 m ≈ 2425 m.
    expect(bodie.station.id).toBe('ACT6271');
    expect(bodie.distanceM).toBeGreaterThan(2_300);
    expect(bodie.distanceM).toBeLessThan(2_500);
    expect(BODIE_BIN1).toMatchObject({ bin: 1, depthM: 1.83, type: 'S' });
  });
  it('drops stations missing id, position or (for currents) bin', () => {
    const list = parseStations({ stations: [{ id: 'X', name: 'n', lat: 35, lng: -75 }, { id: 'Y', name: 'n', lat: 95, lng: -75, currbin: 1 }, { id: 'Z', name: 'n', lat: 35, lng: -75, currbin: 1 }] }, 'current');
    expect(list.map((s) => s.id)).toEqual(['Z']);
    expect(() => parseStations({}, 'tide')).toThrow();
  });
  it('tide section carries station, datum and units', () => {
    const s = tideSection(tides, JENNETTE, 'u', T);
    expect(s.ok && s.provenance).toMatchObject({ station: '8652226', datum: 'MLLW', units: 'm', observedAt: null });
    expect(s.ok && s.data[0]).toEqual({ at: '2026-09-28T00:30:00.000Z', heightM: 1.21, type: 'H' });
  });
  it('datum mismatch: provider datum error surfaces; cached tides for another datum/station are withheld', async () => {
    expect(() => parseTidePredictions(navdError)).toThrow(/Datum/);
    const s = tideSection(tides, JENNETTE, 'u', T);
    expect(tidesFor(s, JENNETTE).ok).toBe(true);
    if (!s.ok) throw new Error('fixture');
    const navd = { ...s, provenance: { ...s.provenance, datum: 'NAVD' } };
    const r = tidesFor(navd, JENNETTE);
    expect(!r.ok && r.reason).toMatch(/NAVD, not MLLW/);
    expect(tidesFor(s, OREGON_INLET_STATION).ok).toBe(false);
  });
  it('currents: phase, speed and direction as the source states, with bin depth', () => {
    const s = currentSection(currents, BODIE_BIN1, 'u', T);
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    expect(s.data.slice(0, 3)).toEqual([
      { at: '2026-09-28T00:35:00.000Z', phase: 'flood', speed: 112.3, directionDeg: 202 },
      { at: '2026-09-28T03:47:00.000Z', phase: 'slack', speed: 0, directionDeg: null },
      { at: '2026-09-28T06:52:00.000Z', phase: 'ebb', speed: 82.2, directionDeg: 28 },
    ]);
    expect(s.provenance.bin).toBe('bin 1 · depth 1.8 meters');
    expect(s.provenance.units).toBe('speed cm/s');
    expect(s.provenance.directionConvention).toMatch(/flows toward/);
  });
  it('a missing Type is unknown, never inferred as slack from zero speed', () => {
    const { rows } = parseCurrentPredictions({ current_predictions: { cp: [{ Time: '2026-09-28 03:47', Velocity_Major: 0, meanFloodDir: 202, meanEbbDir: 28 }] } });
    expect(rows[0]).toMatchObject({ phase: 'unknown', directionDeg: null });
  });
  it('a response for another bin is rejected', () => {
    const s = currentSection(currents, { ...BODIE_BIN1, bin: 2 }, 'u', T);
    expect(!s.ok && s.reason).toMatch(/not requested bin 2/);
  });
  it('high tide is never slack: without current predictions there is no slack time', async () => {
    const snap = await loadCoastal(providers(), DEFAULT_STATIONS, NOW);
    expect(snap.tides.ok && snap.tides.data.some((t) => t.type === 'H')).toBe(true);
    expect(snap.currents.ok).toBe(false);
    expect(!snap.currents.ok && snap.currents.reason).toMatch(/No CO-OPS current-prediction station/);
    expect(nextSlack(snap, NOW.getTime())).toBeNull();
    const withCurrents = await loadCoastal(providers(), { ...DEFAULT_STATIONS, current: BODIE_BIN1 }, NOW);
    expect(nextSlack(withCurrents, NOW.getTime())?.at).toBe('2026-09-28T16:17:00.000Z');
  });
});

describe('provenance on every displayed value', () => {
  it('lists every clock and reference; missing ones read "—"', () => {
    const s = currentSection(currents, BODIE_BIN1, 'https://example/cur', T);
    if (!s.ok) throw new Error('fixture');
    const lines = provenanceLines(s.provenance, NOW.getTime(), 'America/New_York').join('\n');
    expect(lines).toContain('NOAA CO-OPS · Current predictions');
    expect(lines).toContain('Issued —');
    expect(lines).toContain('Observed — (forecast/prediction, not an observation)');
    expect(lines).toContain('retrieved Mon, Sep 28, 11:00 EDT, 0 min old');
    expect(lines).toContain('station ACT6271 · bin 1 · depth 1.8 meters');
    expect(lines).toContain('Direction: degrees true, direction the current flows toward');
    expect(lines).toContain('Source: https://example/cur');
    const t = tideSection(tides, JENNETTE, 'u', T);
    expect(t.ok && provenanceLines(t.provenance, NOW.getTime()).join('\n')).toContain('Datum MLLW · station 8652226');
  });
});

describe('stale and offline behaviour', () => {
  it('expiry is a function of the clock only', () => {
    expect(freshness({ validUntil: '2026-09-29T03:15:00.000Z' }, Date.parse('2026-09-29T03:14:59Z'))).toBe('current');
    expect(freshness({ validUntil: '2026-09-29T03:15:00.000Z' }, Date.parse('2026-09-29T03:15:00Z'))).toBe('expired');
    expect(freshness({ validUntil: null }, 0)).toBe('validity unknown');
  });
  it('one provider failing does not blank the others', async () => {
    const snap = await loadCoastal(providers({ '/points/': offline }), { tide: JENNETTE, current: BODIE_BIN1 }, NOW);
    expect(snap.windSpeed.ok || snap.marineZone.ok).toBe(false);
    expect(snap.alerts.ok && snap.tides.ok && snap.currents.ok).toBe(true);
    const coops = await loadCoastal(providers({ 'product=predictions': offline, currents_predictions: offline }), DEFAULT_STATIONS, NOW);
    expect(coops.windSpeed.ok && coops.marineZone.ok && coops.alerts.ok).toBe(true);
    expect(coops.tides.ok).toBe(false);
  });
  it('rejects an untrusted grid URL returned by the point endpoint', async () => {
    const snap = await loadCoastal(providers({ '/points/': () => ({ properties: { forecastGridData: 'https://api.weather.gov.evil.test/gridpoints/MHX/94,112' } }) }), DEFAULT_STATIONS, NOW);
    expect(snap.windSpeed.ok).toBe(false);
  });
  it('a failed refresh keeps the cached section with its own older retrieval clock', async () => {
    const first = await loadCoastal(providers(), DEFAULT_STATIONS, NOW);
    const later = new Date(NOW.getTime() + 13 * 3_600_000);
    const second = mergeSnapshot(first, await loadCoastal(providers({ '/points/': offline }), DEFAULT_STATIONS, later));
    expect(second.retrievedAt).toBe(later.toISOString());
    expect(second.marineZone.ok && second.marineZone.provenance.retrievedAt).toBe(T);
    // The kept CWF segment expired at 03:15Z: shown as expired, never as current.
    expect(second.marineZone.ok && freshness(second.marineZone.provenance, later.getTime())).toBe('expired');
    expect(second.alerts.ok && second.alerts.provenance.retrievedAt).toBe(later.toISOString());
  });
  it('cached snapshot ages in SQLite with no network involved', async () => {
    const db = openBetterSqlite(':memory:');
    try {
      migrate(db);
      const cache = createCoastalCache(db);
      expect(cache.get()).toBeNull();
      cache.put(await loadCoastal(providers(), DEFAULT_STATIONS, NOW));
      const cached = cache.get() as CoastalSnapshot;
      expect(cached.tides.ok && cached.tides.provenance.datum).toBe('MLLW');
      expect(cached.marineZone.ok && freshness(cached.marineZone.provenance, NOW.getTime())).toBe('current');
      expect(cached.marineZone.ok && freshness(cached.marineZone.provenance, Date.parse('2026-09-29T04:00:00Z'))).toBe('expired');
      expect(alertSummary(cached.alerts, Date.parse('2026-09-28T16:00:00Z')).kind).toBe('stale');
      cache.put({ ...cached, version: 1 } as never);
      expect(cache.get()).toBeNull();
    } finally { db.close(); }
  });
  it('station selection persists and rejects malformed entries', () => {
    const db = openBetterSqlite(':memory:');
    try {
      migrate(db);
      const cache = createCoastalCache(db);
      expect(cache.getStations(DEFAULT_STATIONS)).toEqual(DEFAULT_STATIONS);
      cache.putStations({ tide: JENNETTE, current: BODIE_BIN1 }, T);
      expect(cache.getStations(DEFAULT_STATIONS)).toEqual({ tide: JENNETTE, current: BODIE_BIN1 });
      cache.putStations({ tide: { ...JENNETTE, kind: 'current' } as never, current: { ...BODIE_BIN1, bin: null } }, T);
      expect(cache.getStations(DEFAULT_STATIONS)).toEqual(DEFAULT_STATIONS);
    } finally { db.close(); }
  });
});

describe('response-size cap', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('rejects an oversized body and an oversized declared length', async () => {
    const big = `"${'x'.repeat(MAX_PROVIDER_BYTES)}"`;
    vi.stubGlobal('fetch', async () => new Response(big, { status: 200 }));
    await expect(boundedJson('https://api.weather.gov/x')).rejects.toThrow('size limit');
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 200, headers: { 'content-length': String(MAX_PROVIDER_BYTES + 1) } }));
    await expect(boundedJson('https://api.weather.gov/x')).rejects.toThrow('size limit');
    vi.stubGlobal('fetch', async () => new Response('{"ok":1}', { status: 200 }));
    await expect(boundedJson('https://api.weather.gov/x')).resolves.toEqual({ ok: 1 });
    // The larger metadata cap is opt-in per request.
    vi.stubGlobal('fetch', async () => new Response(big, { status: 200 }));
    await expect(boundedJson('https://api.weather.gov/x', undefined, 5_000_000)).resolves.toHaveLength(MAX_PROVIDER_BYTES);
  });
});

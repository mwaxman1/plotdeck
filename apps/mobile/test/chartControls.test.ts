import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  COURSE_FRESH_MS,
  courseUp,
  coordinatePreview,
  formatNmMi,
  layerGroups,
  measureChain,
  parseRingRadii,
  rangeRings,
  recenterTarget,
  saveEnteredMark,
  styleWithToggles,
} from '../src/chartControls';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { createLibrary } from '../src/db/library';
import { migrate } from '../src/db/migrations';
import { direct, inverse } from '../src/geo';

const dms = (d: number, m: number, s: number) => Math.sign(d) * (Math.abs(d) + m / 60 + s / 3600);
const flinders = { lat: dms(-37, 57, 3.7203), lon: dms(144, 25, 29.5244) };
const buninyong = { lat: dms(-37, 39, 10.1561), lon: dms(143, 55, 35.3839) };

describe('geodesic direct (WGS84)', () => {
  it("reproduces Vincenty's published Flinders Peak → Buninyong direct example", () => {
    const p = direct(flinders, dms(306, 52, 5.37), 54972.271);
    expect(p.lat).toBeCloseTo(buninyong.lat, 7);
    expect(p.lon).toBeCloseTo(buninyong.lon, 7);
  });

  it('round-trips with the inverse', () => {
    const from = { lat: 35.9, lon: -75.6 };
    const to = direct(from, 47, 12_345);
    const r = inverse(from, to);
    expect(r.distanceM).toBeCloseTo(12_345, 3);
    expect(r.bearingDeg).toBeCloseTo(47, 6);
  });
});

describe('measure tool', () => {
  it('legs and total match the Vincenty inverse, in nm and statute mi', () => {
    const third = direct(buninyong, 90, 1852);
    const m = measureChain([flinders, buninyong, third]);
    expect(m.legs).toHaveLength(2);
    expect(m.legs[0]!.distanceM).toBeCloseTo(54972.271, 2);
    expect(m.legs[0]!.bearingDeg).toBeCloseTo(dms(306, 52, 5.37), 4);
    expect(m.legs[1]!.distanceM).toBeCloseTo(1852, 3);
    expect(m.totalM).toBeCloseTo(54972.271 + 1852, 2);
    expect(formatNmMi(54972.271)).toBe('29.7 nm · 34.2 mi');
  });

  it('one tap has no legs and no total yet', () => {
    expect(measureChain([flinders])).toEqual({ legs: [], totalM: 0 });
  });
});

describe('range rings', () => {
  it('every vertex lies on the geodesic circle of its radius, and each ring closes', () => {
    const center = { lat: 35.9, lon: -75.6 };
    const rings = rangeRings(center, [0.5, 2]);
    expect(rings.features.map((f) => f.properties.radiusNm)).toEqual([0.5, 2]);
    for (const f of rings.features) {
      const c = f.geometry.coordinates;
      expect(c[0]).toEqual(c[c.length - 1]);
      for (const [lon, lat] of c) expect(inverse(center, { lat: lat!, lon: lon! }).distanceM).toBeCloseTo(f.properties.radiusNm * 1852, 3);
    }
  });

  it('labels rings as distance only, never as a safety or protected-area boundary', () => {
    const labels = rangeRings({ lat: 0, lon: 0 }, [1]).features.map((f) => f.properties.label);
    expect(labels).toEqual(['1 nm']);
  });

  it('parses user radii and rejects nonsense instead of guessing', () => {
    expect(parseRingRadii('1, 0.25 0.5 1')).toEqual({ ok: true, value: [0.25, 0.5, 1] });
    expect(parseRingRadii('').ok).toBe(false);
    expect(parseRingRadii('1, x').ok).toBe(false);
    expect(parseRingRadii('0').ok).toBe(false);
    expect(parseRingRadii('-1').ok).toBe(false);
    expect(parseRingRadii('51').ok).toBe(false);
    expect(parseRingRadii('1 2 3 4 5 6 7').ok).toBe(false);
  });
});

describe('course-up', () => {
  const now = Date.parse('2026-09-28T12:00:00Z');
  const sample = (ageMs: number, courseDeg: number | null, speedMps: number | null = 3) => ({
    fix: { lat: 35.9, lon: -75.6, accuracyM: 5, observedAt: new Date(now - ageMs).toISOString() },
    courseDeg,
    speedMps,
  });

  it('uses the course carried by a fresh, moving fix', () => {
    expect(courseUp(sample(1000, 123), now)).toEqual({ ok: true, bearingDeg: 123 });
  });

  it('is disabled with a reason without a fix, when stale, without course, or at rest', () => {
    for (const [s, why] of [
      [null, /no position fix/i],
      [sample(COURSE_FRESH_MS + 1, 123), /old/],
      [sample(1000, null), /no course/i],
      [sample(1000, 123, 0.1), /too slow/i],
      [sample(1000, 123, null), /too slow|speed/i],
    ] as const) {
      const r = courseUp(s, now);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toMatch(why);
    }
  });
});

describe('recenter', () => {
  const fix = { lat: 35.9, lon: -75.6, accuracyM: 5, observedAt: '2026-09-28T12:00:00Z' };
  it('prefers own ship, then the last inspected point, then the route start — labelled honestly', () => {
    const tap = { lat: 35.8, lon: -75.5 };
    const route = [{ lat: 35.7, lon: -75.4 }];
    expect(recenterTarget(fix, tap, route)?.label).toBe('Own ship');
    expect(recenterTarget(null, tap, route)).toEqual({ at: tap, label: 'Last inspected point — no position fix' });
    expect(recenterTarget(null, null, route)).toEqual({ at: route[0], label: 'Route start — no position fix' });
    expect(recenterTarget(null, null, [])).toBeNull();
  });
});

describe('layer toggles', () => {
  const style = {
    version: 8 as const,
    sources: {},
    layers: [
      { id: 'sheet', type: 'background' as const, paint: {} },
      { id: 'b3-depth', type: 'fill' as const, source: 'enc-b3', 'source-layer': 'enc' },
      { id: 'b3-depcnt', type: 'line' as const, source: 'enc-b3', 'source-layer': 'enc' },
      { id: 'b3-soundg-z10', type: 'symbol' as const, source: 'enc-b3', 'source-layer': 'enc' },
      { id: 'b3-buoys', type: 'symbol' as const, source: 'enc-b3', 'source-layer': 'enc', layout: { 'icon-image': 'tri' } },
    ],
  };
  const coverage = { type: 'FeatureCollection' as const, features: [] };

  it('maps groups to real style layers; groups the pack lacks are unavailable with a reason', () => {
    const g = Object.fromEntries(layerGroups(style, coverage).map((x) => [x.id, x]));
    expect(g['depth']).toMatchObject({ available: true, layerIds: ['b3-depth', 'b3-depcnt'] });
    expect(g['soundings']).toMatchObject({ available: true, layerIds: ['b3-soundg-z10'] });
    expect(g['aids']).toMatchObject({ available: true, layerIds: ['b3-buoys'] });
    for (const id of ['hazards', 'land', 'coverage']) {
      expect(g[id]!.available).toBe(false);
      expect(g[id]!.layerIds).toEqual([]);
      expect(g[id]!.reason).toMatch(/not in this chart pack/);
    }
  });

  it('hiding a group sets visibility on its layers only and never adds a layer', () => {
    const out = styleWithToggles(style, ['soundings', 'hazards']);
    expect(out.layers.map((l) => l.id)).toEqual(style.layers.map((l) => l.id));
    const vis = Object.fromEntries(out.layers.map((l) => [l.id, (l as { layout?: { visibility?: string } }).layout?.visibility]));
    expect(vis).toEqual({ sheet: undefined, 'b3-depth': undefined, 'b3-depcnt': undefined, 'b3-soundg-z10': 'none', 'b3-buoys': undefined });
    expect((out.layers[4] as { layout: Record<string, unknown> }).layout['icon-image']).toBe('tri');
    expect(styleWithToggles(style, [])).toBe(style);
  });

  it('the coverage outline is available only when the pack ships a coverage region', () => {
    const withRegion = {
      type: 'FeatureCollection' as const,
      features: [{ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [0, 0] }, properties: { role: 'region' } }],
    };
    expect(layerGroups(style, withRegion).find((x) => x.id === 'coverage')?.available).toBe(true);
  });

  const real = join(__dirname, '..', '..', '..', 'chartpacks', 'obx-ne-nc', 'style.json');
  it.skipIf(!existsSync(real))('every group is available in the locally generated OBX pack (skipped where the pack is absent)', () => {
    const s = JSON.parse(readFileSync(real, 'utf8'));
    const cov = JSON.parse(readFileSync(join(real, '..', 'coverage.geojson'), 'utf8'));
    for (const g of layerGroups(s, cov)) expect(g.available, g.id).toBe(true);
  });
});

describe('coordinate-entry preview', () => {
  const dir = join(tmpdir(), `plotdeck-chartctl-test-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  const open: SqlDb[] = [];
  afterEach(() => {
    while (open.length > 0) open.pop()?.close();
  });
  const newLib = () => {
    const db = openBetterSqlite(join(dir, `lib-${Math.random().toString(36).slice(2)}.db`));
    migrate(db);
    open.push(db);
    return createLibrary(db);
  };

  it('previews a parsed point without saving anything', () => {
    const lib = newLib();
    const p = coordinatePreview('35 54.000 N 075 36.000 W');
    expect(p).toEqual({ ok: true, value: { lat: 35.9, lon: -75.6 }, text: '35°54.000′N 075°36.000′W' });
    coordinatePreview('35.9, -75.6');
    expect(lib.marks.list()).toHaveLength(0);
  });

  it('an invalid parse shows the error and cannot save', () => {
    const lib = newLib();
    const bad = coordinatePreview('95 00 N 075 00 W');
    expect(bad.ok).toBe(false);
    expect(bad.ok ? '' : bad.error).toMatch(/Latitude/);
    expect(saveEnteredMark(lib, bad, 'x')).toBeNull();
    expect(saveEnteredMark(lib, coordinatePreview('35.9, -75.6'), '  ')).toBeNull();
    expect(lib.marks.list()).toHaveLength(0);
    const id = saveEnteredMark(lib, coordinatePreview('35.9, -75.6'), ' Ledge ');
    expect(lib.marks.list().map((m) => [m.id, m.name, m.source])).toEqual([[id, 'Ledge', 'entered']]);
  });
});

// ---- Chart screen helpers (UX-0 Stage 1) -----------------------------------------------

import { accuracyRing, recenterPlan, spotReason } from '../src/chartControls';
import type { Fix } from '../src/db/library';

describe('recenter on a stale fix (F-MAP-06, R22)', () => {
  const t = Date.parse('2026-11-25T12:00:00Z');
  const aged = (ms: number, accuracyM: number | null = 5): Fix => ({ lat: 35.9, lon: -75.6, accuracyM, observedAt: new Date(t - ms).toISOString() });

  it('animates to a current fix', () => {
    expect(recenterPlan(aged(2_000), t, null, [])).toMatchObject({ label: 'Recenter on own ship', animate: true });
  });

  it('labels a stale fix with its age and jumps without animation', () => {
    expect(recenterPlan(aged(90_000), t, null, [])).toEqual({ at: aged(90_000), label: 'Recenter on last fix (STALE 1m)', animate: false, });
  });

  it('skips an expired fix for the inspected point, then the route start, then nothing', () => {
    const inspected = { lat: 36, lon: -75 };
    expect(recenterPlan(aged(3_600_000), t, inspected, [])).toMatchObject({ at: inspected, animate: true });
    expect(recenterPlan(null, t, null, [{ lat: 1, lon: 2 }])?.label).toBe('Recenter on route start — no position fix');
    expect(recenterPlan(null, t, null, [])).toBeNull();
  });
});

describe('own-ship accuracy outline (F-MAP-06)', () => {
  const t = Date.parse('2026-11-25T12:00:00Z');
  const aged = (ms: number, accuracyM: number | null): Fix => ({ lat: 35.9, lon: -75.6, accuracyM, observedAt: new Date(t - ms).toISOString() });

  it('is a closed ring whose points are the reported accuracy in metres from the fix', () => {
    const fc = accuracyRing(aged(1_000, 40), t);
    expect(fc.features).toHaveLength(1);
    const ring = fc.features[0]!.geometry.coordinates[0]!;
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const [lon, lat] of ring) expect(inverse({ lat: 35.9, lon: -75.6 }, { lat: lat!, lon: lon! }).distanceM).toBeCloseTo(40, 3);
  });

  it('scales with the accuracy', () => {
    const r = (m: number) => inverse({ lat: 35.9, lon: -75.6 }, { lat: accuracyRing(aged(0, m), t).features[0]!.geometry.coordinates[0]![0]![1]!, lon: accuracyRing(aged(0, m), t).features[0]!.geometry.coordinates[0]![0]![0]! }).distanceM;
    expect(r(100) / r(10)).toBeCloseTo(10, 4);
  });

  it('is absent when accuracy is not reported, not positive, or the fix is stale or expired', () => {
    expect(accuracyRing(aged(0, null), t).features).toEqual([]);
    expect(accuracyRing(aged(0, 0), t).features).toEqual([]);
    expect(accuracyRing(aged(0, -3), t).features).toEqual([]);
    expect(accuracyRing(aged(0, Number.NaN), t).features).toEqual([]);
    expect(accuracyRing(aged(60_000, 40), t).features).toEqual([]);
    expect(accuracyRing(aged(3_600_000, 40), t).features).toEqual([]);
    expect(accuracyRing(null, t).features).toEqual([]);
  });
});

describe('Mark spot reason on the Chart', () => {
  const t = Date.parse('2026-11-25T12:00:00Z');
  it('is null for a current fix, the spec sentence for none, the D2 reason for an old one', () => {
    expect(spotReason({ lat: 1, lon: 1, accuracyM: 3, observedAt: new Date(t).toISOString() }, t)).toBeNull();
    expect(spotReason(null, t)).toBe('Needs a position fix.');
    expect(spotReason({ lat: 1, lon: 1, accuracyM: 3, observedAt: new Date(t - 95_000).toISOString() }, t)).toBe('Mark spot needs a current fix: the last one is STALE 1m.');
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { activeLeg, fixRefusal, joiningLeg, legFeatures } from '../src/guidanceStrip';
import { planGuidance, startGuidance } from '../src/routeGuidance';

const now = Date.parse('2026-11-25T12:00:00Z');
const fix = (ageMs: number, accuracyM: number | null = 5) => ({ lat: 35.9, lon: -75.6, accuracyM, observedAt: new Date(now - ageMs).toISOString() });
const route = [
  { id: 'a', name: 'A', lat: 35.91, lon: -75.61 },
  { id: 'b', name: 'B', lat: 35.92, lon: -75.62 },
  { id: 'c', name: 'C', lat: 35.93, lon: -75.63 },
];

describe('Route advice review and refusals (F-RTE-03)', () => {
  it('refuses missing, unaccurate, old and imprecise fixes with the reason', () => {
    expect(fixRefusal(null, now)).toBe('A fresh, accurate position fix is required.');
    expect(fixRefusal(fix(1_000, null), now)).toBe('This fix reports no accuracy; advice needs one.');
    expect(fixRefusal(fix(6_000), now)).toContain('old; advice needs one under 5 s');
    expect(fixRefusal(fix(1_000, 40), now)).toContain('±40 m');
    expect(fixRefusal(fix(1_000, 5), now)).toBeNull();
  });

  it('the joining leg is measured from own-ship to point 1 and names the fix it used', () => {
    const j = joiningLeg(fix(2_000), route[0], now);
    expect(j?.distanceM).toBeGreaterThan(1000);
    expect(j?.fixLine).toBe('fix 2s old · ±5 m');
    expect(joiningLeg(null, route[0], now)).toBeNull();
  });
});

describe('the map strip draws the active leg, never more', () => {
  it('starts on the joining leg, then runs point to point', () => {
    const f = fix(500);
    const session = startGuidance(planGuidance(route as never, 'rev', { lat: f.lat, lon: f.lon, accuracyM: 5, measuredAtMs: now - 500 }, now), now);
    expect(activeLeg(session)).toEqual({ from: { lat: 35.9, lon: -75.6 }, to: route[0] });
    expect(activeLeg({ ...session, targetIndex: 2 })).toEqual({ from: route[1], to: route[2] });
    expect(activeLeg({ ...session, targetIndex: 3 })).toBeNull();
    expect(legFeatures(null).features).toEqual([]);
    expect(legFeatures(session).features.map((x) => x.properties?.['kind'])).toEqual(['leg', 'target']);
  });
});

describe('screen wiring', () => {
  const screen = readFileSync(join(__dirname, '../app/route/guidance/[id].tsx'), 'utf8');
  it('back while running asks first; End asks first', () => {
    expect(screen).toContain('usePreventRemove(running && !leaving,');
    expect(screen).toContain('setLeaving(true); repeat();');
    expect(screen.match(/'End advisory session\?'/g)?.length).toBe(2);
  });
  it('shows ADVISORY ONLY above the distance, and STALE on paused figures', () => {
    expect(screen.indexOf('>ADVISORY ONLY</Text>')).toBeLessThan(screen.indexOf('Distance: waiting for next fix'));
    expect(screen).toContain("session?.phase === 'paused' && session.lastFixAtMs > 0 ? `STALE ${formatAge(");
  });
  it('Start stays disabled while the fix is refused', () => {
    expect(screen).toMatch(/label="Start advisory route"[^\n]*refusal !== null/);
  });
});

describe('the review marks a joining leg from an old fix as STALE (rule R5)', () => {
  it('adds STALE past 30 s', () => {
    expect(joiningLeg(fix(45_000), route[0], now)?.fixLine).toBe('fix STALE 45s old · ±5 m');
    expect(joiningLeg(fix(2_000), route[0], now)?.fixLine).toBe('fix 2s old · ±5 m');
  });
});

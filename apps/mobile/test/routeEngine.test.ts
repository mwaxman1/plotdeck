import { describe, expect, it } from 'vitest';
import { direct, inverse, type LatLon } from '../src/geo';
import {
  DEFAULT_ENGINE_POLICY,
  LIVE_EXECUTION,
  planRoute,
  simulate,
  step,
  type EngineInput,
  type EngineState,
  type RouteRevision,
} from '../src/routeEngine';
import type { PositionFix } from '../src/routeGuidance';

const origin: LatLon = { lat: 35, lon: -75 };
const a = direct(origin, 90, 1_000);
const b = direct(a, 0, 1_000);
const revision: RouteRevision = {
  revisionId: 'rev-1',
  points: [
    { id: 'a', name: 'Reef', ...a },
    { id: 'b', name: 'Buoy', ...b },
  ],
};
const fix = (p: LatLon, measuredAtMs: number, accuracyM = 5): PositionFix => ({ lat: p.lat, lon: p.lon, measuredAtMs, accuracyM });
const fixIn = (p: LatLon, t: number, acc = 5): EngineInput => ({ kind: 'fix', revisionId: 'rev-1', fix: fix(p, t, acc) });
const planned = () => planRoute(revision, fix(origin, 1_000), true, 1_000);
const running = () => step(planned(), { kind: 'start' }, 1_100);
const last = (s: EngineState) => s.journal[s.journal.length - 1]!;

/** Walk the joining leg at 10 m/s, one fix per second, until the arrival fixes are counted. */
function arriveAtA(s: EngineState, t0: number): { s: EngineState; t: number } {
  let t = t0;
  for (let d = 10; d < 1_000; d += 10) { t += 1_000; s = step(s, fixIn(direct(origin, 90, d), t), t); }
  for (let i = 0; i < 3; i++) { t += 1_000; s = step(s, fixIn(a, t), t); }
  return { s, t };
}

describe('route engine is simulator-only', () => {
  it('reports live execution unavailable because every capability is unqualified', () => {
    expect(LIVE_EXECUTION.available).toBe(false);
    expect(LIVE_EXECUTION.status).toBe('simulator-only, live execution unavailable');
    expect(LIVE_EXECUTION.unqualified).toEqual(['transport', 'observeProp', 'safeOff', 'release', 'takeover', 'sensing', 'interruptionOutcome', 'independentExpiry']);
    expect(planned().mode).toBe('simulator-only');
    expect(planned().journal[0]!.detail).toContain('live execution unavailable');
  });

  it('the revision is fixed and immutable once planned', () => {
    const s = planned();
    expect(Object.isFrozen(s.revision) && Object.isFrozen(s.revision.points) && Object.isFrozen(s.revision.points[0])).toBe(true);
    const editable = { revisionId: 'rev-1', points: [...revision.points] };
    const fromEditable = planRoute(editable, fix(origin, 1_000), true, 1_000);
    editable.points.push({ id: 'x', name: 'Edited later', lat: 36, lon: -75 });
    expect(fromEditable.revision.points).toHaveLength(2);
  });

  it('requires a reviewed joining leg and never starts itself', () => {
    expect(() => planRoute(revision, fix(origin, 1_000), false, 1_000)).toThrow(/reviewed/);
    const s = planned();
    expect(s.phase).toBe('planned');
    expect(step(s, fixIn(a, 1_500), 1_500).phase).toBe('planned');
  });

  it('bounds segment length, including the joining leg', () => {
    expect(() => planRoute(revision, fix(direct(origin, 270, 5_000), 1_000), true, 1_000)).toThrow(/bound/);
  });

  it('refuses adjacent waypoints too close to distinguish', () => {
    const close = { revisionId: 'r', points: [revision.points[0]!, { id: 'c', name: 'Near', ...direct(a, 0, 60) }] };
    expect(() => planRoute(close, fix(origin, 1_000), true, 1_000)).toThrow(/too close/);
    const spaced = { revisionId: 'r', points: [revision.points[0]!, { id: 'c', name: 'Near', ...direct(a, 0, 71) }] };
    expect(() => planRoute(spaced, fix(origin, 1_000), true, 1_000)).not.toThrow();
  });
});

describe('route engine geodesy', () => {
  it("distance to target matches Vincenty's Flinders Peak → Buninyong value", () => {
    const dms = (d: number, m: number, s: number) => Math.sign(d) * (Math.abs(d) + m / 60 + s / 3600);
    const flinders = { lat: dms(-37, 57, 3.7203), lon: dms(144, 25, 29.5244) };
    const buninyong = { lat: dms(-37, 39, 10.1561), lon: dms(143, 55, 35.3839) };
    const rev = { revisionId: 'rev-1', points: [{ id: 'f', name: 'Flinders', ...flinders }, { id: 'b', name: 'Buninyong', ...buninyong }] };
    const policy = { ...DEFAULT_ENGINE_POLICY, maxSegmentM: 60_000, offTrackM: 1_000 };
    let s = step(planRoute(rev, fix(direct(flinders, 126.87, 100), 1_000), true, 1_000, policy), { kind: 'start' }, 1_100);
    for (let t = 2_000, d = 90; s.targetIndex === 0; d = Math.max(0, d - 10), t += 1_000) s = step(s, fixIn(direct(flinders, 126.87, d), t), t);
    s = step(s, fixIn(flinders, 20_000), 20_000);
    expect(last(s).advice!.distanceToTargetM).toBeCloseTo(54972.271, 2);
  });

  it('signed cross-track equals a known perpendicular offset', () => {
    const along = direct(origin, 90, 500);
    const right = direct(along, 180, 50);
    const left = direct(along, 0, 50);
    let s = step(running(), fixIn(right, 60_000), 60_000);
    expect(last(s).advice!.crossTrackM).toBeCloseTo(50, 0);
    expect(last(s).advice!.alongTrackM).toBeCloseTo(500, 0);
    s = step(s, fixIn(left, 70_000), 70_000);
    expect(last(s).advice!.crossTrackM).toBeCloseTo(-50, 0);
  });

  it('excessive cross-track pauses the run', () => {
    const s = step(running(), fixIn(direct(direct(origin, 90, 500), 180, 150), 60_000), 60_000);
    expect(s.phase).toBe('paused');
    expect(last(s).detail).toBe('Excessive cross-track error');
  });
});

describe('route engine arrival, GNSS rules and supervision', () => {
  it('arrival needs three consecutive in-radius fixes', () => {
    let s = running();
    let t = 1_000;
    for (let d = 10; d <= 960; d += 10) { t += 1_000; s = step(s, fixIn(direct(origin, 90, d), t), t); }
    expect(s.arrivalCount).toBe(0);
    for (const d of [970, 980]) { t += 1_000; s = step(s, fixIn(direct(origin, 90, d), t), t); }
    expect(s.targetIndex).toBe(0);
    expect(s.arrivalCount).toBe(2);
    t += 1_000;
    s = step(s, fixIn(direct(origin, 90, 990), t), t);
    expect(last(s).decision).toBe('arrived');
    expect(s.targetIndex).toBe(1);
  });

  it('a fix whose uncertainty is not under half the radius does not count toward arrival', () => {
    let s = running();
    for (let d = 10, t = 2_000; d <= 1_000; d += 10, t += 1_000) s = step(s, fixIn(direct(origin, 90, d), t, 20), t);
    expect(s.phase).toBe('running');
    expect(s.targetIndex).toBe(0);
    expect(s.arrivalCount).toBe(0);
  });

  it('a stale fix pauses the run', () => {
    const s = step(running(), fixIn(direct(origin, 90, 10), 2_000), 4_001);
    expect(s.phase).toBe('paused');
    expect(last(s).detail).toBe('Position is stale');
  });

  it('a jumping fix pauses the run and never advances a waypoint', () => {
    const s = step(running(), fixIn(a, 2_000), 2_000);
    expect(s.phase).toBe('paused');
    expect(last(s).detail).toMatch(/jumped/);
    expect(s.targetIndex).toBe(0);
  });

  it('out-of-order fixes pause the run', () => {
    let s = step(running(), fixIn(direct(origin, 90, 10), 2_000), 2_000);
    s = step(s, fixIn(direct(origin, 90, 20), 1_500), 2_100);
    expect(s.phase).toBe('paused');
  });

  it('does not auto-resume: good fixes after a pause are journaled and ignored', () => {
    let s = step(running(), { kind: 'pause', reason: 'operator' }, 1_500);
    for (let t = 2_000; t <= 6_000; t += 1_000) s = step(s, fixIn(direct(origin, 90, (t - 1_000) / 100), t), t);
    expect(s.phase).toBe('paused');
    expect(s.journal.filter((e) => e.decision === 'ignored-while-paused')).toHaveLength(5);
    s = step(s, { kind: 'resume', revisionId: 'rev-1', fix: fix(direct(origin, 90, 60), 7_000) }, 7_000);
    expect(s.phase).toBe('running');
  });

  it('resume is refused with a stale fix', () => {
    let s = step(running(), { kind: 'pause', reason: 'operator' }, 1_500);
    s = step(s, { kind: 'resume', revisionId: 'rev-1', fix: fix(origin, 2_000) }, 9_000);
    expect(s.phase).toBe('paused');
    expect(last(s).decision).toBe('rejected');
  });

  it('a revision conflict pauses the run and is journaled', () => {
    const s = step(running(), { kind: 'fix', revisionId: 'rev-2', fix: fix(direct(origin, 90, 10), 2_000) }, 2_000);
    expect(s.phase).toBe('paused');
    expect(last(s).decision).toBe('revision-conflict');
    expect(step(s, { kind: 'resume', revisionId: 'rev-2', fix: fix(direct(origin, 90, 10), 2_500) }, 2_500).phase).toBe('paused');
  });

  it('skip needs a paused run, a reason and a nonfinal target', () => {
    let s = running();
    expect(last(step(s, { kind: 'skip', revisionId: 'rev-1', reason: 'shoal' }, 1_200)).decision).toBe('rejected');
    s = step(s, { kind: 'pause', reason: 'operator' }, 1_200);
    expect(last(step(s, { kind: 'skip', revisionId: 'rev-1', reason: ' ' }, 1_300)).decision).toBe('rejected');
    s = step(s, { kind: 'skip', revisionId: 'rev-1', reason: 'shoal' }, 1_300);
    expect(s.targetIndex).toBe(1);
    expect(last(step(s, { kind: 'skip', revisionId: 'rev-1', reason: 'again' }, 1_400)).decision).toBe('rejected');
  });

  it('completes at the final waypoint with a simulated pause/off and ignores later input', () => {
    let { s, t } = arriveAtA(running(), 1_000);
    expect(s.targetIndex).toBe(1);
    for (let d = 10; d < 1_000; d += 10) { t += 1_000; s = step(s, fixIn(direct(a, 0, d), t), t); }
    expect(s.phase).toBe('completed');
    expect(last(s).decision).toBe('completed');
    expect(last(s).detail).toContain('simulated pause/off');
    expect(step(s, fixIn(b, t + 1_000), t + 1_000).phase).toBe('completed');
  });
});

describe('deterministic simulation harness', () => {
  const inputs: { atMs: number; input: EngineInput }[] = [{ atMs: 1_100, input: { kind: 'start' } }];
  for (let d = 10, t = 2_000; d <= 1_000; d += 10, t += 1_000) inputs.push({ atMs: t, input: fixIn(direct(origin, 90, d), t) });
  inputs.push({ atMs: 150_000, input: fixIn(b, 150_000) });

  it('the same inputs always produce the same journal', () => {
    const one = simulate(revision, fix(origin, 1_000), 1_000, inputs);
    const two = simulate(revision, fix(origin, 1_000), 1_000, inputs);
    expect(two).toEqual(one);
    expect(one.targetIndex).toBe(1);
    expect(one.phase).toBe('paused'); // the final jump to b pauses rather than skipping ahead
  });

  it('journals every decision with its input', () => {
    const s = simulate(revision, fix(origin, 1_000), 1_000, inputs);
    expect(s.journal).toHaveLength(inputs.length + 1);
    s.journal.slice(1).forEach((entry, i) => expect(entry.input).toBe(inputs[i]!.input));
  });

  it('distance math agrees with the geodesic inverse', () => {
    expect(inverse(origin, a).distanceM).toBeCloseTo(1_000, 6);
  });
});

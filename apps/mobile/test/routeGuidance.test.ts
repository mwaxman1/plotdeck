import { describe, expect, it } from 'vitest';
import {
  fixProblem,
  observeGuidance,
  pauseGuidance,
  planGuidance,
  resumeGuidance,
  skipWaypoint,
  startGuidance,
  type PositionFix,
} from '../src/routeGuidance';
import type { Points } from '../src/routeDraft';

const route: Points = [
  { id: 'a', name: 'Inlet', lat: 35, lon: -75 },
  { id: 'b', name: 'Reef', lat: 35, lon: -74.99 },
  { id: 'c', name: 'Return', lat: 35.01, lon: -74.99 },
];
const fix = (lat: number, lon: number, measuredAtMs: number, accuracyM = 5): PositionFix =>
  ({ lat, lon, measuredAtMs, accuracyM });
const initial = () => planGuidance(route, 'revision-1', fix(35, -75.001, 1_000), 1_100);

describe('advisory route guidance', () => {
  it('requires a saved, valid multi-waypoint snapshot and a qualified joining fix', () => {
    expect(() => planGuidance(route.slice(0, 1), 'r', fix(35, -75, 1_000), 1_100)).toThrow();
    expect(() => planGuidance(route, '', fix(35, -75, 1_000), 1_100)).toThrow();
    expect(() => planGuidance(route, 'r', fix(35, -75, 1_000, 50), 1_100)).toThrow();
    const session = initial();
    expect(session.phase).toBe('planned');
    expect(Object.isFrozen(session.route)).toBe(true);
    expect(session.events[0]?.detail).toContain('explicit start');
    expect(() => startGuidance(session, 10_000)).toThrow('no longer fresh');
  });

  it('requires two distinct arrival fixes and advances only one waypoint at a time', () => {
    let session = startGuidance(initial(), 1_200);
    session = observeGuidance(session, fix(35, -75, 2_000), 2_100);
    expect(session.targetIndex).toBe(0);
    expect(session.consecutiveArrivalFixes).toBe(1);
    session = observeGuidance(session, fix(35, -75, 3_000), 3_100);
    expect(session.targetIndex).toBe(1);
    expect(session.consecutiveArrivalFixes).toBe(0);
    session = observeGuidance(session, fix(35, -74.99, 4_000), 4_100);
    session = observeGuidance(session, fix(35, -74.99, 5_000), 5_100);
    expect(session.targetIndex).toBe(2);
    session = observeGuidance(session, fix(35.01, -74.99, 6_000), 6_100);
    session = observeGuidance(session, fix(35.01, -74.99, 7_000), 7_100);
    expect(session.phase).toBe('completed');
    expect(session.events.at(-1)?.kind).toBe('completed');
  });

  it('pauses on stale or out-of-order fixes and never auto-resumes', () => {
    let session = startGuidance(initial(), 1_200);
    session = observeGuidance(session, fix(35, -75, 2_000), 8_000);
    expect(session.phase).toBe('paused');
    expect(session.events.at(-1)?.detail).toContain('stale');
    expect(observeGuidance(session, fix(35, -75, 9_000), 9_100)).toBe(session);
    expect(() => resumeGuidance(session, fix(35, -75, 1_000), 9_100)).toThrow();
    session = resumeGuidance(session, fix(35, -75, 9_000), 9_100);
    expect(session.phase).toBe('running');
    session = observeGuidance(session, fix(35, -75, 9_000), 9_200);
    expect(session.phase).toBe('paused');
    expect(session.events.at(-1)?.detail).toContain('out of order');
  });

  it('reports cross-track deviation without attempting propulsion', () => {
    let session = startGuidance(initial(), 1_200);
    session = observeGuidance(session, fix(35, -75, 2_000), 2_100);
    session = observeGuidance(session, fix(35, -75, 3_000), 3_100);
    session = observeGuidance(session, fix(35.003, -74.995, 4_000), 4_100);
    expect(session.advice?.offTrack).toBe(true);
    expect(Math.abs(session.advice?.crossTrackM ?? 0)).toBeGreaterThan(100);
    expect(session.phase).toBe('running');
    expect(Object.keys(session)).not.toContain('command');
  });

  it('requires pause and a reason to skip, then explicit resume', () => {
    let session = startGuidance(initial(), 1_200);
    expect(() => skipWaypoint(session, 2_000, 'Operator choice')).toThrow();
    session = pauseGuidance(session, 2_000, 'Review route');
    expect(() => skipWaypoint(session, 2_100, '')).toThrow();
    session = skipWaypoint(session, 2_100, 'Operator chose next waypoint');
    expect(session.targetIndex).toBe(1);
    expect(session.phase).toBe('paused');
    session = resumeGuidance(session, fix(35, -75, 3_000), 3_100);
    expect(session.phase).toBe('running');
  });

  it('rejects bad coordinate, accuracy, clock and policy inputs', () => {
    const policy = initial().policy;
    expect(fixProblem(fix(91, -75, 1_000), 1_100, policy)).toContain('Invalid');
    expect(fixProblem(fix(35, -75, 1_000, 30), 1_100, policy)).toContain('accuracy');
    expect(fixProblem(fix(35, -75, 5_000), 1_100, policy)).toContain('future');
    expect(() => planGuidance(route, 'r', fix(35, -75, 1_000), 1_100, { ...policy, arrivalRadiusM: 0 })).toThrow();
  });
});


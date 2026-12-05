import { inverse, isValidLatLon, type LatLon } from './geo';
import { validateRoute, type Points, type RoutePoint } from './routeDraft';

/** Pure, advisory-only route progress. This module has no transport or motor dependency. */
export interface PositionFix extends LatLon {
  readonly measuredAtMs: number;
  readonly accuracyM: number;
}

export interface GuidancePolicy {
  readonly maxFixAgeMs: number;
  readonly maxAccuracyM: number;
  readonly arrivalRadiusM: number;
  readonly offTrackM: number;
}

export const DEFAULT_GUIDANCE_POLICY: GuidancePolicy = Object.freeze({
  maxFixAgeMs: 5_000,
  maxAccuracyM: 25,
  arrivalRadiusM: 35,
  offTrackM: 100,
});

export type GuidancePhase = 'planned' | 'running' | 'paused' | 'completed';
export type GuidanceEventKind = 'planned' | 'started' | 'fix-rejected' | 'paused' | 'resumed' | 'arrived' | 'skipped' | 'completed';

export interface GuidanceEvent {
  readonly atMs: number;
  readonly kind: GuidanceEventKind;
  readonly detail: string;
}

export interface LegAdvice {
  readonly targetIndex: number;
  readonly distanceToTargetM: number;
  /** Signed cross-track error on a local great-circle approximation. Advisory only. */
  readonly crossTrackM: number;
  readonly alongTrackM: number;
  readonly offTrack: boolean;
  readonly bearingToTargetDeg: number | null;
}

export interface GuidanceSession {
  readonly revisionId: string;
  readonly route: Points;
  readonly joinOrigin: LatLon;
  readonly policy: GuidancePolicy;
  readonly phase: GuidancePhase;
  /** Zero-based next target. The joining leg targets the first waypoint. */
  readonly targetIndex: number;
  readonly consecutiveArrivalFixes: number;
  readonly lastFixAtMs: number;
  readonly advice: LegAdvice | null;
  readonly events: readonly GuidanceEvent[];
  readonly droppedEventCount: number;
}

const EARTH_RADIUS_M = 6_371_008.8;
const DEG_TO_RAD = Math.PI / 180;
const MAX_EVENTS = 256;

function finitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function validPolicy(policy: GuidancePolicy): boolean {
  return finitePositive(policy.maxFixAgeMs) && finitePositive(policy.maxAccuracyM) &&
    finitePositive(policy.arrivalRadiusM) && finitePositive(policy.offTrackM);
}

export function fixProblem(fix: PositionFix, nowMs: number, policy: GuidancePolicy): string | null {
  if (!isValidLatLon(fix) || !Number.isFinite(fix.measuredAtMs) ||
      !Number.isFinite(fix.accuracyM) || fix.accuracyM < 0 || !Number.isFinite(nowMs)) {
    return 'Invalid position or clock';
  }
  if (fix.measuredAtMs > nowMs + 2_000) return 'Position clock is in the future';
  if (nowMs - fix.measuredAtMs > policy.maxFixAgeMs) return 'Position is stale';
  if (fix.accuracyM > policy.maxAccuracyM) return 'Position accuracy is insufficient';
  return null;
}

function record(session: GuidanceSession, atMs: number, kind: GuidanceEventKind, detail: string): Pick<GuidanceSession, 'events' | 'droppedEventCount'> {
  const all = [...session.events, { atMs, kind, detail }];
  const removed = Math.max(0, all.length - MAX_EVENTS);
  return { events: all.slice(removed), droppedEventCount: session.droppedEventCount + removed };
}

export function planGuidance(
  route: Points,
  revisionId: string,
  joinFix: PositionFix,
  nowMs: number,
  policy: GuidancePolicy = DEFAULT_GUIDANCE_POLICY,
): GuidanceSession {
  if (route.length < 2 || validateRoute(route).length > 0) throw new Error('Guidance requires a valid route with at least two waypoints');
  if (revisionId.trim() === '') throw new Error('A saved route revision is required');
  if (!validPolicy(policy)) throw new Error('Invalid guidance policy');
  const issue = fixProblem(joinFix, nowMs, policy);
  if (issue !== null) throw new Error(`Cannot plan a joining leg: ${issue}`);
  const snapshot = Object.freeze(route.map((point) => Object.freeze({ ...point }))) as Points;
  const copyPolicy = Object.freeze({ ...policy });
  return {
    revisionId,
    route: snapshot,
    joinOrigin: Object.freeze({ lat: joinFix.lat, lon: joinFix.lon }),
    policy: copyPolicy,
    phase: 'planned',
    targetIndex: 0,
    consecutiveArrivalFixes: 0,
    lastFixAtMs: joinFix.measuredAtMs,
    advice: null,
    events: [{ atMs: nowMs, kind: 'planned', detail: 'Joining leg requires explicit start' }],
    droppedEventCount: 0,
  };
}

export function startGuidance(session: GuidanceSession, nowMs: number): GuidanceSession {
  if (session.phase !== 'planned') return session;
  if (!Number.isFinite(nowMs) || nowMs - session.lastFixAtMs > session.policy.maxFixAgeMs ||
      nowMs < session.lastFixAtMs - 2_000) {
    throw new Error('Joining position is no longer fresh; plan again');
  }
  return { ...session, phase: 'running', ...record(session, nowMs, 'started', 'Advisory guidance only; no motor command') };
}

export function legAdvice(from: LatLon, target: RoutePoint, fix: PositionFix, targetIndex: number, policy: GuidancePolicy): LegAdvice {
  const leg = inverse(from, target);
  const fixFromStart = inverse(from, fix);
  const toTarget = inverse(fix, target);
  if (leg.bearingDeg === null || fixFromStart.bearingDeg === null) {
    return {
      targetIndex,
      distanceToTargetM: toTarget.distanceM,
      crossTrackM: 0,
      alongTrackM: 0,
      offTrack: false,
      bearingToTargetDeg: toTarget.bearingDeg,
    };
  }
  const angularDistance = fixFromStart.distanceM / EARTH_RADIUS_M;
  const bearingDelta = (fixFromStart.bearingDeg - leg.bearingDeg) * DEG_TO_RAD;
  const crossTrackM = Math.asin(Math.max(-1, Math.min(1, Math.sin(angularDistance) * Math.sin(bearingDelta)))) * EARTH_RADIUS_M;
  const alongTrackM = Math.atan2(Math.sin(angularDistance) * Math.cos(bearingDelta), Math.cos(angularDistance)) * EARTH_RADIUS_M;
  return {
    targetIndex,
    distanceToTargetM: toTarget.distanceM,
    crossTrackM,
    alongTrackM,
    offTrack: Math.abs(crossTrackM) > policy.offTrackM,
    bearingToTargetDeg: toTarget.bearingDeg,
  };
}

/** Invalid, stale, inaccurate or out-of-order fixes pause guidance and never auto-resume. */
export function observeGuidance(session: GuidanceSession, fix: PositionFix, nowMs: number): GuidanceSession {
  if (session.phase !== 'running') return session;
  const problem = fixProblem(fix, nowMs, session.policy) ??
    (fix.measuredAtMs <= session.lastFixAtMs ? 'Position is out of order' : null);
  if (problem !== null) {
    return {
      ...session,
      phase: 'paused',
      advice: null,
      consecutiveArrivalFixes: 0,
      ...record(session, nowMs, 'fix-rejected', problem),
    };
  }
  const target = session.route[session.targetIndex];
  if (target === undefined) throw new Error('Guidance target is missing');
  const from = session.targetIndex === 0 ? session.joinOrigin : session.route[session.targetIndex - 1]!;
  const advice = legAdvice(from, target, fix, session.targetIndex, session.policy);
  // Two distinct in-order fixes are needed; one GPS jump cannot advance a waypoint.
  const arrivalFixes = advice.distanceToTargetM <= session.policy.arrivalRadiusM
    ? session.consecutiveArrivalFixes + 1 : 0;
  const current = { ...session, advice, lastFixAtMs: fix.measuredAtMs, consecutiveArrivalFixes: arrivalFixes };
  if (arrivalFixes < 2) return current;
  const arrived = { ...current, ...record(current, nowMs, 'arrived', `Waypoint ${session.targetIndex + 1}: ${target.name}`), consecutiveArrivalFixes: 0 };
  if (session.targetIndex === session.route.length - 1) {
    return { ...arrived, phase: 'completed', advice: null, ...record(arrived, nowMs, 'completed', 'Final waypoint reached; no motor action') };
  }
  return { ...arrived, targetIndex: session.targetIndex + 1, advice: null };
}

export function pauseGuidance(session: GuidanceSession, nowMs: number, reason: string): GuidanceSession {
  if (session.phase !== 'running') return session;
  return { ...session, phase: 'paused', advice: null, consecutiveArrivalFixes: 0, ...record(session, nowMs, 'paused', reason) };
}

/** Requires a fresh fix and explicit user action; there is no automatic resume. */
export function resumeGuidance(session: GuidanceSession, fix: PositionFix, nowMs: number): GuidanceSession {
  if (session.phase !== 'paused') return session;
  const problem = fixProblem(fix, nowMs, session.policy) ??
    (fix.measuredAtMs <= session.lastFixAtMs ? 'Position is out of order' : null);
  if (problem !== null) throw new Error(`Cannot resume: ${problem}`);
  return {
    ...session,
    phase: 'running',
    lastFixAtMs: fix.measuredAtMs,
    advice: null,
    consecutiveArrivalFixes: 0,
    ...record(session, nowMs, 'resumed', 'Explicit advisory resume'),
  };
}

/** Skip is an explicit planning action, never triggered by a GPS fix. */
export function skipWaypoint(session: GuidanceSession, nowMs: number, reason: string): GuidanceSession {
  if (session.phase !== 'paused' || session.targetIndex >= session.route.length - 1 || reason.trim() === '') {
    throw new Error('Pause guidance and provide a reason before skipping a nonfinal waypoint');
  }
  return {
    ...session,
    targetIndex: session.targetIndex + 1,
    advice: null,
    consecutiveArrivalFixes: 0,
    ...record(session, nowMs, 'skipped', reason),
  };
}


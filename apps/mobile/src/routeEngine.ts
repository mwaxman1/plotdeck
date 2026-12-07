import { inverse, type LatLon } from './geo';
import { ARBITER_PROFILE } from './motor/arbiter';
import { validateRoute, type Points } from './routeDraft';
import { fixProblem, legAdvice, type GuidancePolicy, type LegAdvice, type PositionFix } from './routeGuidance';

/**
 * Deterministic supervised route engine (03 §6), SIMULATOR ONLY. It is a pure reducer over
 * recorded or synthetic inputs: no clock, no timer, no transport, no command path. Live
 * execution depends on capabilities that are all unqualified, so it is unavailable.
 */
const missing = Object.entries(ARBITER_PROFILE.capabilities).filter(([, q]) => q !== 'qualified').map(([name]) => name);

export const LIVE_EXECUTION = Object.freeze({
  available: ARBITER_PROFILE.transport === 'qualified' && missing.length === 0,
  status: 'simulator-only, live execution unavailable',
  unqualified: Object.freeze(ARBITER_PROFILE.transport === 'qualified' ? missing : ['transport', ...missing]),
});

export interface EnginePolicy extends GuidancePolicy {
  /** Consecutive in-radius fixes needed to count an arrival (03 §6 proposal: three). */
  readonly arrivalFixes: number;
  /** Faster implied movement between accepted fixes is a GNSS jump. */
  readonly maxSpeedMps: number;
  /** Longest permitted segment, including the joining leg. */
  readonly maxSegmentM: number;
}

/** 03 §6 initial proposal: three fixes, age at most two seconds, accuracy under half the radius. */
export const DEFAULT_ENGINE_POLICY: EnginePolicy = Object.freeze({
  maxFixAgeMs: 2_000,
  maxAccuracyM: 25,
  arrivalRadiusM: 35,
  offTrackM: 100,
  arrivalFixes: 3,
  maxSpeedMps: 15,
  maxSegmentM: 5_000,
});

export interface RouteRevision {
  readonly revisionId: string;
  readonly points: Points;
}

export type EngineInput =
  | { readonly kind: 'start' }
  | { readonly kind: 'fix'; readonly revisionId: string; readonly fix: PositionFix }
  | { readonly kind: 'pause'; readonly reason: string }
  | { readonly kind: 'resume'; readonly revisionId: string; readonly fix: PositionFix }
  | { readonly kind: 'skip'; readonly revisionId: string; readonly reason: string };

export type Decision =
  | 'planned' | 'started' | 'tracking' | 'arrival-fix' | 'arrived' | 'completed'
  | 'paused' | 'ignored-while-paused' | 'resumed' | 'skipped' | 'revision-conflict' | 'rejected';

export interface JournalEntry {
  readonly atMs: number;
  readonly input: EngineInput | null;
  readonly decision: Decision;
  readonly detail: string;
  readonly targetIndex: number;
  readonly advice: LegAdvice | null;
}

export type EnginePhase = 'planned' | 'running' | 'paused' | 'completed';

export interface EngineState {
  readonly mode: 'simulator-only';
  readonly revision: RouteRevision;
  readonly joinOrigin: LatLon;
  readonly policy: EnginePolicy;
  readonly phase: EnginePhase;
  readonly targetIndex: number;
  readonly arrivalCount: number;
  readonly lastFix: PositionFix;
  // ponytail: unbounded journal; a simulated run is finite. Cap it before any long live use.
  readonly journal: readonly JournalEntry[];
}

/** Refuses anything the reviewer could not have checked: unreviewed join, long or ambiguous segments. */
export function planRoute(
  revision: RouteRevision,
  joinFix: PositionFix,
  joinReviewed: boolean,
  nowMs: number,
  policy: EnginePolicy = DEFAULT_ENGINE_POLICY,
): EngineState {
  const { points, revisionId } = revision;
  if (revisionId.trim() === '') throw new Error('A saved route revision is required');
  if (points.length < 2 || validateRoute(points).length > 0) throw new Error('Route must be a valid revision with at least two waypoints');
  if (!(policy.arrivalFixes >= 1 && policy.maxSpeedMps > 0 && policy.maxSegmentM > 0)) throw new Error('Invalid engine policy');
  const issue = fixProblem(joinFix, nowMs, policy);
  if (issue !== null) throw new Error(`Cannot plan a joining leg: ${issue}`);
  if (!joinReviewed) throw new Error('The joining leg must be reviewed; the engine never starts at the nearest point');
  const legs = [joinFix, ...points];
  for (let i = 1; i < legs.length; i++) {
    const d = inverse(legs[i - 1]!, legs[i]!).distanceM;
    if (d > policy.maxSegmentM) throw new Error(`Segment ${i} is ${Math.round(d)} m, over the ${policy.maxSegmentM} m bound`);
    // Overlapping arrival circles cannot be told apart: require wider spacing.
    if (i >= 2 && d < 2 * policy.arrivalRadiusM) throw new Error(`Waypoints ${i - 1} and ${i} are too close to distinguish; widen spacing`);
  }
  const frozen: RouteRevision = Object.freeze({ revisionId, points: Object.freeze(points.map((p) => Object.freeze({ ...p }))) });
  return {
    mode: 'simulator-only',
    revision: frozen,
    joinOrigin: Object.freeze({ lat: joinFix.lat, lon: joinFix.lon }),
    policy: Object.freeze({ ...policy }),
    phase: 'planned',
    targetIndex: 0,
    arrivalCount: 0,
    lastFix: joinFix,
    journal: [{ atMs: nowMs, input: null, decision: 'planned', detail: `Reviewed joining leg; ${LIVE_EXECUTION.status}`, targetIndex: 0, advice: null }],
  };
}

function log(s: EngineState, atMs: number, input: EngineInput, decision: Decision, detail: string, advice: LegAdvice | null = null, next: Partial<EngineState> = {}): EngineState {
  const merged = { ...s, ...next };
  return { ...merged, journal: [...s.journal, { atMs, input, decision, detail, targetIndex: merged.targetIndex, advice }] };
}

/** Freshness, accuracy, order and implied-speed checks against the last accepted fix. */
function gnssProblem(s: EngineState, fix: PositionFix, nowMs: number): string | null {
  const basic = fixProblem(fix, nowMs, s.policy);
  if (basic !== null) return basic;
  if (fix.measuredAtMs <= s.lastFix.measuredAtMs) return 'Position is out of order';
  const speed = inverse(s.lastFix, fix).distanceM / ((fix.measuredAtMs - s.lastFix.measuredAtMs) / 1000);
  if (speed > s.policy.maxSpeedMps) return `Position jumped (${Math.round(speed)} m/s implied)`;
  return null;
}

/** One deterministic decision. Never throws on input; every input is journaled with its outcome. */
export function step(s: EngineState, input: EngineInput, nowMs: number): EngineState {
  if ('revisionId' in input && input.revisionId !== s.revision.revisionId) {
    return log(s, nowMs, input, 'revision-conflict', `Input for ${input.revisionId}, engine holds ${s.revision.revisionId}`, null,
      s.phase === 'running' ? { phase: 'paused', arrivalCount: 0 } : {});
  }
  switch (input.kind) {
    case 'start': {
      if (s.phase !== 'planned') return log(s, nowMs, input, 'rejected', `Cannot start from ${s.phase}`);
      if (fixProblem(s.lastFix, nowMs, s.policy) !== null) return log(s, nowMs, input, 'rejected', 'Joining position is no longer fresh; plan again');
      return log(s, nowMs, input, 'started', 'Simulated run started', null, { phase: 'running' });
    }
    case 'pause':
      if (s.phase !== 'running') return log(s, nowMs, input, 'rejected', `Cannot pause from ${s.phase}`);
      return log(s, nowMs, input, 'paused', input.reason, null, { phase: 'paused', arrivalCount: 0 });
    case 'resume': {
      if (s.phase !== 'paused') return log(s, nowMs, input, 'rejected', `Cannot resume from ${s.phase}`);
      const problem = gnssProblem(s, input.fix, nowMs);
      if (problem !== null) return log(s, nowMs, input, 'rejected', `Cannot resume: ${problem}`);
      return log(s, nowMs, input, 'resumed', 'Explicit resume', null, { phase: 'running', lastFix: input.fix, arrivalCount: 0 });
    }
    case 'skip':
      if (s.phase !== 'paused' || s.targetIndex >= s.revision.points.length - 1 || input.reason.trim() === '') {
        return log(s, nowMs, input, 'rejected', 'Skip needs a paused run, a nonfinal target and a reason');
      }
      return log(s, nowMs, input, 'skipped', input.reason, null, { targetIndex: s.targetIndex + 1, arrivalCount: 0 });
    case 'fix': {
      if (s.phase === 'paused') return log(s, nowMs, input, 'ignored-while-paused', 'No automatic resume');
      if (s.phase !== 'running') return log(s, nowMs, input, 'rejected', `Not running (${s.phase})`);
      const problem = gnssProblem(s, input.fix, nowMs);
      if (problem !== null) return log(s, nowMs, input, 'paused', problem, null, { phase: 'paused', arrivalCount: 0 });
      const points = s.revision.points;
      const target = points[s.targetIndex]!;
      const from = s.targetIndex === 0 ? s.joinOrigin : points[s.targetIndex - 1]!;
      const advice = legAdvice(from, target, input.fix, s.targetIndex, s.policy);
      if (advice.offTrack) {
        return log(s, nowMs, input, 'paused', 'Excessive cross-track error', advice, { phase: 'paused', arrivalCount: 0, lastFix: input.fix });
      }
      const inRadius = advice.distanceToTargetM <= s.policy.arrivalRadiusM && input.fix.accuracyM < s.policy.arrivalRadiusM / 2;
      const count = inRadius ? s.arrivalCount + 1 : 0;
      if (count < s.policy.arrivalFixes) {
        return log(s, nowMs, input, inRadius ? 'arrival-fix' : 'tracking', `${count}/${s.policy.arrivalFixes} arrival fixes`, advice,
          { arrivalCount: count, lastFix: input.fix });
      }
      if (s.targetIndex === points.length - 1) {
        return log(s, nowMs, input, 'completed', `Arrived at final waypoint ${target.name}; simulated pause/off`, advice,
          { phase: 'completed', arrivalCount: 0, lastFix: input.fix });
      }
      return log(s, nowMs, input, 'arrived', `Arrived at ${target.name}`, advice,
        { targetIndex: s.targetIndex + 1, arrivalCount: 0, lastFix: input.fix });
    }
  }
}

/** Reproducible run: the same revision, join and timed inputs always yield the same journal. */
export function simulate(
  revision: RouteRevision,
  joinFix: PositionFix,
  planAtMs: number,
  inputs: readonly { readonly atMs: number; readonly input: EngineInput }[],
  policy: EnginePolicy = DEFAULT_ENGINE_POLICY,
): EngineState {
  return inputs.reduce((s, { atMs, input }) => step(s, input, atMs), planRoute(revision, joinFix, true, planAtMs, policy));
}

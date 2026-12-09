import { inverse, isValidLatLon, type LatLon } from './geo';

export const MAX_ROUTE_POINTS = 100;
const MAX_HISTORY = 100;

export interface RoutePoint extends LatLon {
  /** stable key for list reordering; not a database identity */
  readonly id: string;
  readonly name: string;
}

export type Points = readonly RoutePoint[];

/** Editing session over a route's ordered points. Every edit is undoable. */
export interface Draft {
  readonly past: readonly Points[];
  readonly present: Points;
  readonly future: readonly Points[];
}

export const startDraft = (points: Points): Draft => ({ past: [], present: points, future: [] });

/**
 * Re-sync a screen's working draft with the stored one when the screen regains focus.
 * The working copy and its undo history survive only if it is for the same route and still
 * matches storage; otherwise another screen changed the draft, and editing the stale copy
 * (or redoing its history) would overwrite that work.
 */
export function resync(current: Draft | null, sameRoute: boolean, stored: Points): Draft {
  return current !== null && sameRoute && JSON.stringify(current.present) === JSON.stringify(stored)
    ? current
    : startDraft(stored);
}

export function edit(d: Draft, next: Points): Draft {
  if (next === d.present) return d;
  return { past: [...d.past, d.present].slice(-MAX_HISTORY), present: next, future: [] };
}

export function undo(d: Draft): Draft {
  const prev = d.past[d.past.length - 1];
  return prev === undefined ? d : { past: d.past.slice(0, -1), present: prev, future: [d.present, ...d.future] };
}

export function redo(d: Draft): Draft {
  const [next, ...rest] = d.future;
  return next === undefined ? d : { past: [...d.past, d.present], present: next, future: rest };
}

let seq = 0;
export function newPoint(points: Points, at: LatLon, name?: string): RoutePoint {
  seq += 1;
  const used = points.map((p) => /^WP(\d+)$/.exec(p.name)?.[1]).map(Number).filter(Number.isFinite);
  return {
    id: `${Date.now().toString(36)}-${seq}`,
    name: name ?? `WP${Math.max(0, ...used) + 1}`,
    lat: at.lat,
    lon: at.lon,
  };
}

export function insertPoint(points: Points, point: RoutePoint, index = points.length): Points {
  return [...points.slice(0, index), point, ...points.slice(index)];
}

/** Insert a new point on leg `leg` (between points[leg] and points[leg + 1]). */
export function insertOnLeg(points: Points, leg: number, at: LatLon): { ok: true; points: Points } | { ok: false; error: string } {
  const from = points[leg];
  const to = points[leg + 1];
  if (from === undefined || to === undefined) return { ok: false, error: `Leg ${leg + 1} does not exist.` };
  if (points.length >= MAX_ROUTE_POINTS) return { ok: false, error: `A route holds at most ${MAX_ROUTE_POINTS} points.` };
  if (!isValidLatLon(at)) return { ok: false, error: 'Invalid coordinate.' };
  if (inverse(from, at).distanceM < 1 || inverse(at, to).distanceM < 1) return { ok: false, error: 'The new point is within 1 m of an end of the leg.' };
  return { ok: true, points: insertPoint(points, newPoint(points, at), leg + 1) };
}

export function removePoint(points: Points, index: number): Points {
  return points.filter((_, i) => i !== index);
}

export function movePoint(points: Points, from: number, to: number): Points {
  const moving = points[from];
  if (moving === undefined || to < 0 || to >= points.length || from === to) return points;
  const rest = removePoint(points, from);
  return insertPoint(rest, moving, to);
}

/** A point dragged on the chart: same id, name and order, new position. Unknown id or invalid position: unchanged. */
export function relocatePoint(points: Points, id: string, at: LatLon): Points {
  const i = points.findIndex((p) => p.id === id);
  if (i < 0 || !isValidLatLon(at)) return points;
  const p = points[i]!;
  if (p.lat === at.lat && p.lon === at.lon) return points;
  return points.map((q, j) => (j === i ? { ...q, lat: at.lat, lon: at.lon } : q));
}

export const reversePoints = (points: Points): Points => [...points].reverse();

export function renamePoint(points: Points, index: number, name: string): Points {
  return points.map((p, i) => (i === index ? { ...p, name } : p));
}

export type RouteIssue =
  | { readonly kind: 'empty' }
  | { readonly kind: 'too-many'; readonly count: number }
  | { readonly kind: 'invalid-coordinate'; readonly index: number }
  | { readonly kind: 'coincident'; readonly index: number }
  | { readonly kind: 'unnamed'; readonly index: number };

/** Anything returned here keeps the route a draft: a revision is only saved with no issues. */
export function validateRoute(points: Points): readonly RouteIssue[] {
  const issues: RouteIssue[] = [];
  if (points.length === 0) issues.push({ kind: 'empty' });
  if (points.length > MAX_ROUTE_POINTS) issues.push({ kind: 'too-many', count: points.length });
  points.forEach((p, i) => {
    if (!isValidLatLon(p)) issues.push({ kind: 'invalid-coordinate', index: i });
    if (p.name.trim() === '') issues.push({ kind: 'unnamed', index: i });
    const prev = points[i - 1];
    if (prev !== undefined && isValidLatLon(prev) && isValidLatLon(p) && inverse(prev, p).distanceM < 1) {
      issues.push({ kind: 'coincident', index: i });
    }
  });
  return issues;
}

export function describeIssue(issue: RouteIssue): string {
  switch (issue.kind) {
    case 'empty':
      return 'A route needs at least one point.';
    case 'too-many':
      return `A route holds at most ${MAX_ROUTE_POINTS} points (this draft has ${issue.count}).`;
    case 'invalid-coordinate':
      return `Point ${issue.index + 1} has an invalid coordinate.`;
    case 'coincident':
      return `Point ${issue.index + 1} is within 1 m of point ${issue.index} (zero-length leg).`;
    case 'unnamed':
      return `Point ${issue.index + 1} needs a name.`;
    default: {
      const unhandled: never = issue;
      throw new Error(`unhandled route issue: ${JSON.stringify(unhandled)}`);
    }
  }
}

export interface Leg {
  readonly from: RoutePoint;
  readonly to: RoutePoint;
  readonly distanceM: number;
  readonly bearingDeg: number | null;
}

export function legs(points: Points): readonly Leg[] {
  return points.slice(1).map((to, i) => {
    const from = points[i]!;
    return { from, to, ...inverse(from, to) };
  });
}

export const totalDistanceM = (points: Points): number => legs(points).reduce((sum, leg) => sum + leg.distanceM, 0);

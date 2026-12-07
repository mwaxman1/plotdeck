import type { TrackPoint } from './db/library';

/**
 * Display-only track geometry and replay. Everything here reads stored fixes and returns
 * new arrays; the stored rows are append-only in the schema (migration 6) and never touched.
 */

/** Most vertices the chart draws for one track (a full day at 1 Hz is ~29k fixes). */
export const TRACK_POINT_BUDGET = 2000;
/** A longer silence between neighbouring stored fixes is a gap: drawn as a break, never joined. */
export const GAP_MS = 60_000;

/** Runs of stored fixes with no gap longer than `gapMs` between neighbours. */
export function trackRuns<T extends { readonly t: string }>(points: readonly T[], gapMs = GAP_MS): T[][] {
  const runs: T[][] = [];
  let prev: number | null = null;
  for (const p of points) {
    const t = Date.parse(p.t);
    if (prev === null || t - prev > gapMs) runs.push([]);
    runs[runs.length - 1]!.push(p);
    prev = t;
  }
  return runs;
}

/** Evenly spaced stored fixes, first and last kept: at most `budget` (≥ 2) points, always a copy. */
// ponytail: even spacing, not shape-aware (Douglas–Peucker); switch if tight turns visibly flatten.
export function decimate<T>(points: readonly T[], budget: number): T[] {
  if (points.length <= budget) return points.slice();
  const n = Math.max(2, Math.floor(budget));
  return Array.from({ length: n }, (_, k) => points[Math.round((k * (points.length - 1)) / (n - 1))]!);
}

/**
 * Line geometry for a track: split at gaps, then each run decimated in proportion to its
 * share of the fixes. Total vertices ≤ max(budget, 2 × runs); single-fix runs draw no line.
 */
export function displayTrack(points: readonly TrackPoint[], budget = TRACK_POINT_BUDGET): TrackPoint[][] {
  const runs = trackRuns(points).filter((r) => r.length >= 2);
  const total = runs.reduce((sum, r) => sum + r.length, 0);
  return runs.map((r) => decimate(r, Math.max(2, Math.floor((budget * r.length) / total))));
}

export interface ReplayFrame {
  /** the last stored fix at or before the replay clock; null before the first fix */
  readonly fix: TrackPoint | null;
  /** set while the clock is inside a gap: no fixes were recorded between these times */
  readonly gap: { readonly from: string; readonly to: string } | null;
}

/** What replay shows at `atMs`: a stored fix, never a position interpolated between fixes. */
export function replayFrame(points: readonly TrackPoint[], atMs: number, gapMs = GAP_MS): ReplayFrame {
  let lo = 0;
  let hi = points.length; // first index with t > atMs
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (Date.parse(points[mid]!.t) <= atMs) lo = mid + 1;
    else hi = mid;
  }
  const fix = lo === 0 ? null : points[lo - 1]!;
  const next = points[lo];
  const gap = fix !== null && next !== undefined && Date.parse(next.t) - Date.parse(fix.t) > gapMs ? { from: fix.t, to: next.t } : null;
  return { fix, gap };
}

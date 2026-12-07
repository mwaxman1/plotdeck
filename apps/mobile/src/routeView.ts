import type { Fix } from './db/library';
import { ownShipForm } from './chartControls';
import { formatAge } from './status/statusModel';

/** Eyebrow of the route editor: the state of the work, in capitals (F-RTE-01). */
export function routeEyebrow(latestRevision: number | null, dirty: boolean): string {
  if (latestRevision === null) return 'NEW ROUTE · DRAFT';
  return `ROUTE · REVISION ${latestRevision}${dirty ? ' + DRAFT' : ''}`;
}

/** The route editor's footer state line. */
export function routeFooterLine(latestRevision: number | null, dirty: boolean): string {
  if (dirty) return 'Draft saved locally · not sent to the motor';
  return latestRevision === null ? 'No saved revision yet' : 'Latest revision is saved locally';
}

export type RoutePrimary = 'add-points' | 'save' | null;

/**
 * Exactly one primary action per state (F-RTE-01). A route with fewer than two points is not
 * a route yet, so adding points leads; otherwise `Save revision` leads while the draft has
 * unsaved changes; a saved, unchanged route has no primary at all.
 */
export function routePrimary(pointCount: number, dirty: boolean): RoutePrimary {
  if (pointCount < 2) return 'add-points';
  return dirty ? 'save' : null;
}

/**
 * Whether `Add own-ship position` may add a point. A route point from a stale fix would put a
 * waypoint where the boat may no longer be, so it needs a current fix (rule R5), like a spot.
 */
export function ownShipPoint(fix: Fix | null, now: number): { readonly ok: true; readonly fix: Fix } | { readonly ok: false; readonly reason: string } {
  if (fix === null) return { ok: false, reason: 'Own-ship position is unavailable: position is off or has no fix.' };
  const { form, ageMs } = ownShipForm(fix, now);
  if (form === 'current') return { ok: true, fix };
  if (form === 'stale' && ageMs !== null) return { ok: false, reason: `The last fix is STALE ${formatAge(ageMs)}. A route point needs a current fix.` };
  return { ok: false, reason: 'The last fix is too old to say where the boat is. A route point needs a current fix.' };
}

/**
 * The line under `Open advisory multi-waypoint guidance` (F-RTE-07, class L): which saved
 * revision the review will use, and that an unsaved draft is never used. Guidance reads the
 * latest saved revision only, so editing the draft changes nothing there until it is saved.
 */
export function guidanceEntryLine(latest: { readonly revision: number; readonly points: readonly unknown[] } | undefined, dirty: boolean): string {
  if (latest === undefined) return 'Save a route revision before opening guidance.';
  if (latest.points.length < 2) return `Saved revision ${latest.revision} has ${latest.points.length} point${latest.points.length === 1 ? '' : 's'}; guidance needs at least 2.`;
  return `Guidance reviews saved revision ${latest.revision} (${latest.points.length} points) before you start.${dirty ? ' Your unsaved draft is excluded.' : ''}`;
}

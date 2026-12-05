import type { Fix, Library, Mark } from './db/library';
import { fixRefusal } from './guidanceStrip';
import { describeIssue, newPoint, validateRoute, type Points } from './routeDraft';

/** Folder that holds the routes `Advice to this mark` saves, so they stay out of the way of hand-made ones. */
export const ADVICE_FOLDER = 'Advice to marks';

export const adviceRouteName = (mark: Pick<Mark, 'name'>): string => `To ${mark.name.trim()}`;

/** Why `Advice to this mark` is unavailable (F-FSH-07), or null. Advice needs the same fix as the planner does. */
export function adviceRefusal(fix: Fix | null, nowMs: number): string | null {
  return fixRefusal(fix, nowMs);
}

export const ADVICE_NOTE = 'Saves a two-point route from your current fix to this mark, then opens route advice. Advisory only; nothing is sent to the motor.';

/**
 * Saves a one-leg route, own-ship to the mark, and returns where it lives. The route planner
 * only plans from a saved revision of at least two points, so this is the least invasive
 * honest way to give advice to one mark. The route is filed in `ADVICE_FOLDER`; asking again
 * for the same mark adds a new revision to that route (earlier revisions are kept) unless
 * it holds an unsaved draft, in which case a separate route is made and the draft is untouched.
 */
export function saveAdviceRoute(lib: Library, mark: Mark, fix: Fix): { readonly routeId: string; readonly revision: number; readonly name: string } {
  const name = adviceRouteName(mark);
  const points: Points = [newPoint([], fix, 'Own ship'), newPoint([], mark, mark.name.trim() || 'Mark')];
  // Validate before anything is created, so a refusal leaves no empty route behind.
  const issues = validateRoute(points);
  if (issues.length > 0) throw new Error(issues.map(describeIssue).join(' '));
  const existing = lib.routes.list(name, ADVICE_FOLDER).find((r) => r.name === name && !r.hasDraft);
  const routeId = existing?.id ?? lib.routes.create(name);
  const rev = lib.routes.commit(routeId, name, points);
  if (existing === undefined) lib.routes.organize(routeId, ADVICE_FOLDER, '');
  return { routeId, revision: rev.revision, name };
}

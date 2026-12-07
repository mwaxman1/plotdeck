import type { LastSession } from './db/repositories';

/**
 * `first-run`: no session row yet, straight to Chart.
 * `review`: something was open at the last exit, so the restart review is shown.
 * `relaunch`: a later launch with nothing open; straight to Chart (decision D6, option B).
 */
export type BootFlow = { readonly kind: 'first-run' } | { readonly kind: 'review' } | { readonly kind: 'relaunch' };

/** Where the bare root `/` resolves to at cold start. */
export type RootDestination = '/review' | '/(tabs)/chart';

export function rootDestination(flow: BootFlow): RootDestination {
  return flow.kind === 'review' ? '/review' : '/(tabs)/chart';
}

/** What was open when the process last ended; the only inputs that can force the review. */
export interface OpenAtExit {
  /** an unended trip exists in the library: the record that something was open */
  readonly tripOpen: boolean;
  /**
   * A motor session was open. There is no motor session state in this build, so callers
   * leave it unset; Stage 4 sets it from the motor link. When true the review is always
   * shown, whatever else is true (D6: never skip after a motor session).
   */
  readonly motorSessionOpen?: boolean;
}

/**
 * Decision D6, option B. The review is skipped on a relaunch only when nothing was open.
 * Android delivers no reliable clean-exit callback, so `LastSession.open` is set after
 * every launch and says nothing about what the user had running; it is not an input here.
 * The trip row is the record: an active trip means the last session ended with something
 * open. Restart never resumes guidance, publishing, listening or motor state either way.
 */
export function decideBootFlow(lastSession: LastSession | undefined, openAtExit: OpenAtExit): BootFlow {
  if (lastSession === undefined) return { kind: 'first-run' };
  if (openAtExit.motorSessionOpen === true || openAtExit.tripOpen) return { kind: 'review' };
  return { kind: 'relaunch' };
}

/**
 * The review's `Position` row: the saved setting, not a live fix. When the setting is on but
 * the OS has since withdrawn the permission the row says so rather than reading a plain `on`.
 */
export function reviewPositionValue(enabled: boolean, permissionDenied: boolean): string {
  if (!enabled) return 'off';
  return permissionDenied ? 'on — permission no longer granted' : 'on';
}

import { formatAge } from '../status/statusModel';
import type { Palette } from '../theme/palette';

/**
 * The five non-fresh states a displayed value can be in. Each carries only what is
 * actually known: no state has a slot for a placeholder number.
 */
export type UxState =
  /** a source is starting; `label` says what is awaited, e.g. "waiting" */
  | { readonly kind: 'loading'; readonly label?: string }
  /** no source; shown as `—` unless a reason is given ("no pack installed") */
  | { readonly kind: 'unavailable'; readonly reason?: string }
  /** a real value observed `ageMs` ago */
  | { readonly kind: 'stale'; readonly ageMs: number; readonly value: string }
  /** `failure` names the failure class ("offline", "HTTP 503") */
  | { readonly kind: 'failed'; readonly failure: string; readonly retry?: () => void }
  /** a simulator value; always carries the SIMULATED word */
  | { readonly kind: 'simulated'; readonly value: string };

export type UxStateKind = UxState['kind'];

export function uxStateText(state: UxState): string {
  switch (state.kind) {
    case 'loading':
      return state.label ?? 'loading…';
    case 'unavailable':
      return state.reason ?? '—';
    case 'stale':
      return `STALE ${formatAge(state.ageMs)} · ${state.value}`;
    case 'failed':
      return `FAILED: ${state.failure}`;
    case 'simulated':
      return `SIMULATED · ${state.value}`;
    default: {
      const unhandled: never = state;
      throw new Error(`unhandled UX state: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** Palette token for a state's text; loading/unavailable are quiet, the rest are never plain text color. */
export function uxStateColor(state: UxState, palette: Palette): string {
  if (state.kind === 'failed') return palette.error;
  if (state.kind === 'stale' || state.kind === 'simulated') return palette.warning;
  return palette.secondary;
}

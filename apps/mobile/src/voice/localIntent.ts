import { POSITION_STALE_MS } from '../status/statusModel';

export type LocalIntent =
  | { readonly kind: 'catch' }
  | { readonly kind: 'spot' }
  | { readonly kind: 'status' }
  | { readonly kind: 'unavailable'; readonly reason: string };

/** Small, offline, exact-intent grammar. No text or shared content can become a motor command. */
export function parseLocalIntent(input: string): LocalIntent {
  const words = input.trim().toLowerCase().replace(/[.!?]+$/g, '').replace(/\s+/g, ' ');
  if (words === '') return { kind: 'unavailable', reason: 'Enter a command first.' };
  if (/\b(don['’]t|do not|never|not|cancel|without|no|can['’]t|won['’]t)\b/.test(words)) {
    return { kind: 'unavailable', reason: 'Negated or cancelled commands are not executed.' };
  }
  if (/\b(motor|prop|steer|thrust|speed|anchor|navigate|navigation|go to|drive|stop|route|waypoint|autopilot|head to|turn (left|right)|helm)\b/.test(words)) {
    return { kind: 'unavailable', reason: 'Motor and navigation commands are not available in this build. Use the physical remote for motor control.' };
  }
  if (/^(mark|log|record)( a)? catch$/.test(words) || words === 'caught a fish') return { kind: 'catch' };
  if (/^(mark|save|record)( this| a)? spot$/.test(words)) return { kind: 'spot' };
  if (/^(read|show)( me)? (the )?status$/.test(words) || words === 'status' || words === "what's the status") return { kind: 'status' };
  return { kind: 'unavailable', reason: 'Command not recognized. Try “Mark catch”, “Mark spot”, or “Status”.' };
}

/** Data commands never present an old/future fix as the user's current location. */
export function currentCommandFix<T extends { readonly observedAt: string }>(fix: T | null, now: number): T | null {
  if (fix === null) return null;
  const age = now - Date.parse(fix.observedAt);
  return Number.isFinite(age) && age >= 0 && age <= POSITION_STALE_MS ? fix : null;
}

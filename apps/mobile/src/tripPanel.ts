import type { Fix } from './db/library';
import { ownShipForm } from './chartControls';
import { formatAge, POSITION_STALE_MS } from './status/statusModel';

/** End-trip confirmation (F-FSH-01): what stops, what stays, and that it cannot be undone. */
export const END_TRIP_TITLE = 'End this trip?';
export const END_TRIP_BODY = 'Effort timing and track recording stop now. Catches and the track stay in the Library. An ended trip cannot be restarted.';

export const TRIPS_FOOTER = 'Trips are stored on this phone.';

/**
 * The position-quality line of the active trip (visible without scrolling). It says what is
 * known: the fix age, marked STALE after 30 s, and a fix older than 10 min is not a position
 * at all (rule R5), so it reads as no fix.
 */
export function tripPositionLine(positionOn: boolean, fix: Fix | null, now: number): string {
  if (!positionOn) return 'Position: off';
  const { form, ageMs } = ownShipForm(fix, now);
  if (form === 'none' || ageMs === null) return 'Position: on, no current fix';
  const accuracy = fix !== null && fix.accuracyM !== null ? ` · ±${Math.round(fix.accuracyM)} m` : '';
  return `Position: fix ${form === 'stale' ? 'STALE ' : ''}${formatAge(ageMs)} old${accuracy}`;
}

/** Trip screen primary: `Save trip` while a field has changed, else `Replay trip` when a track exists. */
export function tripPrimary(dirty: boolean, hasTrack: boolean): 'save' | 'replay' | null {
  if (dirty) return 'save';
  return hasTrack ? 'replay' : null;
}

/**
 * `Fix age at capture` on the Catch screen: the real age, and over 30 s the word STALE
 * (rule R5). An age that is not a number is unknown, never 0.
 */
export function catchFixAge(capturedAt: string, observedAt: string): string {
  const ageMs = Date.parse(capturedAt) - Date.parse(observedAt);
  if (!Number.isFinite(ageMs)) return 'unknown';
  return ageMs > POSITION_STALE_MS ? `STALE ${formatAge(ageMs)}` : formatAge(ageMs);
}

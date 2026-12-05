import type { Fix, Library } from './db/library';
import { formatLatLon } from './geo';
import { formatAge } from './status/statusModel';

export interface CapturedCatch {
  readonly id: string;
  /** what the feedback strip says; also what is announced */
  readonly text: string;
}

/**
 * One-tap catch capture (F-FSH-02), shared by the Trips active-trip panel and the Chart
 * context bar so both record and describe a catch identically. Time and position are taken
 * at the tap, before any typing. A catch always saves; with no fix it says so, and with an
 * old fix it records the fix's age rather than refusing (decision D2 applies to spots only).
 */
export function captureCatch(lib: Library, tripId: string | null, fix: Fix | null, positionOn: boolean, nowMs = Date.now()): CapturedCatch {
  const capturedAt = new Date(nowMs).toISOString();
  const id = lib.catches.record({ tripId, capturedAt, fix });
  const time = new Date(capturedAt).toLocaleTimeString();
  const text =
    fix === null
      ? `Catch recorded at ${time} with no position (position ${positionOn ? 'has no fix' : 'is off'}).`
      : `Catch recorded at ${time} · ${formatLatLon(fix)}${fix.accuracyM === null ? '' : ` ±${Math.round(fix.accuracyM)} m`} · fix ${formatAge(nowMs - Date.parse(fix.observedAt))} old.`;
  return { id, text };
}

/**
 * Undo from the feedback strip: the catch is moved to Recently deleted, where it can be
 * restored from the Library (rule R18), not erased.
 */
export function undoCatch(lib: Library, id: string): string {
  lib.catches.remove(id);
  return 'Catch removed. It can be restored from Recently deleted in the Library.';
}

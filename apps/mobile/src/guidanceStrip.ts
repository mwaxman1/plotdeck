import type * as GeoJSON from 'geojson';
import type { Fix } from './db/library';
import { inverse, type LatLon } from './geo';
import { DEFAULT_GUIDANCE_POLICY, type GuidanceSession } from './routeGuidance';
import { formatAge, POSITION_STALE_MS } from './status/statusModel';

/**
 * What the Route advice map strip draws (docs/ux 05 Route advice): the active leg — the
 * joining leg from where the session started, or the previous waypoint — to the target,
 * and the target point. Own-ship is drawn separately from the live fix.
 */
export function activeLeg(session: GuidanceSession): { readonly from: LatLon; readonly to: LatLon } | null {
  const to = session.route[session.targetIndex];
  if (to === undefined) return null;
  const from = session.targetIndex === 0 ? session.joinOrigin : session.route[session.targetIndex - 1]!;
  return { from, to };
}

export function legFeatures(session: GuidanceSession | null): GeoJSON.FeatureCollection {
  const leg = session === null ? null : activeLeg(session);
  if (leg === null) return { type: 'FeatureCollection', features: [] };
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: { type: 'LineString', coordinates: [[leg.from.lon, leg.from.lat], [leg.to.lon, leg.to.lat]] }, properties: { kind: 'leg' } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: [leg.to.lon, leg.to.lat] }, properties: { kind: 'target' } },
    ],
  };
}

/** Why the current fix cannot start (or resume) advice, or null when it can. Mirrors the planner's own refusals. */
export function fixRefusal(fix: Fix | null, nowMs: number): string | null {
  if (fix === null) return 'A fresh, accurate position fix is required.';
  if (fix.accuracyM === null) return 'This fix reports no accuracy; advice needs one.';
  const ageMs = nowMs - Date.parse(fix.observedAt);
  if (!(ageMs <= DEFAULT_GUIDANCE_POLICY.maxFixAgeMs)) return `The fix is ${formatAge(ageMs)} old; advice needs one under ${DEFAULT_GUIDANCE_POLICY.maxFixAgeMs / 1000} s.`;
  if (fix.accuracyM > DEFAULT_GUIDANCE_POLICY.maxAccuracyM) return `The fix is ±${Math.round(fix.accuracyM)} m; advice needs ±${DEFAULT_GUIDANCE_POLICY.maxAccuracyM} m or better.`;
  return null;
}

/** The review before starting: the joining leg from own-ship to the first point, with the fix it was measured from. */
export function joiningLeg(fix: Fix | null, first: LatLon | undefined, nowMs: number): { readonly distanceM: number; readonly bearingDeg: number | null; readonly fixLine: string } | null {
  if (fix === null || first === undefined) return null;
  const leg = inverse(fix, first);
  const ageMs = nowMs - Date.parse(fix.observedAt);
  // A joining leg from an old fix is not where the boat is now (rule R5).
  const fixLine = `fix ${ageMs > POSITION_STALE_MS ? 'STALE ' : ''}${formatAge(ageMs)} old${fix.accuracyM === null ? ', accuracy not reported' : ` · ±${Math.round(fix.accuracyM)} m`}`;
  return { distanceM: leg.distanceM, bearingDeg: leg.bearingDeg, fixLine };
}

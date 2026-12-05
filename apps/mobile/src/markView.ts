import type { Fix } from './db/library';
import { ownShipForm } from './chartControls';
import { formatBearing, formatDistance, inverse, type LatLon } from './geo';
import type { DistanceUnit } from './settings';
import { formatAge } from './status/statusModel';

/**
 * Mark screen `From own ship` row (rule R5). A current fix gives distance and bearing; a
 * stale one gives the same figures followed by `· fix STALE <age>` so they are not read as
 * live; an expired or missing fix gives no figures at all.
 */
export function fromOwnShipValue(fix: Fix | null, mark: LatLon, now: number, unit: DistanceUnit): string {
  const { form, ageMs } = ownShipForm(fix, now);
  if (fix === null || form === 'none' || ageMs === null) return 'no position fix';
  const rel = inverse(fix, mark);
  const figures = `${formatDistance(rel.distanceM, unit)} ${formatBearing(rel.bearingDeg)}`;
  return form === 'stale' ? `${figures} · fix STALE ${formatAge(ageMs)}` : figures;
}

/** The `at` parameter Chart centres on, in the order Chart parses it: `lon,lat`. */
export function showOnChartAt(mark: LatLon): string {
  return `${mark.lon},${mark.lat}`;
}

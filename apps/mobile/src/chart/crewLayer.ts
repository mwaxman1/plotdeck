import type * as GeoJSON from 'geojson';
import { formatLatLon } from '../geo';
import type { PointProps } from '../chartData';
import { visibleBoats } from '../crew/model';
import type { BoatSample } from '../crew/model';
import { POSITION_STALE_MS, formatAge } from '../status/statusModel';

/** A crew boat is drawn as current up to this age (03 §6); older, until the drop, it is drawn stale. */
export const CREW_CURRENT_MS = POSITION_STALE_MS;

export type CrewForm = 'current' | 'stale';
export const crewForm = (ageMs: number): CrewForm => (ageMs <= CREW_CURRENT_MS ? 'current' : 'stale');

/**
 * Received crew samples as map points, one per boat, at the position the service reported.
 * Nothing is interpolated or extrapolated: a boat jumps to each new sample. With no active
 * session there is nothing to draw (S09), whatever an earlier session left in memory.
 */
export function crewPoints(
  boats: Readonly<Record<string, BoatSample>>,
  active: boolean,
  now: number,
): readonly GeoJSON.Feature<GeoJSON.Point, PointProps>[] {
  if (!active) return [];
  return visibleBoats(boats, now).map(({ id, sample, ageMs }) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [sample.lon, sample.lat] },
    properties: { kind: 'crew', ref: id, name: `Boat ${id}`, style: crewForm(ageMs) === 'current' ? 'crewcur' : 'crewstale' },
  }));
}

/** The picked-list line, from the sample as it is now: `Boat <id>: <position> · <age> old`. */
export function crewLine(id: string, boats: Readonly<Record<string, BoatSample>>, now: number): string {
  const b = visibleBoats(boats, now).find((v) => v.id === id);
  if (b === undefined) return `Boat ${id}: no recent position`;
  const stale = crewForm(b.ageMs) === 'stale' ? ' · STALE' : '';
  return `Boat ${id}: ${formatLatLon(b.sample)} · ${formatAge(b.ageMs)} old${stale}`;
}

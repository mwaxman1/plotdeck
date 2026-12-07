import { isValidLatLon } from '../geo';
import { toGpx, type GpxRoute, type GpxTrack, type GpxWaypoint } from '../gpx';

export type GarminExportItem =
  | { readonly kind: 'waypoint'; readonly value: GpxWaypoint }
  | { readonly kind: 'route'; readonly value: GpxRoute; readonly revision: number }
  | { readonly kind: 'track'; readonly value: GpxTrack };

export interface GarminExportBundle {
  readonly filename: string;
  readonly xml: string;
  readonly summary: string;
  readonly limitations: string;
}

const safeFilename = (name: string): string =>
  name.normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'untitled';

/** A single deliberate GPX export. It does not connect to or modify the plotter. */
export function prepareGarminExport(item: GarminExportItem): GarminExportBundle {
  const name = item.value.name.trim();
  if (name === '') throw new Error('Save a name before exporting.');
  const positions = item.kind === 'waypoint' ? [item.value] : item.value.points;
  if (positions.length === 0 || positions.some((p) => !isValidLatLon(p))) {
    throw new Error('This item has no valid positions to export.');
  }
  if (item.kind === 'track' && item.value.points.some((p) => !Number.isFinite(Date.parse(p.t)))) {
    throw new Error('The track has an invalid timestamp and cannot be exported.');
  }

  const xml = toGpx({
    waypoints: item.kind === 'waypoint' ? [item.value] : [],
    routes: item.kind === 'route' ? [item.value] : [],
    tracks: item.kind === 'track' ? [item.value] : [],
  });
  const filename = `plotdeck-${item.kind}-${safeFilename(name)}.gpx`;
  if (item.kind === 'waypoint') {
    return { filename, xml, summary: `One waypoint: ${name}.`, limitations: 'Mark type, tags, accuracy and capture source are not part of this GPX export.' };
  }
  if (item.kind === 'route') {
    return {
      filename,
      xml,
      summary: `Route ${name}, saved revision ${item.revision}, ${item.value.points.length} ordered points.`,
      limitations: 'Unsaved draft edits and PlotDeck-only route settings are excluded. A GPX route does not control either Garmin or Minn Kota.',
    };
  }
  return {
    filename,
    xml,
    summary: `Track ${name}, ${item.value.points.length} time-stamped points.`,
    limitations: 'Trip notes, catches, effort statistics and point accuracy are excluded. Re-import creates a separate finished trip; it never merges with the original.',
  };
}

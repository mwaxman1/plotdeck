import { inverse, type LatLon } from '../geo';
import { parseGpx, type FieldLoss, type GpxRoute, type GpxTrack, type GpxWaypoint } from '../gpx';

export interface RoundTripDifference {
  readonly item: string;
  readonly detail: string;
}

export type RoundTripVerdict = 'identical' | 'changed' | 'missing' | 'extra';

export interface RoundTripItem {
  readonly kind: 'Waypoint' | 'Route' | 'Track';
  readonly exportedName: string | null;
  readonly returnedName: string | null;
  readonly verdict: RoundTripVerdict;
  readonly details: readonly string[];
}

export interface RoundTripResult {
  /** A comparison of two files only; it never establishes that either file visited the plotter. */
  readonly filesEquivalent: boolean;
  readonly items: readonly RoundTripItem[];
  /** item order differences between the files; reported, never re-sorted */
  readonly orderChanges: readonly string[];
  readonly summary: string;
  readonly differences: readonly RoundTripDifference[];
  /** fields present in the plotter's file that PlotDeck does not keep, by source path */
  readonly returnedFieldLoss: readonly FieldLoss[];
  readonly inputProblems: readonly string[];
  readonly returnedProblems: readonly string[];
}

type Kind = RoundTripItem['kind'];
type Item = GpxWaypoint | GpxRoute | GpxTrack;
const pointsOf = (v: Item): readonly LatLon[] => ('points' in v ? v.points : [v]);
const near = (a: LatLon, b: LatLon, toleranceM: number) => inverse(a, b).distanceM <= toleranceM;
const truncatedFrom = (full: string, short: string) => short !== '' && short.length < full.length && full.startsWith(short);

function namedChange(what: string, before: string, after: string): string | null {
  if (before === after) return null;
  return truncatedFrom(before, after) ? `${what} truncated from “${before}” to “${after}”.` : `${what} changed from “${before}” to “${after}”.`;
}

function comparePoints(kind: Kind, a: Item, b: Item, toleranceM: number, out: string[]): void {
  const left = pointsOf(a);
  const right = pointsOf(b);
  if (left.length !== right.length) {
    out.push(`Point count changed from ${left.length} to ${right.length}.`);
    return;
  }
  const inPlace = left.every((p, i) => near(p, right[i]!, toleranceM));
  if (!inPlace) {
    // Same points in another order is reported as a reorder, and left as the plotter wrote it.
    const used = new Set<number>();
    const order = left.map((p) => {
      const j = right.findIndex((q, k) => !used.has(k) && near(p, q, toleranceM));
      if (j >= 0) used.add(j);
      return j;
    });
    if (left.length > 1 && order.every((j) => j >= 0)) {
      out.push(`Point order changed: exported points appear as ${order.map((j) => j + 1).join(', ')} in the returned file.`);
      return;
    }
    left.forEach((p, i) => {
      if (!near(p, right[i]!, toleranceM)) out.push(`Point ${i + 1} moved ${inverse(p, right[i]!).distanceM.toFixed(1)} m.`);
    });
    return;
  }
  if (kind === 'Waypoint') {
    const wa = a as GpxWaypoint;
    const wb = b as GpxWaypoint;
    if (wa.notes !== '' && wb.notes === '') out.push('Description dropped.');
    else if (wa.notes !== wb.notes) out.push('Description changed.');
  }
  if (kind === 'Route') {
    (a as GpxRoute).points.forEach((p, i) => {
      const change = namedChange(`Point ${i + 1} name`, p.name, (b as GpxRoute).points[i]!.name);
      if (change) out.push(change);
    });
  }
  if (kind === 'Track') {
    (a as GpxTrack).points.forEach((p, i) => {
      if (Date.parse(p.t) !== Date.parse((b as GpxTrack).points[i]!.t)) out.push(`Point ${i + 1} timestamp changed or was rounded.`);
    });
  }
}

/** Match by exact name, then truncated name, then same geometry (a rename). */
function matchItems(left: readonly Item[], right: readonly Item[], toleranceM: number): (number | null)[] {
  const used = new Set<number>();
  const take = (test: (a: Item, b: Item) => boolean, a: Item): number | null => {
    const j = right.findIndex((b, k) => !used.has(k) && test(a, b));
    if (j < 0) return null;
    used.add(j);
    return j;
  };
  const sameShape = (a: Item, b: Item) => {
    const pa = pointsOf(a);
    const pb = pointsOf(b);
    return pa.length === pb.length && pa.every((p, i) => near(p, pb[i]!, toleranceM));
  };
  const matches: (number | null)[] = left.map((a) => take((x, b) => x.name === b.name, a));
  left.forEach((a, i) => { if (matches[i] === null) matches[i] = take((x, b) => truncatedFrom(x.name, b.name), a); });
  left.forEach((a, i) => { if (matches[i] === null) matches[i] = take(sameShape, a); });
  return matches;
}

function compareKind(kind: Kind, left: readonly Item[], right: readonly Item[], toleranceM: number, items: RoundTripItem[], orderChanges: string[]): void {
  const matches = matchItems(left, right, toleranceM);
  const paired = matches.filter((j): j is number => j !== null);
  // Rank among matched items, so one missing item does not flag every later one as moved.
  const rank = (j: number) => [...paired].sort((x, y) => x - y).indexOf(j);
  if (paired.some((j, i) => rank(j) !== i)) {
    orderChanges.push(`${kind} order changed: exported ${left.filter((_, i) => matches[i] !== null).map((v) => `“${v.name}”`).join(', ')}; returned ${[...paired].sort((x, y) => x - y).map((j) => `“${right[j]!.name}”`).join(', ')}.`);
  }
  let pairIndex = 0;
  left.forEach((a, i) => {
    const j = matches[i]!;
    if (j === null) {
      items.push({ kind, exportedName: a.name, returnedName: null, verdict: 'missing', details: ['Not found in the returned file.'] });
      return;
    }
    const b = right[j]!;
    const details: string[] = [];
    const rename = namedChange('Name', a.name, b.name);
    if (rename) details.push(rename);
    if (rank(j) !== pairIndex) details.push(`Listed ${rank(j) + 1} of ${paired.length} in the returned file (exported ${pairIndex + 1}).`);
    pairIndex++;
    comparePoints(kind, a, b, toleranceM, details);
    items.push({ kind, exportedName: a.name, returnedName: b.name, verdict: details.length === 0 ? 'identical' : 'changed', details });
  });
  right.forEach((b, j) => {
    if (!paired.includes(j)) items.push({ kind, exportedName: null, returnedName: b.name, verdict: 'extra', details: ['Only in the returned file.'] });
  });
}

/**
 * Compares an intentionally exported PlotDeck GPX with a separately obtained plotter
 * export. The operator must still establish the actual transfer/import/export steps.
 * Default 2 m tolerance accounts for GPX coordinate rounding; it is not a navigation
 * accuracy claim. Any invalid or skipped item fails the comparison.
 */
export function compareGarminRoundTrip(
  exportedXml: string,
  returnedXml: string,
  coordinateToleranceM = 2,
): RoundTripResult {
  if (!Number.isFinite(coordinateToleranceM) || coordinateToleranceM < 0 || coordinateToleranceM > 10) {
    throw new Error('Coordinate tolerance must be between 0 and 10 metres.');
  }
  const left = parseGpx(exportedXml);
  const right = parseGpx(returnedXml);
  const items: RoundTripItem[] = [];
  const orderChanges: string[] = [];
  compareKind('Waypoint', left.waypoints, right.waypoints, coordinateToleranceM, items, orderChanges);
  compareKind('Route', left.routes, right.routes, coordinateToleranceM, items, orderChanges);
  compareKind('Track', left.tracks, right.tracks, coordinateToleranceM, items, orderChanges);

  const count = (v: RoundTripVerdict) => items.filter((i) => i.verdict === v).length;
  const differences = [
    ...orderChanges.map((detail) => ({ item: 'Order', detail })),
    ...items.flatMap((i) => i.details.map((detail) => ({ item: `${i.kind} “${i.exportedName ?? i.returnedName}”`, detail }))),
  ];
  // A metadata-loss notice is informative; skipped/invalid items are not.
  const blocking = (problem: string) => !problem.startsWith('Fields not kept:');
  const filesEquivalent = differences.length === 0 && !left.problems.some(blocking) && !right.problems.some(blocking);
  const summary =
    `${count('identical')} identical, ${count('changed')} changed, ${count('missing')} missing, ${count('extra')} extra` +
    `${orderChanges.length > 0 ? '; order differs (reported, not corrected)' : ''}` +
    `${right.fieldLoss.length > 0 ? `; ${right.fieldLoss.length} returned field(s) not kept` : ''}. ` +
    'File comparison only: it does not show that the plotter received or kept anything.';
  return {
    filesEquivalent,
    items,
    orderChanges,
    summary,
    differences,
    returnedFieldLoss: right.fieldLoss,
    inputProblems: left.problems,
    returnedProblems: right.problems,
  };
}

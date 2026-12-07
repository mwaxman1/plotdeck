import { inverse, type LatLon } from '../geo';
import { parseGpx, type FieldLoss, type GpxImport, type GpxRoute, type GpxTrack, type GpxWaypoint } from '../gpx';

// ---- plotter backup checklist ------------------------------------------------------

/**
 * Owner steps on the plotter before any PlotDeck file goes onto it (04 §3 D1). PlotDeck
 * cannot see or check the plotter; this records only that the owner said each step is done.
 */
export const PLOTTER_BACKUP_CHECKLIST = [
  { id: 'card', text: 'A separate, private memory card is in the plotter (not the card you will carry PlotDeck files on).' },
  { id: 'save-all', text: 'On the plotter: Manage User Data → Data Transfer → Save All to Card. This backs up waypoints, routes and tracks.' },
  { id: 'verified', text: 'The backup file is visible on that card (on the plotter or a computer), and the card is removed and kept aside.' },
  { id: 'merge-only', text: 'For any import on the plotter I will choose Merge from Card, never Replace from Card, and use a clearly named test item.' },
] as const;

export type BackupStepId = (typeof PLOTTER_BACKUP_CHECKLIST)[number]['id'];

export interface BackupAck {
  readonly at: string;
  readonly steps: readonly BackupStepId[];
}

/** Recorded for this app session only (JS runtime); a restart asks again. */
let sessionAck: BackupAck | null = null;

export function acknowledgeBackup(checked: readonly string[], at = new Date().toISOString()): BackupAck {
  const missing = PLOTTER_BACKUP_CHECKLIST.filter((s) => !checked.includes(s.id));
  if (missing.length > 0) throw new Error(`Backup checklist incomplete: ${missing.length} step(s) not confirmed.`);
  sessionAck = { at, steps: PLOTTER_BACKUP_CHECKLIST.map((s) => s.id) };
  return sessionAck;
}

export const currentBackupAck = (): BackupAck | null => sessionAck;
export const clearBackupAck = (): void => {
  sessionAck = null;
};

// ---- reviewed merge import ---------------------------------------------------------

/** Identity tolerance: same name and every point within this many metres (geodesic). */
export const DUPLICATE_TOLERANCE_M = 2;

export type MergeVerdict = 'new' | 'duplicate' | 'coordinate-mismatch' | 'renamed';
export type ItemKind = 'waypoint' | 'route' | 'track';
type Item = GpxWaypoint | GpxRoute | GpxTrack;

export interface ReviewItem {
  readonly key: string;
  readonly kind: ItemKind;
  readonly name: string;
  readonly verdict: MergeVerdict;
  readonly detail: string;
  /** new and coordinate-mismatch items default to accepted; duplicates and renames do not */
  readonly acceptByDefault: boolean;
  readonly value: Item;
}

export interface ImportReview {
  readonly toleranceM: number;
  readonly items: readonly ReviewItem[];
  readonly problems: readonly string[];
  readonly fieldLoss: readonly FieldLoss[];
}

export interface ExistingLibrary {
  readonly marks: readonly (LatLon & { readonly name: string })[];
  readonly routes: readonly GpxRoute[];
  readonly tracks: readonly GpxTrack[];
}

const pointsOf = (kind: ItemKind, v: Item): readonly LatLon[] => (kind === 'waypoint' ? [v as GpxWaypoint] : (v as GpxRoute | GpxTrack).points);

function samePlace(kind: ItemKind, a: Item, b: Item, toleranceM: number): boolean {
  const pa = pointsOf(kind, a);
  const pb = pointsOf(kind, b);
  if (pa.length !== pb.length || !pa.every((p, i) => inverse(p, pb[i]!).distanceM <= toleranceM)) return false;
  if (kind !== 'track') return true;
  const ta = (a as GpxTrack).points;
  const tb = (b as GpxTrack).points;
  return ta.every((p, i) => Date.parse(p.t) === Date.parse(tb[i]!.t));
}

function mismatch(kind: ItemKind, a: Item, b: Item): string {
  const pa = pointsOf(kind, a);
  const pb = pointsOf(kind, b);
  if (pa.length !== pb.length) return `${pb.length} point(s) saved vs ${pa.length} in the file`;
  const worst = Math.max(...pa.map((p, i) => inverse(p, pb[i]!).distanceM));
  return worst > 0 ? `up to ${worst.toFixed(1)} m apart` : 'timestamps differ';
}

function classify(
  kind: ItemKind,
  item: Item,
  pool: readonly { readonly value: Item; readonly where: string }[],
  toleranceM: number,
): Pick<ReviewItem, 'verdict' | 'detail'> {
  const tol = `${toleranceM} m`;
  const dup = pool.find((e) => e.value.name === item.name && samePlace(kind, item, e.value, toleranceM));
  if (dup) return { verdict: 'duplicate', detail: `Same name and every point within ${tol} of ${dup.where}.` };
  const moved = pool.find((e) => samePlace(kind, item, e.value, toleranceM));
  if (moved) {
    const truncated = moved.value.name.startsWith(item.name) && item.name.length < moved.value.name.length;
    return {
      verdict: 'renamed',
      detail: `Same position (within ${tol}) as ${moved.where} “${moved.value.name}”; name ${truncated ? 'looks truncated' : 'differs'}.`,
    };
  }
  const named = pool.find((e) => e.value.name === item.name);
  if (named) return { verdict: 'coordinate-mismatch', detail: `Same name as ${named.where}, but ${mismatch(kind, item, named.value)} (tolerance ${tol}). Imported as a separate item; nothing is overwritten.` };
  return { verdict: 'new', detail: `No saved item with this name or within ${tol}.` };
}

/**
 * Per-item review of a parsed GPX against the saved library and earlier items in the
 * same file. It only proposes; importing adds new items and never edits or replaces saved
 * ones.
 */
export function reviewImport(parsed: GpxImport, existing: ExistingLibrary, toleranceM = DUPLICATE_TOLERANCE_M): ImportReview {
  const items: ReviewItem[] = [];
  const groups: [ItemKind, readonly Item[], readonly Item[]][] = [
    ['waypoint', parsed.waypoints, existing.marks.map((m) => ({ ...m, notes: '' }))],
    ['route', parsed.routes, existing.routes],
    ['track', parsed.tracks, existing.tracks],
  ];
  for (const [kind, incoming, saved] of groups) {
    const pool = saved.map((value) => ({ value, where: `saved ${kind}` }));
    incoming.forEach((value, i) => {
      const { verdict, detail } = classify(kind, value, pool, toleranceM);
      items.push({ key: `${kind}-${i}`, kind, name: value.name, verdict, detail, acceptByDefault: verdict === 'new' || verdict === 'coordinate-mismatch', value });
      pool.push({ value, where: `an earlier ${kind} in this file` });
    });
  }
  return { toleranceM, items, problems: parsed.problems, fieldLoss: parsed.fieldLoss };
}

export const defaultAccepted = (review: ImportReview): Set<string> =>
  new Set(review.items.filter((i) => i.acceptByDefault).map((i) => i.key));

/** Only the items the owner accepted, in file order, shaped for `lib.importGpx`. */
export function acceptedPlan(review: ImportReview, accepted: ReadonlySet<string>) {
  const pick = <T extends Item>(kind: ItemKind) => review.items.filter((i) => i.kind === kind && accepted.has(i.key)).map((i) => i.value as T);
  return { waypoints: pick<GpxWaypoint>('waypoint'), routes: pick<GpxRoute>('route'), tracks: pick<GpxTrack>('track') };
}

/** The plotter re-export path of a round trip: refused until the backup checklist is acknowledged this session. */
export function reviewRoundTripImport(xml: string, existing: ExistingLibrary, ack: BackupAck | null, toleranceM = DUPLICATE_TOLERANCE_M): ImportReview {
  if (ack === null || PLOTTER_BACKUP_CHECKLIST.some((s) => !ack.steps.includes(s.id))) {
    throw new Error('Complete the plotter backup checklist on the Garmin screen before a round-trip import.');
  }
  return reviewImport(parseGpx(xml), existing, toleranceM);
}

import type { SqlDb } from './db/driver';
import { MOTOR_AUTHORITY, PROP_STATE } from './motor/motorState';
import { INSTRUMENT_SOURCES } from './instruments/sources';
import { GARMIN_CAPABILITIES, type LinkState } from './status/capability';

/** The Boat tab's area rows: facts each screen owns, never a rolled-up verdict (docs/ux 05 Boat). */
export type BoatAreaKey = 'motor' | 'garmin' | 'instruments' | 'sonar' | 'weather';

export interface BoatAreaRow {
  readonly key: BoatAreaKey;
  readonly title: string;
  readonly subtitle: string;
}

/** Bundles imported, or null when the table cannot be read (shown as `—`). Reads the existing table only. */
export function sonarBundleCount(db: SqlDb): number | null {
  try {
    const n = db.get('SELECT COUNT(*) AS n FROM sonar_bundles')?.['n'];
    return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}

/**
 * `Oldest data 12 min old`, or `no cached conditions` when nothing usable is cached. The
 * input is the oldest successful section's retrieval time, not the snapshot's: a refresh
 * that failed offline restamps the snapshot while every section keeps its older value.
 */
export function refreshAge(retrievedAtIso: string | null, nowMs: number): string {
  const at = retrievedAtIso === null ? NaN : Date.parse(retrievedAtIso);
  if (!Number.isFinite(at)) return 'no cached conditions';
  const min = Math.floor((nowMs - at) / 60_000);
  if (min < 0) return 'Data time is in the future: age unknown';
  if (min < 1) return 'Oldest data under 1 min old';
  if (min < 60) return `Oldest data ${min} min old`;
  if (min < 48 * 60) return `Oldest data ${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m old`;
  return `Oldest data ${Math.floor(min / 1440)} d old`;
}

const linkOf = (label: string): LinkState => GARMIN_CAPABILITIES.find((r) => r.label === label)?.link ?? 'untested';
const statusOf = (label: string): string => GARMIN_CAPABILITIES.find((r) => r.label === label)?.status ?? 'unknown';
const sourceLinks = () => {
  const links = new Set(INSTRUMENT_SOURCES.map((s) => s.link));
  return links.size === 1 ? `Link: ${[...links][0]}` : INSTRUMENT_SOURCES.map((s) => `${s.label}: ${s.link}`).join(' · ');
};

export function boatAreaRows(input: { readonly bundleCount: number | null; readonly coastalRetrievedAt: string | null; readonly nowMs: number }): readonly BoatAreaRow[] {
  const bundles = input.bundleCount === null ? '—' : `${input.bundleCount} ${input.bundleCount === 1 ? 'bundle' : 'bundles'} imported`;
  return [
    { key: 'motor', title: 'Motor panel', subtitle: `Read-only, no control. Motor authority ${MOTOR_AUTHORITY} · PROP STATE ${PROP_STATE}` },
    // decision D5: Live sonar has no screen; its NOT BUILT ledger row lives on Garmin, said here too
    { key: 'garmin', title: 'Garmin', subtitle: `Direct Wi-Fi discovery link: ${linkOf('Direct Wi-Fi discovery')} · Live sonar ${statusOf('Live sonar / side-scan')}` },
    { key: 'sonar', title: 'Recorded sonar', subtitle: bundles },
    { key: 'weather', title: 'Coastal conditions', subtitle: refreshAge(input.coastalRetrievedAt, input.nowMs) },
  ];
}

/**
 * Developer group (F-DEV-04, decision D5): collapsed by default; Instrument sources sits
 * inside it because no real feed exists. Its words come from the sources' own link states.
 */
export interface DeveloperGroup {
  readonly title: string;
  readonly subtitle: string;
  readonly rows: readonly BoatAreaRow[];
}
export function developerGroup(expanded: boolean): DeveloperGroup {
  return {
    title: 'Developer',
    subtitle: expanded ? 'Expanded · fixture tools, no boat data' : 'Collapsed · Instrument sources, FIXTURE only',
    rows: expanded ? [{ key: 'instruments', title: 'Instrument sources', subtitle: `FIXTURE · ${sourceLinks()}` }] : [],
  };
}

/** The oldest retrieval time among sections that hold data; null when none does. */
export function oldestSectionAt(sections: readonly ({ readonly ok: true; readonly provenance: { readonly retrievedAt: string } } | { readonly ok: false })[]): string | null {
  const times = sections.flatMap((x) => (x.ok && Number.isFinite(Date.parse(x.provenance.retrievedAt)) ? [x.provenance.retrievedAt] : []));
  return times.length === 0 ? null : times.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b));
}

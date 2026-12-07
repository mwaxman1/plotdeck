import type { Category, Consent as UploadConsent, Precision } from '../sync/crew';
import { POSITION_STALE_MS, formatAge } from '../status/statusModel';

export type { Category, Precision };
export type ShareCategory = Exclude<Category, 'position'>;

/** The consent record as the crew service returns it (seconds since epoch). */
export interface ServerConsent {
  readonly publisher: boolean;
  readonly flags: Readonly<Record<Category, boolean>>;
  readonly precision: Precision | null;
  readonly expires_at: number;
  readonly revoked: boolean;
}

export interface ReceivedShare {
  readonly id: string;
  readonly category: ShareCategory;
  readonly data: { readonly label: string };
  readonly state: 'pending' | 'delivered' | 'acknowledged';
}

export interface BoatSample {
  readonly lat: number;
  readonly lon: number;
  /** age the service reported at delivery, seconds */
  readonly ageS: number;
  /** when this phone received it, epoch ms */
  readonly receivedMs: number;
}

export const CATEGORIES: readonly Category[] = ['position', 'marks', 'catches', 'route-revisions', 'check-ins', 'rendezvous'];
export const CATEGORY_LABELS: Readonly<Record<Category, string>> = {
  position: 'position',
  marks: 'marks',
  catches: 'catches',
  'route-revisions': 'route revisions',
  'check-ins': 'check-ins',
  rendezvous: 'rendezvous',
};

/** A received boat sample older than this is dropped from the list and the chart (crew.tsx history). */
export const BOAT_SAMPLE_DROP_MS = 5 * 60_000;

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (s: string): boolean => UUID.test(s);

/** Only an https origin, or http on the loopback address, with no path, query or fragment. */
export function isAcceptedServer(url: string): boolean {
  try {
    const value = new URL(url);
    return (value.protocol === 'https:' || (value.protocol === 'http:' && value.hostname === '127.0.0.1')) && value.pathname === '/' && !value.search && !value.hash;
  } catch {
    return false;
  }
}

export const SERVER_HINT = 'Accepted: an https address, or http on 127.0.0.1.';

export function consentActive(consent: ServerConsent | null, nowMs: number): consent is ServerConsent {
  return consent !== null && !consent.revoked && consent.expires_at * 1000 > nowMs;
}

/**
 * Whether a re-read consent says exactly what the held one says. The publish timer depends on
 * the consent, so a re-read that changes nothing must keep the held object: a fresh one each
 * minute would restart the timer and send at once, every CONSENT_REFRESH_MS, whatever the
 * cadence (conserve mode would publish every 60 s instead of every 2 min).
 */
export function sameConsent(a: ServerConsent | null, b: ServerConsent | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.publisher === b.publisher &&
    a.precision === b.precision &&
    a.expires_at === b.expires_at &&
    a.revoked === b.revoked &&
    CATEGORIES.every((c) => a.flags[c] === b.flags[c])
  );
}

/** The upload gate's view of the server consent (src/sync/crew.ts checks it again before every send). */
export function toUploadConsent(consent: ServerConsent | null, nowMs: number): UploadConsent {
  return {
    joined: consent !== null,
    publisher: consent?.publisher ?? false,
    flags: consent?.flags ?? (Object.fromEntries(CATEGORIES.map((c) => [c, false])) as UploadConsent['flags']),
    precision: consent?.precision ?? null,
    expiresAt: (consent?.expires_at ?? 0) * 1000,
    revokedAt: consent?.revoked === true ? nowMs : null,
  };
}

export interface PublishState {
  readonly configured: boolean;
  readonly consent: ServerConsent | null;
  /** the live boat marker is switched on */
  readonly liveOn: boolean;
  /** age of the latest own-ship fix, or null with no fix */
  readonly fixAgeMs: number | null;
  readonly nowMs: number;
  /** why the last publish attempt sent nothing (the session's `pause`), or null */
  readonly pause?: string | null;
}

/**
 * The Crew tab's first line (docs/ux 05 Crew, 07 §3). It says who receives and what leaves,
 * never that something was delivered.
 */
export function crewStateLine(s: PublishState): string {
  if (!s.configured) return 'NOT CONNECTED TO A CREW SERVICE';
  if (!consentActive(s.consent, s.nowMs)) return 'NOT IN A CREW SESSION';
  const published = CATEGORIES.filter((c) => s.consent!.flags[c] && (c !== 'position' || s.liveOn)).map((c) => CATEGORY_LABELS[c]);
  if (!s.consent.publisher || s.consent.precision === null || published.length === 0) return 'RECEIVE-ONLY · NOT PUBLISHING';
  if (s.liveOn && s.consent.precision !== 'delayed' && (s.fixAgeMs === null || s.fixAgeMs > POSITION_STALE_MS)) {
    return s.fixAgeMs === null ? 'PUBLISHING PAUSED · no position fix' : `PUBLISHING PAUSED · fix is STALE ${formatAge(s.fixAgeMs)}`;
  }
  // Delayed mode sends nothing until a fix is 15 minutes old; the line must not claim it does.
  if (s.liveOn && s.consent.precision === 'delayed' && s.pause !== null && s.pause !== undefined) {
    return 'PUBLISHING PAUSED · delayed position not yet 15 minutes old';
  }
  return `PUBLISHING ${published.join(', ')} · ${s.consent.precision}`;
}

/** Who can see what this phone sends. The development fixture exposes no member names. */
export function audienceLine(names: readonly string[] | null): string {
  return names === null || names.length === 0
    ? 'Seen by: every member of this session — names unavailable from the development fixture'
    : `Seen by: ${names.join(', ')}`;
}

export interface RecentFix {
  readonly lat: number;
  readonly lon: number;
  /** epoch seconds */
  readonly observedAt: number;
}

/**
 * Which recorded fix the live marker may send now. Exact and approximate send only a
 * current fix (≤30 s): a stale fix is never sent as current (state S04). Delayed sends a
 * fix 15–20 min old and refuses anything fresher.
 */
export function publishCandidate(
  recent: readonly RecentFix[],
  precision: Precision,
  nowMs: number,
): { readonly ok: true; readonly fix: RecentFix } | { readonly ok: false; readonly reason: string } {
  const nowS = nowMs / 1000;
  if (precision === 'delayed') {
    const fix = [...recent].reverse().find((p) => nowS - p.observedAt >= 900 && nowS - p.observedAt <= 1200);
    return fix === undefined ? { ok: false, reason: 'Live position pending: delayed mode needs a fix observed 15–20 minutes ago.' } : { ok: true, fix };
  }
  const latest = recent.at(-1);
  if (latest === undefined) return { ok: false, reason: 'Live position pending: waiting for a position fix.' };
  const ageMs = nowMs - latest.observedAt * 1000;
  if (ageMs > POSITION_STALE_MS) return { ok: false, reason: `Publishing paused: the fix is STALE ${formatAge(ageMs)}. Nothing is sent until a current fix arrives.` };
  return { ok: true, fix: latest };
}

/** Received boats still worth showing, with their age now. Nothing is interpolated. */
export function visibleBoats(markers: Readonly<Record<string, BoatSample>>, nowMs: number): readonly { readonly id: string; readonly sample: BoatSample; readonly ageMs: number }[] {
  return Object.entries(markers)
    .filter(([, s]) => nowMs - s.receivedMs < BOAT_SAMPLE_DROP_MS)
    .map(([id, sample]) => ({ id, sample, ageMs: sample.ageS * 1000 + (nowMs - sample.receivedMs) }));
}

const PRECISION_WORDS: Readonly<Record<Precision, string>> = {
  exact: 'exact: the saved point as recorded',
  approximate: 'approximate: rounded to 0.01° on this phone (about 1 km north–south)',
  delayed: 'delayed and rounded to 0.01°: sent only once the position is 15 minutes old',
};
export const precisionWords = (p: Precision): string => PRECISION_WORDS[p];

/** Live marker upload interval, normally and while conserving power (F-PWR-02). */
export const PUBLISH_EVERY_MS = 30_000;
export const PUBLISH_CONSERVE_MS = 120_000;

export type LiveMessage =
  | { readonly kind: 'position'; readonly publisherId: string; readonly sample: Omit<BoatSample, 'receivedMs'> }
  | { readonly kind: 'share'; readonly share: ReceivedShare };

const SHARE_STATES: readonly ReceivedShare['state'][] = ['pending', 'delivered', 'acknowledged'];
const SHARE_KINDS: readonly ShareCategory[] = ['marks', 'catches', 'route-revisions', 'check-ins', 'rendezvous'];

/**
 * Trust boundary for the crew live socket. A position without a valid reported age is
 * dropped, never shown as fresh: an age is a fact the service must supply (rules R4, R5).
 */
export function parseLiveMessage(raw: string): LiveMessage | null {
  let item: unknown;
  try {
    item = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof item !== 'object' || item === null) return null;
  const o = item as Record<string, unknown>;
  const data = typeof o['data'] === 'object' && o['data'] !== null ? (o['data'] as Record<string, unknown>) : null;
  if (o['kind'] === 'position') {
    const lat = data?.['lat'];
    const lon = data?.['lon'];
    const age = o['age_seconds'];
    if (typeof o['publisher_id'] !== 'string' || o['publisher_id'] === '') return null;
    if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    if (typeof age !== 'number' || !Number.isFinite(age) || age < 0) return null;
    return { kind: 'position', publisherId: o['publisher_id'], sample: { lat, lon, ageS: age } };
  }
  if (o['kind'] === 'share') {
    const category = o['category'] as ShareCategory;
    const state = (o['state'] ?? 'delivered') as ReceivedShare['state'];
    if (typeof o['id'] !== 'string' || !SHARE_KINDS.includes(category) || !SHARE_STATES.includes(state) || data === null) return null;
    return { kind: 'share', share: { id: o['id'], category, data: { label: typeof data['label'] === 'string' ? data['label'] : '' }, state } };
  }
  return null;
}

/** How often the session re-reads consent while the marker publishes, so an owner-side revoke is noticed. */
export const CONSENT_REFRESH_MS = 60_000;
/** A crew request that has not answered by now is abandoned and reported. */
export const REQUEST_TIMEOUT_MS = 15_000;

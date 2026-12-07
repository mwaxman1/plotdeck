/**
 * Share payloads are built here, before any network call. No raw library object is uploaded.
 * Limits and wire shapes come from @plotdeck/sync-contract, the same module the sync service
 * enforces, and every payload is checked against the service's own validator before it leaves.
 */
import {
  DELAY_SECONDS,
  LABEL_MAX,
  POSITION_MAX_AGE_SECONDS,
  ROUTE_POINTS_MAX,
  coarse,
  isShareCategory,
  isUuid,
  validPosition,
  validShare,
  type Category,
  type PositionPayload,
  type Precision,
  type SharePayload,
  type ShareCategory,
} from '@plotdeck/sync-contract';

export type { Category, Precision } from '@plotdeck/sync-contract';
type Point = Readonly<{ lat: number; lon: number }>;
type Fix = Point & Readonly<{ observedAt: number }>;
export type Consent = Readonly<{
  joined: boolean;
  publisher: boolean;
  flags: Readonly<Record<Category, boolean>>;
  precision: Precision | null;
  expiresAt: number;
  revokedAt: number | null;
}>;

function point(p: Point, precision: Precision): Point {
  if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon) || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) throw new Error('invalid location');
  return precision === 'exact' ? { lat: p.lat, lon: p.lon } : { lat: coarse(p.lat), lon: coarse(p.lon) };
}
/** The exact point a share at this precision would send; for the share preview (rule R14). */
export function sentPoint(p: Point, precision: Precision): Point {
  return point(p, precision);
}
function permitted(consent: Consent, category: Category, now: number): Precision {
  if (!consent.joined || !consent.publisher || !consent.flags[category] || consent.precision === null || consent.revokedAt !== null || consent.expiresAt <= now) throw new Error('sharing consent is inactive');
  return consent.precision;
}
function age(fix: Fix, precision: Precision, now: number, current: boolean): void {
  if (!Number.isSafeInteger(fix.observedAt) || fix.observedAt > Math.floor(now / 1000)) throw new Error('invalid observation time');
  if (precision === 'delayed' && now - fix.observedAt * 1000 < DELAY_SECONDS * 1000) throw new Error('delayed share is still pending');
  if (current && now - fix.observedAt * 1000 > POSITION_MAX_AGE_SECONDS[precision] * 1000) throw new Error('location too old to share');
}
/** Refuse locally anything the service would refuse, using the service's own check. */
function accepted<T>(ok: (nowSecs: number) => boolean, payload: T, now: number): T {
  if (!ok(Math.floor(now / 1000))) throw new Error('payload does not meet the sync contract');
  return payload;
}
export function preparePosition(consent: Consent, fix: Fix, now = Date.now()): PositionPayload {
  const precision = permitted(consent, 'position', now);
  age(fix, precision, now, true);
  const payload = { ...point(fix, precision), observed_at: fix.observedAt };
  return accepted((secs) => validPosition(payload, precision, secs), payload, now);
}
export function prepareShare(consent: Consent, category: ShareCategory, input: Readonly<{ label: string; fix: Fix; revision?: number; points?: readonly Point[] }>, now = Date.now()): SharePayload {
  const precision = permitted(consent, category, now);
  age(input.fix, precision, now, false);
  if (input.label.length > LABEL_MAX) throw new Error('share label too long');
  let payload: SharePayload;
  if (category === 'route-revisions') {
    if (!Number.isSafeInteger(input.revision) || !input.points?.length || input.points.length > ROUTE_POINTS_MAX) throw new Error('invalid route revision');
    payload = { label: input.label, revision: input.revision as number, points: input.points.map((p) => point(p, precision)), observed_at: input.fix.observedAt };
  } else {
    payload = { label: input.label, ...point(input.fix, precision), observed_at: input.fix.observedAt };
  }
  return accepted((secs) => validShare(category, payload, precision, secs), payload, now);
}

/** The transport accepts only output from the consent and precision gate above. */
export function createCrewSender(baseUrl: string, token: string, send: typeof fetch = fetch) {
  const origin = new URL(baseUrl);
  if ((origin.protocol !== 'https:' && !(origin.protocol === 'http:' && origin.hostname === '127.0.0.1')) || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('HTTPS origin required outside loopback');
  const post = async (path: string, data: object) => {
    const response = await send(`${origin.origin}${path}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (!response.ok) throw new Error(`crew share failed: ${response.status}`);
    return response.json();
  };
  return {
    position: (crew: string, consent: Consent, fix: Fix, now = Date.now()) => {
      if (!isUuid(crew)) throw new Error('invalid crew ID');
      return post(`/v1/crew/${crew}/positions`, preparePosition(consent, fix, now));
    },
    share: (crew: string, id: string, category: ShareCategory, consent: Consent, input: Parameters<typeof prepareShare>[2], now = Date.now()) => {
      if (!isUuid(crew) || !isUuid(id) || !isShareCategory(category)) throw new Error('invalid share route');
      return post(`/v1/crew/${crew}/shares/${category}/${id}`, prepareShare(consent, category, input, now));
    },
  };
}

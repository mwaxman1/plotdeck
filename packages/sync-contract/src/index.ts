/**
 * PlotDeck sync wire contract: the one definition of what the phone sends to the
 * sync service and what the service sends back. The phone builds payloads with
 * these limits and checks its own output with the same validators the service
 * enforces, so the two sides cannot drift. Dependency-free; runs in Hermes and Node.
 */

export const PRECISIONS = ['exact', 'approximate', 'delayed'] as const;
export type Precision = (typeof PRECISIONS)[number];

export const SHARE_CATEGORIES = ['marks', 'catches', 'route-revisions', 'check-ins', 'rendezvous'] as const;
export type ShareCategory = (typeof SHARE_CATEGORIES)[number];
export const CATEGORIES = ['position', ...SHARE_CATEGORIES] as const;
export type Category = (typeof CATEGORIES)[number];

export const LABEL_MAX = 120;
export const ROUTE_POINTS_MAX = 100;
/** A delayed share or position must be at least this old when uploaded. */
export const DELAY_SECONDS = 900;
/** A current position older than this is refused. */
export const POSITION_MAX_AGE_SECONDS: Readonly<Record<Precision, number>> = { exact: 300, approximate: 300, delayed: 1200 };
export const INVITE_MAX_SECONDS = 3600;
export const SESSION_MAX_SECONDS = 86_400;

export type Point = { lat: number; lon: number };
export type PositionPayload = Point & { observed_at: number };
export type PointSharePayload = Point & { label: string; observed_at: number };
export type RouteRevisionPayload = { label: string; revision: number; points: Point[]; observed_at: number };
export type SharePayload = PointSharePayload | RouteRevisionPayload;

// Request bodies.
export type InviteBody = { invitee_id: string; expires_in_seconds: number };
export type EnabledBody = { enabled: boolean };
export type PrecisionBody = { precision: Precision };
export type SessionBody = { expires_in_seconds: number };
export type EntityBody = { client_op_id: string; data?: unknown };

// Responses.
export type ConsentResponse = {
  joined: true;
  publisher: boolean;
  flags: Record<Category, boolean>;
  precision: Precision | null;
  expires_at: number;
  revoked: boolean;
};
export type DeliveryState = 'delivered' | 'acknowledged';
export type InboxShare = { id: string; category: ShareCategory; data: SharePayload; state: DeliveryState };
export type InboxResponse = { shares: InboxShare[] };
export type LiveFrame =
  | { kind: 'share'; id: string; category: ShareCategory; data: SharePayload; state: 'delivered' }
  | { kind: 'position'; publisher_id: string; data: PositionPayload; age_seconds: number };

/** Two decimal places: roughly 1 km of latitude; longitude varies by latitude. */
export const coarse = (n: number): number => Math.round(n * 100) / 100;

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
export const isPrecision = (v: unknown): v is Precision => (PRECISIONS as readonly unknown[]).includes(v);
export const isShareCategory = (v: unknown): v is ShareCategory => (SHARE_CATEGORIES as readonly unknown[]).includes(v);

const isWholeSeconds = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/** A plain object with exactly these keys, no more and no fewer. */
export function hasExactKeys(v: unknown, keys: readonly string[]): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const own = Object.keys(v);
  return own.length === keys.length && keys.every((k) => own.includes(k));
}

/** In range and, unless exact, already rounded to `coarse` before upload. */
export function validPoint(lat: unknown, lon: unknown, rounded: boolean): boolean {
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return false;
  const onGrid = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-7;
  return !rounded || (onGrid(lat) && onGrid(lon));
}

function heldLongEnough(at: number, precision: Precision, nowSecs: number): boolean {
  return at <= nowSecs && (precision !== 'delayed' || at <= nowSecs - DELAY_SECONDS);
}

/** What the service accepts at `/v1/crew/{crew}/positions`. */
export function validPosition(data: unknown, precision: Precision, nowSecs: number): data is PositionPayload {
  if (!hasExactKeys(data, ['lat', 'lon', 'observed_at'])) return false;
  const at = data['observed_at'];
  return (
    isWholeSeconds(at) &&
    heldLongEnough(at, precision, nowSecs) &&
    at >= nowSecs - POSITION_MAX_AGE_SECONDS[precision] &&
    validPoint(data['lat'], data['lon'], precision !== 'exact')
  );
}

/** What the service accepts at `/v1/crew/{crew}/shares/{category}/{id}`. Extra fields (EXIF and the like) are refused. */
export function validShare(category: ShareCategory, data: unknown, precision: Precision, nowSecs: number): data is SharePayload {
  const route = category === 'route-revisions';
  if (!hasExactKeys(data, route ? ['label', 'revision', 'points', 'observed_at'] : ['label', 'lat', 'lon', 'observed_at'])) return false;
  const label = data['label'];
  const at = data['observed_at'];
  if (typeof label !== 'string' || label.length > LABEL_MAX || !isWholeSeconds(at) || !heldLongEnough(at, precision, nowSecs)) return false;
  const rounded = precision !== 'exact';
  if (!route) return validPoint(data['lat'], data['lon'], rounded);
  const points = data['points'];
  return (
    isWholeSeconds(data['revision']) &&
    Array.isArray(points) &&
    points.length > 0 &&
    points.length <= ROUTE_POINTS_MAX &&
    points.every((p: unknown) => hasExactKeys(p, ['lat', 'lon']) && validPoint(p['lat'], p['lon'], rounded))
  );
}

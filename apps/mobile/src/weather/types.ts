/** Provider-agnostic envelope: every displayed weather/tide/current value travels with this. */
export interface Provenance {
  readonly provider: 'NWS' | 'NOAA CO-OPS';
  readonly product: string;
  /** request URL (or product URL) the value came from */
  readonly source: string;
  readonly issuedAt: string | null;
  readonly validFrom: string | null;
  /** after this instant the value is expired and never rendered as current */
  readonly validUntil: string | null;
  /** null for forecasts and predictions: they are not observations */
  readonly observedAt: string | null;
  readonly retrievedAt: string;
  readonly coverage: string;
  readonly units: string;
  readonly directionConvention: string | null;
  readonly datum: string | null;
  readonly station: string | null;
  readonly bin: string | null;
}

/** One provider section: either data with provenance, or an explicit failure with a reason. */
export type Section<T> =
  | { readonly ok: true; readonly data: T; readonly provenance: Provenance }
  | { readonly ok: false; readonly reason: string; readonly attemptedAt: string; readonly source: string | null };

export type Freshness = 'current' | 'expired' | 'validity unknown';

/** Pure function of the clock; connectivity never enters into it. */
export function freshness(p: Pick<Provenance, 'validUntil'>, nowMs: number): Freshness {
  if (p.validUntil === null) return 'validity unknown';
  return Date.parse(p.validUntil) > nowMs ? 'current' : 'expired';
}

export function ageLabel(iso: string, nowMs: number): string {
  const minutes = Math.max(0, Math.floor((nowMs - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `${minutes} min old`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h old`;
  return `${Math.floor(minutes / 1440)} d old`;
}

export type RecordLike = Record<string, unknown>;
export const record = (value: unknown): RecordLike | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as RecordLike : null;
export const string = (value: unknown): string | null => typeof value === 'string' && value.length > 0 ? value : null;
export const numeric = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
};

/**
 * ISO 8601 with an explicit zone (`Z` or `±hh:mm`) only. A zoneless timestamp would be read
 * in the phone's zone by `Date.parse`, silently shifting it, so it is rejected.
 */
export function parseZonedIso(value: unknown): string | null {
  const s = string(value);
  if (s === null || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(s)) return null;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** CO-OPS `time_zone=gmt` rows are `YYYY-MM-DD HH:mm` in UTC; the zone is the request's, stated here. */
export function parseCoopsGmt(value: unknown): string | null {
  const s = string(value);
  return s !== null && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(s) ? parseZonedIso(`${s.replace(' ', 'T')}:00Z`) : null;
}

/** Local wall clock with its zone abbreviation, so the two 01:30s of a fall-back night differ. */
export function formatLocal(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZoneName: 'short',
  }).format(new Date(iso));
}

export const MAX_PROVIDER_BYTES = 1_500_000;
/** CO-OPS station lists are national (current predictions measured 3.75 MB on 2026-09-28). */
export const MAX_METADATA_BYTES = 5_000_000;

export async function boundedJson(url: string, signal?: AbortSignal, maxBytes = MAX_PROVIDER_BYTES): Promise<unknown> {
  const response = await fetch(url, { signal: signal ?? null, headers: { Accept: 'application/geo+json, application/json', 'User-Agent': 'PlotDeck/0.1 (personal marine planner)' } });
  if (!response.ok) throw new Error(`Provider HTTP ${response.status}`);
  const length = numeric(response.headers.get('content-length'));
  if (length !== null && length > maxBytes) throw new Error('Provider response exceeds size limit');
  const body = await response.text();
  if (body.length > maxBytes) throw new Error('Provider response exceeds size limit');
  return JSON.parse(body) as unknown;
}

export type JsonFetch = (url: string, maxBytes?: number) => Promise<unknown>;

/** Every provenance field as display lines; a missing clock or reference reads "—" rather than disappearing. */
export function provenanceLines(p: Provenance, nowMs: number, timeZone?: string): readonly string[] {
  const at = (iso: string | null) => iso === null ? '—' : formatLocal(iso, timeZone);
  return [
    `${p.provider} · ${p.product}`,
    `Issued ${at(p.issuedAt)} · valid ${at(p.validFrom)} to ${at(p.validUntil)} (${freshness(p, nowMs)})`,
    `Observed ${p.observedAt === null ? '— (forecast/prediction, not an observation)' : at(p.observedAt)} · retrieved ${at(p.retrievedAt)}, ${ageLabel(p.retrievedAt, nowMs)}`,
    `Coverage: ${p.coverage} · units: ${p.units}`,
    ...(p.directionConvention === null ? [] : [`Direction: ${p.directionConvention}`]),
    ...(p.datum === null && p.station === null && p.bin === null ? [] : [[p.datum === null ? null : `Datum ${p.datum}`, `station ${p.station ?? '—'}`, p.bin].filter((x) => x !== null).join(' · ')]),
    `Source: ${p.source}`,
  ];
}

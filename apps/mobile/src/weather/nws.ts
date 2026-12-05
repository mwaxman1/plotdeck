/** NWS adapters: gridpoint series, active alerts, Coastal Waters Forecast (CWF) zone text. */
import { numeric, parseZonedIso, record, string, type Provenance, type Section } from './types';

export interface GridValue {
  readonly validFrom: string;
  readonly validUntil: string;
  readonly value: number;
}

export interface CoastalAlert {
  readonly id: string;
  readonly provider: 'NWS';
  readonly headline: string;
  readonly severity: string;
  readonly messageType: string;
  readonly issuedAt: string | null;
  readonly expiresAt: string | null;
  /** ids of earlier messages this one updates or cancels (NWS `references`) */
  readonly references: readonly string[];
  /** set when an earlier response returned this alert and a later one did not */
  readonly droppedAt?: string;
}

export interface ZoneForecast {
  readonly zone: string;
  readonly name: string;
  readonly text: string;
}

export type GridField = 'windSpeed' | 'windDirection' | 'waveHeight';
export const NWS_ORIGIN = 'https://api.weather.gov';
/** App policy, not provider data: an alert response older than this is shown as stale. */
export const ALERT_RESPONSE_MAX_AGE_MS = 30 * 60_000;

const DIRECTION: Record<GridField, string | null> = {
  windSpeed: null,
  windDirection: 'degrees true, direction the wind blows from (NWS)',
  waveHeight: null,
};

/** ISO 8601 duration as used by NWS validTime (`PT3H`, `P5DT1H`). */
export function durationMs(value: string): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(value);
  if (m === null || value === 'P' || value.endsWith('T')) return null;
  return ((Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0)) * 60_000;
}

/** Each NWS grid value covers `start/duration`; both ends are kept so expiry is exact. */
export function parseGridSeries(grid: unknown, field: GridField): { readonly unit: string | null; readonly values: readonly GridValue[] } {
  const spec = record(record(record(grid)?.['properties'])?.[field]);
  const unit = string(spec?.['uom']);
  const values = spec?.['values'];
  if (!Array.isArray(values)) return { unit, values: [] };
  return { unit, values: values.slice(0, 200).flatMap((item) => {
    const row = record(item);
    const [start, span] = (string(row?.['validTime']) ?? '').split('/');
    const validFrom = parseZonedIso(start);
    const ms = span === undefined ? null : durationMs(span);
    const value = numeric(row?.['value']);
    return validFrom === null || ms === null || value === null ? []
      : [{ validFrom, validUntil: new Date(Date.parse(validFrom) + ms).toISOString(), value }];
  }) };
}

export function gridSection(grid: unknown, field: GridField, source: string, retrievedAt: string): Section<readonly GridValue[]> {
  const { unit, values } = parseGridSeries(grid, field);
  if (values.length === 0) return { ok: false, reason: `NWS grid has no usable ${field} values`, attemptedAt: retrievedAt, source };
  const provenance: Provenance = {
    provider: 'NWS', product: `Gridpoint forecast · ${field}`, source,
    issuedAt: parseZonedIso(record(record(grid)?.['properties'])?.['updateTime']),
    validFrom: values[0]!.validFrom, validUntil: values[values.length - 1]!.validUntil,
    observedAt: null, retrievedAt, coverage: `NWS grid cell ${new URL(source).pathname.replace('/gridpoints/', '')}`,
    units: unit ?? 'unknown (provider omitted uom)', directionConvention: DIRECTION[field], datum: null, station: null, bin: null,
  };
  return { ok: true, data: values, provenance };
}

/** The grid value whose interval contains `now`; never an earlier, expired one. */
export function valueAt(values: readonly GridValue[], nowMs: number): GridValue | null {
  return values.find((v) => Date.parse(v.validFrom) <= nowMs && nowMs < Date.parse(v.validUntil)) ?? null;
}

export function parseActiveAlerts(payload: unknown): readonly CoastalAlert[] {
  const features = record(payload)?.['features'];
  if (!Array.isArray(features)) throw new Error('NWS alert response has no feature list');
  return features.slice(0, 50).flatMap((feature) => {
    const source = record(feature);
    const props = record(source?.['properties']);
    const id = string(source?.['id']) ?? string(props?.['id']);
    const headline = string(props?.['headline']) ?? string(props?.['event']);
    if (id === null || headline === null) return [];
    const refs = props?.['references'];
    const references = (Array.isArray(refs) ? refs.slice(0, 50) : []).flatMap((r) =>
      [string(record(r)?.['identifier']), string(record(r)?.['@id'])].filter((x): x is string => x !== null));
    return [{ id, provider: 'NWS' as const, headline, severity: string(props?.['severity']) ?? 'Unknown', messageType: string(props?.['messageType']) ?? 'unknown',
      issuedAt: parseZonedIso(props?.['sent']), expiresAt: parseZonedIso(props?.['expires']), references }];
  });
}

export function alertsSection(payload: unknown, source: string, retrievedAt: string): Section<readonly CoastalAlert[]> {
  const alerts = parseActiveAlerts(payload);
  return { ok: true, data: alerts, provenance: {
    provider: 'NWS', product: 'Active alerts for point', source,
    issuedAt: parseZonedIso(record(payload)?.['updated']), validFrom: retrievedAt,
    validUntil: new Date(Date.parse(retrievedAt) + ALERT_RESPONSE_MAX_AGE_MS).toISOString(),
    observedAt: null, retrievedAt, coverage: 'Alerts intersecting the pilot point', units: 'n/a',
    directionConvention: null, datum: null, station: null, bin: null,
  } };
}

/** Newest product URL from `/products/types/CWF/locations/{cwa}`; only NWS origins are followed. */
export function latestProductUrl(list: unknown): string | null {
  const graph = record(list)?.['@graph'];
  const url = Array.isArray(graph) ? string(record(graph[0])?.['@id']) : null;
  return url !== null && new URL(url).origin === NWS_ORIGIN ? url : null;
}

/** Expands a UGC header (`AMZ150-290315-`, `AMZ135>137-152-290315-`) and checks one zone. */
export function ugcCovers(line: string, zone: string): boolean {
  const tokens = line.replace(/-$/, '').split('-').slice(0, -1);
  let prefix = '';
  return tokens.some((raw) => {
    const m = /^([A-Z]{2}[CZ])?(\d{3})(?:>(\d{3}))?$/.exec(raw);
    if (m === null) return false;
    prefix = m[1] ?? prefix;
    const lo = Number(m[2]);
    const hi = m[3] === undefined ? lo : Number(m[3]);
    const n = Number(zone.slice(3));
    return prefix === zone.slice(0, 3) && n >= lo && n <= hi;
  });
}

/** UGC expiry `DDHHMM` is UTC and relative to the issuance month. */
export function ugcExpiry(line: string, issuedAt: string): string | null {
  const m = /-(\d{2})(\d{2})(\d{2})-$/.exec(line);
  if (m === null) return null;
  const issued = new Date(issuedAt);
  const day = Number(m[1]);
  const month = issued.getUTCMonth() + (day < issued.getUTCDate() ? 1 : 0);
  return new Date(Date.UTC(issued.getUTCFullYear(), month, day, Number(m[2]), Number(m[3]))).toISOString();
}

export function zoneForecastSection(product: unknown, zone: string, source: string, retrievedAt: string): Section<ZoneForecast> {
  const root = record(product);
  const text = string(root?.['productText']);
  const issuedAt = parseZonedIso(root?.['issuanceTime']);
  const fail = (reason: string): Section<ZoneForecast> => ({ ok: false, reason, attemptedAt: retrievedAt, source });
  if (text === null || issuedAt === null) return fail('CWF product missing text or issuance time');
  for (const segment of text.split('$$')) {
    const lines = segment.trim().split('\n').map((l) => l.trimEnd());
    const ugc = lines[0] ?? '';
    if (!/^[A-Z]{2}Z\d{3}.*-\d{6}-$/.test(ugc) || !ugcCovers(ugc, zone)) continue;
    const timeLine = lines.findIndex((l) => /^\d{3,4} (AM|PM) /.test(l));
    if (timeLine < 1) return fail(`CWF segment for ${zone} has no issue-time line`);
    return { ok: true, data: { zone, name: lines.slice(1, timeLine).join(' ').replace(/-$/, ''), text: lines.slice(timeLine + 1).join('\n').trim() },
      provenance: { provider: 'NWS', product: `${string(root?.['productName']) ?? 'Coastal Waters Forecast'} (${string(root?.['productCode']) ?? 'CWF'})`,
        source, issuedAt, validFrom: issuedAt, validUntil: ugcExpiry(ugc, issuedAt), observedAt: null, retrievedAt,
        coverage: `Marine zone ${zone}`, units: 'as written (kt, ft, seconds)', directionConvention: 'wind: direction blowing from; waves: direction coming from (NWS text)',
        datum: null, station: null, bin: null } };
  }
  return fail(`Zone ${zone} is not in the latest CWF product`);
}

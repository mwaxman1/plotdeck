/** Read-only coastal conditions. Provider fields are never used as route or motor authority. */
import { OREGON_INLET_STATION, currentSection, currentUrl, tideSection, tideUrl, type CurrentPrediction, type StationRef, type TidePrediction } from './coops';
import { NWS_ORIGIN, alertsSection, gridSection, latestProductUrl, zoneForecastSection, type CoastalAlert, type GridValue, type ZoneForecast } from './nws';
import { carryDroppedAlerts } from './alerts';
import { record, string, type JsonFetch, type Section } from './types';

export interface StationSelection {
  readonly tide: StationRef;
  /** null until the user picks a CO-OPS current-prediction station */
  readonly current: StationRef | null;
}

export interface CoastalSnapshot {
  readonly version: 2;
  readonly region: 'obx-ne-nc';
  readonly point: { readonly lat: number; readonly lon: number };
  readonly retrievedAt: string;
  readonly windSpeed: Section<readonly GridValue[]>;
  readonly windDirection: Section<readonly GridValue[]>;
  readonly waveHeight: Section<readonly GridValue[]>;
  readonly marineZone: Section<ZoneForecast>;
  readonly alerts: Section<readonly CoastalAlert[]>;
  readonly tides: Section<readonly TidePrediction[]>;
  readonly currents: Section<readonly CurrentPrediction[]>;
}

export const SECTION_KEYS = ['windSpeed', 'windDirection', 'waveHeight', 'marineZone', 'alerts', 'tides', 'currents'] as const;
export const OBX_POINT = Object.freeze({ lat: 35.795, lon: -75.5483 });
export const DEFAULT_STATIONS: StationSelection = Object.freeze({ tide: OREGON_INLET_STATION, current: null });

const message = (cause: unknown) => cause instanceof Error ? cause.message : String(cause);
const settle = async <T>(work: () => Promise<Section<T>>, attemptedAt: string, source: string | null): Promise<Section<T>> => {
  try { return await work(); } catch (cause) { return { ok: false, reason: message(cause), attemptedAt, source }; }
};
const trusted = (url: string | null): string | null => url !== null && new URL(url).origin === NWS_ORIGIN ? url : null;

/** Each provider and product fails on its own; a failure is a visible section, never an all-clear. */
export async function loadCoastal(fetchJson: JsonFetch, stations: StationSelection, now = new Date()): Promise<CoastalSnapshot> {
  const at = now.toISOString();
  const point = OBX_POINT;
  const pointUrl = `${NWS_ORIGIN}/points/${point.lat},${point.lon}`;
  const alertsUrl = `${NWS_ORIGIN}/alerts/active?point=${point.lat},${point.lon}`;
  const nwsPoint = fetchJson(pointUrl).then((p) => {
    const props = record(record(p)?.['properties']);
    const grid = trusted(string(props?.['forecastGridData']));
    if (grid === null) throw new Error('NWS did not provide a trusted coastal grid endpoint');
    const zone = string(props?.['forecastZone'])?.split('/').pop() ?? null;
    const cwa = string(props?.['cwa']);
    return { grid, zone, cwa };
  });
  nwsPoint.catch(() => undefined);
  const grid = nwsPoint.then(async ({ grid }) => ({ grid, body: await fetchJson(grid) }));
  grid.catch(() => undefined);
  const gridField = (field: 'windSpeed' | 'windDirection' | 'waveHeight') =>
    settle(async () => { const g = await grid; return gridSection(g.body, field, g.grid, at); }, at, pointUrl);
  const tUrl = tideUrl(stations.tide, now);
  const cUrl = stations.current === null ? null : currentUrl(stations.current, now);
  const [windSpeed, windDirection, waveHeight, marineZone, alerts, tides, currents] = await Promise.all([
    gridField('windSpeed'), gridField('windDirection'), gridField('waveHeight'),
    settle(async () => {
      const { zone, cwa } = await nwsPoint;
      if (zone === null || cwa === null || !/^[A-Z]{3}$/.test(cwa)) throw new Error('NWS point has no forecast zone/office');
      const productUrl = latestProductUrl(await fetchJson(`${NWS_ORIGIN}/products/types/CWF/locations/${cwa}`));
      if (productUrl === null) throw new Error(`No trusted Coastal Waters Forecast listed for ${cwa}`);
      return zoneForecastSection(await fetchJson(productUrl), zone, productUrl, at);
    }, at, pointUrl),
    settle(async () => alertsSection(await fetchJson(alertsUrl), alertsUrl, at), at, alertsUrl),
    settle(async () => tideSection(await fetchJson(tUrl), stations.tide, tUrl, at), at, tUrl),
    stations.current === null || cUrl === null
      ? Promise.resolve<Section<readonly CurrentPrediction[]>>({ ok: false, reason: 'No CO-OPS current-prediction station selected', attemptedAt: at, source: null })
      : settle(async () => currentSection(await fetchJson(cUrl), stations.current!, cUrl, at), at, cUrl),
  ]);
  return { version: 2, region: 'obx-ne-nc', point, retrievedAt: at, windSpeed, windDirection, waveHeight, marineZone, alerts, tides, currents };
}

/**
 * A failed refresh keeps the earlier cached section (still carrying its own, older
 * retrieval clock) instead of blanking it; other providers' fresh sections replace theirs.
 * Alerts the fresh response no longer returns are carried as dropped (see alerts.ts).
 */
export function mergeSnapshot(prev: CoastalSnapshot | null, next: CoastalSnapshot): CoastalSnapshot {
  if (prev === null) return next;
  const merged: Record<string, unknown> = { ...next };
  for (const key of SECTION_KEYS) if (!next[key].ok && prev[key].ok) merged[key] = prev[key];
  if (next.alerts.ok) merged['alerts'] = carryDroppedAlerts(prev.alerts, next.alerts, next.retrievedAt);
  return merged as unknown as CoastalSnapshot;
}

/** Slack comes only from CO-OPS current predictions; a high or low tide is never slack. */
export function nextSlack(snapshot: CoastalSnapshot, nowMs: number): CurrentPrediction | null {
  if (!snapshot.currents.ok) return null;
  return snapshot.currents.data.find((c) => c.phase === 'slack' && Date.parse(c.at) >= nowMs) ?? null;
}

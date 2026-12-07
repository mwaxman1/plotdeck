import type { CoastalSnapshot, StationSelection } from '../weather/coastal';
import { alertSummary, type AlertSummary } from '../weather/alerts';
import { tidesFor } from '../weather/coops';
import { valueAt, type GridValue } from '../weather/nws';
import { ageLabel, formatLocal, freshness, type Section } from '../weather/types';

/** The sentence Coastal conditions shows with nothing cached (S01); no forecast or all-clear is implied. */
export const NO_CACHED_CONDITIONS = 'No cached conditions yet. Connect to the internet and refresh. No forecast or all-clear is implied.';

export interface WeatherSheetModel {
  /** set (and nothing else meaningful) when no snapshot is cached */
  readonly empty: string | null;
  readonly alerts: { readonly kind: AlertSummary['kind']; readonly text: string; readonly entries: readonly string[] } | null;
  /** headline of the marine zone forecast with its age; the forecast text itself stays on Coastal conditions */
  readonly zone: readonly string[];
  readonly conditions: readonly string[];
  readonly tides: readonly string[];
}

const age = (s: Section<unknown>, now: number) => (s.ok ? `${s.provenance.provider} · ${ageLabel(s.provenance.retrievedAt, now)}` : 'not retrieved');

function gridLine(label: string, s: Section<readonly GridValue[]>, now: number, tz: string | undefined): string {
  if (!s.ok) return `${label}: — (unavailable) · ${age(s, now)}`;
  const v = freshness(s.provenance, now) === 'expired' ? null : valueAt(s.data, now);
  if (v === null) return `${label}: — (no current period) · ${age(s, now)}`;
  return `${label}: ${v.value} ${s.provenance.units} · until ${formatLocal(v.validUntil, tz)} · ${age(s, now)}`;
}

/**
 * What the Chart weather sheet says, from the cached snapshot only: alerts first, the marine zone
 * headline, current wind and wave values and the next tide events, each with its age and source.
 * No network is involved here, and no combination of values is ever read as an all-clear.
 */
export function weatherSheetModel(snapshot: CoastalSnapshot | null, stations: StationSelection, now: number, tz?: string): WeatherSheetModel {
  if (snapshot === null) return { empty: NO_CACHED_CONDITIONS, alerts: null, zone: [], conditions: [], tides: [] };
  const a = alertSummary(snapshot.alerts, now);
  const entries = a.entries.map(({ alert, state }) => `${state.toUpperCase()} · ${alert.severity}: ${alert.headline} · expires ${alert.expiresAt === null ? '—' : formatLocal(alert.expiresAt, tz)}`);
  const z = snapshot.marineZone;
  const zone = !z.ok
    ? [`Marine zone forecast unavailable (${z.reason}).`]
    : [
        `${z.data.zone} ${z.data.name} · ${age(z, now)}`,
        ...(freshness(z.provenance, now) === 'expired' ? [`Expired ${formatLocal(z.provenance.validUntil!, tz)}; the forecast text is withheld.`] : []),
      ];
  const t = tidesFor(snapshot.tides, stations.tide);
  const next = t.ok ? t.data.filter((p) => Date.parse(p.at) >= now - 60_000).slice(0, 2) : [];
  const tides = !t.ok
    ? [`Tide predictions unavailable (${t.reason}).`]
    : next.length === 0
      ? ['All cached tide predictions are in the past; refresh in Coastal conditions.']
      : [
          `${stations.tide.name} · ${age(t, now)}`,
          ...next.map((p) => `${p.type === 'H' ? 'High water' : 'Low water'} · ${formatLocal(p.at, tz)} · ${p.heightM.toFixed(2)} ${t.provenance.units} ${t.provenance.datum ?? ''}`.trim()),
        ];
  return {
    empty: null,
    alerts: { kind: a.kind, text: a.text, entries },
    zone,
    conditions: [gridLine('Wind speed', snapshot.windSpeed, now, tz), gridLine('Wind direction', snapshot.windDirection, now, tz), gridLine('Wave height', snapshot.waveHeight, now, tz)],
    tides,
  };
}

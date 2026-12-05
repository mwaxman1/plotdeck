import { Stack } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { formatDistance, type LatLon } from '../src/geo';
import { DEFAULT_STATIONS, OBX_POINT, loadCoastal, mergeSnapshot, nextSlack, type CoastalSnapshot, type StationSelection } from '../src/weather/coastal';
import { STATION_LIST_URL, nearestStations, parseStations, tidesFor, type StationKind, type StationRef } from '../src/weather/coops';
import { alertSummary } from '../src/weather/alerts';
import { valueAt, type GridValue } from '../src/weather/nws';
import { MAX_METADATA_BYTES, ageLabel, boundedJson, formatLocal, freshness, provenanceLines, type Section } from '../src/weather/types';
import { createCoastalCache } from '../src/weather/cache';
import { openLocalDb } from '../src/db/expoSqlite';
import { useApp } from '../src/state/AppState';
import { useNow, usePosition } from '../src/state/Position';
import { PALETTES, type Palette } from '../src/theme/palette';
import { AppButton, Body, Heading, Notice, OptionButton, Panel, Row, Screen, Section as SectionHeading, SecondaryText } from '../src/ui/Blocks';
import { formatAge } from '../src/status/statusModel';
import { BackRow } from '../src/ui/BackRow';

const when = (iso: string) => formatLocal(iso);

function Provenance({ section, now, palette }: { section: Section<unknown>; now: number; palette: Palette }) {
  if (!section.ok) return <Notice text={{ kind: 'unavailable', reason: section.reason }} palette={palette} />;
  return <>{provenanceLines(section.provenance, now).map((line) => <SecondaryText key={line} palette={palette}>{line}</SecondaryText>)}</>;
}

/** Only a value whose own interval contains now, from a section that has not expired. */
function gridRow(label: string, section: Section<readonly GridValue[]>, now: number, palette: Palette) {
  const value = section.ok && freshness(section.provenance, now) !== 'expired' ? valueAt(section.data, now) : null;
  const reason = !section.ok ? 'unavailable' : value === null ? 'no current period (expired or not covered)' : null;
  return <Row label={label} value={value === null ? `— (${reason})` : `${value.value} ${section.ok ? section.provenance.units : ''} · until ${when(value.validUntil)}`} palette={palette} />;
}

type Nearby = Record<StationKind, readonly { readonly station: StationRef; readonly distanceM: number }[]>;

export default function WeatherScreen() {
  const { settings } = useApp();
  const { fix } = usePosition();
  const palette = PALETTES[settings.palette];
  const cache = useMemo(() => createCoastalCache(openLocalDb()), []);
  const [snapshot, setSnapshot] = useState<CoastalSnapshot | null>(() => cache.get());
  const [stations, setStations] = useState<StationSelection>(() => cache.getStations(DEFAULT_STATIONS));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nearby, setNearby] = useState<Nearby | null>(null);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [nearbyFrom, setNearbyFrom] = useState<string>('');
  const [picker, setPicker] = useState(false);
  const now = useNow(30_000);

  async function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try { return await work(controller.signal); } finally { clearTimeout(timer); }
  }

  async function refresh() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await withTimeout((signal) => loadCoastal((url, max) => boundedJson(url, signal, max), stations));
      const merged = mergeSnapshot(snapshot, data);
      cache.put(merged);
      setSnapshot(merged);
    } catch (cause) {
      setError(`Update failed. ${cause instanceof Error ? cause.message : String(cause)} Cached data, if present, remains visible with its age.`);
    } finally {
      setLoading(false);
    }
  }

  async function findStations() {
    if (loading) return;
    setLoading(true);
    setNearbyError(null);
    const from: LatLon = fix ?? OBX_POINT;
    try {
      const [tide, current] = await withTimeout((signal) => Promise.all([
        boundedJson(STATION_LIST_URL.tide, signal, MAX_METADATA_BYTES).then((p) => parseStations(p, 'tide')),
        boundedJson(STATION_LIST_URL.current, signal, MAX_METADATA_BYTES).then((p) => parseStations(p, 'current')),
      ]));
      setNearby({ tide: nearestStations(tide, from, 8), current: nearestStations(current, from, 8) });
      setNearbyFrom(fix === null ? 'the Oregon Inlet pilot point (no position fix)' : `your last position fix (${formatAge(Date.now() - Date.parse(fix.observedAt))} old)`);
    } catch (cause) {
      setNearbyError(`CO-OPS station list unavailable. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setLoading(false);
    }
  }

  function choose(station: StationRef) {
    const next = station.kind === 'tide' ? { ...stations, tide: station } : { ...stations, current: station };
    cache.putStations(next, new Date().toISOString());
    setStations(next);
  }

  const stationLabel = (s: StationRef, distanceM: number) =>
    `${s.name} · ${s.id}${s.bin === null ? '' : ` bin ${s.bin}${s.depthM === null ? '' : ` (${s.depthM} m)`}`} · type ${s.type} · ${formatDistance(distanceM, settings.units.distance)}`;
  const isSelected = (s: StationRef) => {
    const cur = s.kind === 'tide' ? stations.tide : stations.current;
    return cur !== null && cur.id === s.id && cur.bin === s.bin;
  };

  const alerts = snapshot === null ? null : alertSummary(snapshot.alerts, now);
  const tides = snapshot === null ? null : tidesFor(snapshot.tides, stations.tide);
  const currents = snapshot?.currents ?? null;
  const currentsMatch = currents?.ok === true && stations.current !== null && currents.provenance.station === stations.current.id;
  const slack = snapshot === null || !currentsMatch ? null : nextSlack(snapshot, now);
  const zone = snapshot?.marineZone ?? null;
  return (
    <>
      <Stack.Screen options={{ title: 'Coastal conditions' }} />
      <Screen>
        <BackRow to="Boat" palette={palette} />
        <Heading palette={palette}>Outer Banks conditions</Heading>
        <Notice text="Planning information only. Check current official forecasts, alerts and local conditions before departure. Weather never controls a route or motor." palette={palette} />
        <SecondaryText palette={palette}>Forecast point: Oregon Inlet Marina, NC (35.795, −75.5483). Forecasts apply to that point and its marine zone, not automatically to your boat.</SecondaryText>
        <AppButton label={loading ? 'Updating…' : 'Refresh NOAA / NWS data'} icon="refresh" disabled={loading} onPress={() => void refresh()} palette={palette} tone="primary" />
        {loading ? <SecondaryText palette={palette}>Waiting for providers.</SecondaryText> : null}
        {error !== null ? <Notice text={error} palette={palette} /> : null}

        {snapshot === null ? (
          <Notice text="No cached conditions yet. Connect to the internet and refresh. No forecast or all-clear is implied." palette={palette} />
        ) : (
          <>
            <Panel palette={palette}>
              <SectionHeading palette={palette}>Data age</SectionHeading>
              <Row label="Last refresh" value={`${when(snapshot.retrievedAt)} · ${ageLabel(snapshot.retrievedAt, now)}`} palette={palette} />
              <SecondaryText palette={palette}>Each section keeps its own retrieval time. A section whose refresh failed keeps its older cached value, labelled with that older time. Values expire on their own validity clock whether or not you are online.</SecondaryText>
            </Panel>

            <Panel palette={palette}>
              <SectionHeading palette={palette}>NWS active alert response</SectionHeading>
              {alerts === null ? null : alerts.kind === 'unknown' || alerts.kind === 'stale' ? <Notice text={alerts.text} palette={palette} /> : <SecondaryText palette={palette}>{alerts.text}</SecondaryText>}
              {alerts?.entries.map(({ alert: a, state }) => (
                <SecondaryText key={a.id} palette={palette}>
                  {state.toUpperCase()} · {a.severity}: {a.headline} · {a.provider ?? 'NWS'} issued {a.issuedAt === null ? '—' : when(a.issuedAt)} · expires {a.expiresAt === null ? '—' : when(a.expiresAt)}
                </SecondaryText>
              ))}
              <Provenance section={snapshot.alerts} now={now} palette={palette} />
            </Panel>

            <Panel palette={palette}>
              <SectionHeading palette={palette}>Marine zone forecast{zone?.ok ? ` · ${zone.data.zone} ${zone.data.name}` : ''}</SectionHeading>
              {zone === null ? null : !zone.ok ? null : freshness(zone.provenance, now) === 'expired'
                ? <Notice text={`Expired ${when(zone.provenance.validUntil!)}; the forecast text is withheld. Refresh for the current product.`} palette={palette} />
                : <SecondaryText palette={palette}>{zone.data.text}</SecondaryText>}
              {zone === null ? null : <Provenance section={zone} now={now} palette={palette} />}
            </Panel>

            <Panel palette={palette}>
              <SectionHeading palette={palette}>Tide predictions · {stations.tide.name}</SectionHeading>
              {tides === null || !tides.ok ? null : tides.data.filter((t) => Date.parse(t.at) >= now - 60_000).slice(0, 6).map((t) => (
                <Row key={`${t.at}-${t.type}`} label={`${t.type === 'H' ? 'High water' : 'Low water'} · ${when(t.at)}`} value={`${t.heightM.toFixed(2)} ${tides.provenance.units} ${tides.provenance.datum}`} palette={palette} />
              ))}
              {tides?.ok === true && !tides.data.some((t) => Date.parse(t.at) >= now - 60_000) ? <Notice text="All cached tide predictions are in the past; refresh." palette={palette} /> : null}
              {tides === null ? null : <Provenance section={tides} now={now} palette={palette} />}
              <SecondaryText palette={palette}>High or low water is not slack current. Slack times come only from CO-OPS current predictions below.</SecondaryText>
            </Panel>

            <Panel palette={palette}>
              <SectionHeading palette={palette}>Current predictions{stations.current === null ? '' : ` · ${stations.current.name}`}</SectionHeading>
              {currents === null ? null : !currentsMatch && currents.ok
                ? <Notice text="Cached currents are for a different station; refresh." palette={palette} />
                : currents.ok ? (
                  <>
                    <Row label="Next slack (as predicted)" value={slack === null ? '— (none in cached window)' : when(slack.at)} palette={palette} />
                    {currents.data.filter((c) => Date.parse(c.at) >= now - 60_000).slice(0, 8).map((c) => (
                      <Row key={c.at} label={`${c.phase === 'unknown' ? 'Phase not stated' : c.phase[0]!.toUpperCase() + c.phase.slice(1)} · ${when(c.at)}`}
                        value={`${c.speed === null ? '—' : c.speed} ${currents.provenance.units.replace('speed ', '')}${c.directionDeg === null ? '' : ` toward ${c.directionDeg}°T`}`} palette={palette} />
                    ))}
                  </>
                ) : null}
              {currents === null ? null : <Provenance section={currents} now={now} palette={palette} />}
            </Panel>

            <Panel palette={palette}>
              <SectionHeading palette={palette}>Forecast grid (value for the current period)</SectionHeading>
              {gridRow('Wind speed', snapshot.windSpeed, now, palette)}
              {gridRow('Wind direction', snapshot.windDirection, now, palette)}
              {gridRow('Wave height', snapshot.waveHeight, now, palette)}
              <Provenance section={snapshot.windSpeed} now={now} palette={palette} />
              {snapshot.windDirection.ok && snapshot.windDirection.provenance.directionConvention !== null
                ? <SecondaryText palette={palette}>Wind direction: {snapshot.windDirection.provenance.directionConvention}</SecondaryText> : null}
            </Panel>

            <SecondaryText palette={palette}>Radar and lightning are not enabled. No provider result is treated as a safe departure decision.</SecondaryText>
          </>
        )}
        <Panel palette={palette}>
          <SectionHeading palette={palette}>Stations</SectionHeading>
          <Row label="Tide station" value={`${stations.tide.name} · ${stations.tide.id}`} palette={palette} />
          <Row label="Current station" value={stations.current === null ? '— (none selected)' : `${stations.current.name} · ${stations.current.id} bin ${stations.current.bin ?? '—'}`} palette={palette} />
          {!picker ? (
            <AppButton label="Change stations" icon="options-outline" onPress={() => setPicker(true)} palette={palette} />
          ) : (
          <>
          <AppButton label="Find nearby CO-OPS stations" icon="location-outline" disabled={loading} onPress={() => void findStations()} palette={palette} />
          {nearbyError !== null ? <Notice text={nearbyError} palette={palette} /> : null}
          {nearby !== null ? (
            <>
              <SecondaryText palette={palette}>Nearest to {nearbyFrom}, from NOAA CO-OPS station metadata. Refresh after choosing.</SecondaryText>
              <Body palette={palette}>Tide prediction stations</Body>
              {nearby.tide.map(({ station, distanceM }) => (
                <OptionButton key={`t-${station.id}`} label={stationLabel(station, distanceM)} selected={isSelected(station)} onPress={() => choose(station)} palette={palette} />
              ))}
              <Body palette={palette}>Current prediction stations</Body>
              {nearby.current.length === 0 ? <SecondaryText palette={palette}>No current prediction stations listed.</SecondaryText> : nearby.current.map(({ station, distanceM }) => (
                <OptionButton key={`c-${station.id}-${station.bin}`} label={stationLabel(station, distanceM)} selected={isSelected(station)} onPress={() => choose(station)} palette={palette} />
              ))}
            </>
          ) : null}
          <AppButton label="Close station picker" onPress={() => setPicker(false)} palette={palette} />
          </>
          )}
        </Panel>
      </Screen>
    </>
  );
}

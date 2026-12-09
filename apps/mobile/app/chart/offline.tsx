import { Stack, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BASE_LAYERS, baseAttribution, parseBaseLayer } from '../../src/map/baseLayers';
import { deleteArea, listAreas, resumeArea, saveArea, type SavedArea } from '../../src/map/expoOffline';
import { DETAIL_STEPS, formatBytes, parseBoundsParam, planArea } from '../../src/map/offlineAreas';
import { formatLatLon } from '../../src/geo';
import { useApp } from '../../src/state/AppState';
import { PALETTES } from '../../src/theme/palette';
import { AppButton, Field, Heading, Notice, OptionButton, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';

/** Save the visible area of an online map type for use with no signal, and manage saved areas. */
export default function OfflineAreasScreen() {
  const { settings } = useApp();
  const palette = PALETTES[settings.palette];
  const params = useLocalSearchParams<{ bounds?: string; zoom?: string; base?: string }>();
  const base = parseBaseLayer(params.base);
  const bounds = parseBoundsParam(params.bounds);
  const zoom = Number(params.zoom);
  const [detail, setDetail] = useState<number>(DETAIL_STEPS[1]);
  const plan = useMemo(() => planArea(base, bounds, zoom, detail), [base, bounds?.join(), zoom, detail]);
  const [name, setName] = useState('');
  const [areas, setAreas] = useState<readonly SavedArea[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [live, setLive] = useState<Readonly<Record<string, { percentage: number; bytes: number; done: boolean; error?: string }>>>({});

  const refresh = useCallback(() => {
    listAreas()
      .then(setAreas)
      .catch((e: unknown) => setProblem(`Saved areas could not be read: ${e instanceof Error ? e.message : String(e)}`));
  }, []);
  useEffect(refresh, [refresh]);

  async function save() {
    if (!plan.ok || name.trim() === '') return;
    setProblem(null);
    try {
      await saveArea(
        plan,
        name.trim(),
        (id, percentage, bytes, done) => {
          setLive((l) => ({ ...l, [id]: { percentage, bytes, done } }));
          if (done) refresh();
        },
        (id, message) => setLive((l) => ({ ...l, [id]: { percentage: l[id]?.percentage ?? 0, bytes: l[id]?.bytes ?? 0, done: false, error: message } })),
      );
      setName('');
      refresh();
    } catch (e) {
      setProblem(`Download did not start: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Offline areas' }} />
      <Screen>
        <BackRow to="Chart" palette={palette} />
        <Heading palette={palette}>Save this area</Heading>
        {bounds === null || base === 'sheet' ? (
          <SecondaryText palette={palette}>To save an area, pick Satellite or NOAA chart in Layers, frame the area on the chart, then tap Save this area.</SecondaryText>
        ) : (
          <>
            <SecondaryText palette={palette}>
              {BASE_LAYERS[base].label} · {formatLatLon({ lat: bounds[3], lon: bounds[0] })} to {formatLatLon({ lat: bounds[1], lon: bounds[2] })}
            </SecondaryText>
            {DETAIL_STEPS.map((d) => (
              <OptionButton key={d} label={`${d} zoom levels more detail than now`} selected={detail === d} onPress={() => setDetail(d)} palette={palette} />
            ))}
            {plan.ok ? (
              <SecondaryText palette={palette}>
                Zoom {plan.minZoom}–{plan.maxZoom} · {plan.tiles.toLocaleString('en-US')} tiles. The size is shown as it downloads.
              </SecondaryText>
            ) : (
              <Notice text={plan.error} palette={palette} />
            )}
            <Field label="Area name" value={name} onChangeText={setName} placeholder="e.g. Oregon Inlet" palette={palette} />
            <AppButton label="Download area" icon="download-outline" onPress={() => void save()} disabled={!plan.ok || name.trim() === ''} palette={palette} tone="primary" />
            <SecondaryText palette={palette}>{baseAttribution(base)} · not for navigation. Uses data while downloading.</SecondaryText>
          </>
        )}
        {problem !== null ? <Notice text={problem} palette={palette} /> : null}
        <Heading palette={palette}>Saved areas</Heading>
        {areas === null ? <SecondaryText palette={palette}>Reading saved areas…</SecondaryText> : null}
        {areas !== null && areas.length === 0 ? <SecondaryText palette={palette}>No areas saved yet.</SecondaryText> : null}
        {(areas ?? []).map((a) => {
          const l = live[a.id];
          const pct = l?.percentage ?? a.percentage;
          const bytes = l?.bytes ?? a.bytes;
          const done = l?.done === true || a.state === 'complete';
          const err = l?.error ?? a.error;
          return (
            <React.Fragment key={a.id}>
              <SecondaryText palette={palette}>
                {a.meta.name} · {BASE_LAYERS[a.meta.base].label} · {done ? 'saved' : pct === null ? 'status unknown' : `${Math.floor(pct)}% downloaded`} · {formatBytes(bytes ?? Number.NaN)}
              </SecondaryText>
              {err !== null && err !== undefined ? <Notice text={`Download problem: ${err}`} palette={palette} /> : null}
              {!done && a.state === 'inactive' ? <AppButton label={`Resume ${a.meta.name}`} onPress={() => void resumeArea(a.id).then(refresh)} palette={palette} /> : null}
              <AppButton label={`Delete ${a.meta.name}`} icon="trash-outline" onPress={() =>
                  Alert.alert(`Delete ${a.meta.name}?`, 'Its saved tiles are removed from this phone.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => void deleteArea(a.id).then(refresh) },
                  ])
                } palette={palette} />
            </React.Fragment>
          );
        })}
      </Screen>
    </>
  );
}

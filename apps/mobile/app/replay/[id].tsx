import { Camera, GeoJSONSource, Layer, Map, type InitialViewState } from '@maplibre/maplibre-react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import type * as GeoJSON from 'geojson';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useActivePack } from '../../src/chart/useActivePack';
import { boundsOf, sheetStyle } from '../../src/chartData';
import type { TrackPoint } from '../../src/db/library';
import { formatLatLon } from '../../src/geo';
import { useApp } from '../../src/state/AppState';
import { formatAge } from '../../src/status/statusModel';
import { CONTROL_GAP, FONT, PALETTES } from '../../src/theme/palette';
import { displayTrack, replayFrame } from '../../src/trackDisplay';
import { AppButton, Heading, Notice, OptionButton, Panel, Row, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';

const SPEEDS = [10, 60, 300] as const;
const TICK_MS = 250;

const line = (pts: readonly TrackPoint[]): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: pts.map((p) => [p.lon, p.lat]) },
  properties: {},
});

/** Offline replay of a saved trip from its stored fixes: no network, no interpolation. */
export default function ReplayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings, lib } = useApp();
  const palette = PALETTES[settings.palette];
  const { pack } = useActivePack();
  const trip = lib.trips.get(id);
  const track = useMemo(() => lib.tracks.points(id), [lib, id]);
  const catches = useMemo(() => lib.catches.list({ tripId: id }), [lib, id]);
  const lines = useMemo<GeoJSON.FeatureCollection>(() => ({ type: 'FeatureCollection', features: displayTrack(track).map(line) }), [track]);
  const startMs = track.length === 0 ? 0 : Date.parse(track[0]!.t);
  const endMs = track.length === 0 ? 0 : Date.parse(track[track.length - 1]!.t);
  const [clock, setClock] = useState(startMs);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(60);
  const [initialView] = useState<InitialViewState>(() => {
    const b = boundsOf(track);
    return b === null ? { zoom: 1 } : { bounds: b, padding: { top: 32, right: 32, bottom: 32, left: 32 } };
  });

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setClock((c) => {
        const next = Math.min(endMs, c + TICK_MS * speed);
        if (next >= endMs) setPlaying(false);
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [playing, speed, endMs]);

  const frame = replayFrame(track, clock);
  const shown = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: [
        ...(frame.fix === null ? [] : [{ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [frame.fix.lon, frame.fix.lat] }, properties: { kind: 'fix' } }]),
        ...catches.flatMap((c) =>
          c.position === null || Date.parse(c.capturedAt) > clock
            ? []
            : [{ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [c.position.lon, c.position.lat] }, properties: { kind: 'catch' } }],
        ),
      ],
    }),
    [frame.fix, catches, clock],
  );

  if (trip === undefined || track.length === 0) {
    return (
      <Screen>
        <BackRow to="Trips" palette={palette} />
        <Heading palette={palette}>{trip === undefined ? 'Trip not found' : 'No recorded track'}</Heading>
        <SecondaryText palette={palette}>Replay needs stored track fixes; this trip has none.</SecondaryText>
      </Screen>
    );
  }

  const step = (dir: 1 | -1) => {
    setPlaying(false);
    const i = frame.fix === null ? -1 : track.indexOf(frame.fix);
    const target = track[Math.max(0, Math.min(track.length - 1, i + dir))]!;
    setClock(Date.parse(target.t));
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Replay' }} />
      <Screen>
        <BackRow to="Trips" palette={palette} />
        <Heading palette={palette}>Replay: {trip.name}</Heading>
        {/* A replayed position must never look like the present one (docs/ux 05 Trip replay). */}
        <Text style={[styles.eyebrow, { color: palette.secondary }]}>
          {`REPLAY · recorded ${new Date(trip.startedAt).toLocaleDateString()}${pack === null ? ' · no chart pack' : ''}`}
        </Text>
        <View style={styles.map}>
          <Map style={styles.flex} mapStyle={pack === null ? sheetStyle(palette) : pack.style} attribution={false} logo={false}>
            <Camera initialViewState={initialView} />
            <GeoJSONSource id="replay-track" data={lines}>
              <Layer type="line" id="replay-track-line" paint={{ 'line-color': palette.secondary, 'line-width': 2 }} />
            </GeoJSONSource>
            <GeoJSONSource id="replay-points" data={shown}>
              <Layer
                type="circle"
                id="replay-catch"
                filter={['==', ['get', 'kind'], 'catch']}
                // The catch symbol of docs/ux 03 §6: small dot in a ring, never a filled disc.
                paint={{ 'circle-radius': 8, 'circle-color': palette.panel, 'circle-stroke-color': palette.accent, 'circle-stroke-width': 2 }}
              />
              <Layer
                type="circle"
                id="replay-fix"
                filter={['==', ['get', 'kind'], 'fix']}
                // Recorded-track colour, filled: unlike the hollow own-ship ring in `text`.
                paint={{ 'circle-radius': 7, 'circle-color': palette.secondary, 'circle-stroke-color': palette.panel, 'circle-stroke-width': 2 }}
              />
              <Layer
                type="circle"
                id="replay-catch-dot"
                filter={['==', ['get', 'kind'], 'catch']}
                paint={{ 'circle-radius': 3, 'circle-color': palette.accent }}
              />
            </GeoJSONSource>
          </Map>
        </View>
        <Panel>
          <Row label="Replay clock" value={new Date(clock).toLocaleString()} palette={palette} />
          <Row label="Stored fix" value={frame.fix === null ? '—' : `${new Date(frame.fix.t).toLocaleTimeString()} · ${formatLatLon(frame.fix)}`} palette={palette} />
          <Row label="Fix age at clock" value={frame.fix === null ? '—' : formatAge(clock - Date.parse(frame.fix.t))} palette={palette} />
          <Row label="Fixes" value={`${track.indexOf(frame.fix ?? track[0]!) + 1} of ${track.length}`} palette={palette} />
        </Panel>
        {frame.gap !== null ? (
          <Notice
            text={`Gap: no fixes recorded between ${new Date(frame.gap.from).toLocaleTimeString()} and ${new Date(frame.gap.to).toLocaleTimeString()}. The marker stays on the last stored fix; nothing is drawn across the gap.`}
            palette={palette}
          />
        ) : null}
        <View style={styles.row}>
          {SPEEDS.map((s) => (
            <View key={s} style={styles.flex}>
              <OptionButton label={`${s}×`} selected={speed === s} onPress={() => setSpeed(s)} palette={palette} />
            </View>
          ))}
        </View>
        <AppButton
          label={playing ? 'Pause' : clock >= endMs ? 'Replay from start' : 'Play'}
          icon={playing ? 'pause' : 'play'}
          tone="primary"
          onPress={() => {
            if (!playing && clock >= endMs) setClock(startMs);
            setPlaying(!playing);
          }}
          palette={palette}
        />
        <View style={styles.row}>
          <View style={styles.flex}>
            <AppButton label="Previous fix" icon="play-back" onPress={() => step(-1)} palette={palette} />
          </View>
          <View style={styles.flex}>
            <AppButton label="Next fix" icon="play-forward" onPress={() => step(1)} palette={palette} />
          </View>
        </View>
        <SecondaryText palette={palette}>
          Replay reads fixes stored on this phone; no network is used. The marker jumps between recorded fixes and is never placed between
          them. Catches appear at their recorded capture time.
        </SecondaryText>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  map: { height: 320, borderRadius: 12, overflow: 'hidden' },
  eyebrow: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.8 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: CONTROL_GAP },
});

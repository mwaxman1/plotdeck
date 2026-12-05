import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { tripEffort, type Trip } from '../../src/db/library';
import { spotFix } from '../../src/chartControls';
import { captureCatch, undoCatch } from '../../src/catchCapture';
import { END_TRIP_BODY, END_TRIP_TITLE, tripPositionLine, TRIPS_FOOTER } from '../../src/tripPanel';
import { useApp } from '../../src/state/AppState';
import { useNow, usePosition } from '../../src/state/Position';
import { effortLine, formatDuration } from '../../src/status/statusModel';
import { CONTROL_GAP, FONT, PALETTES, SPACE } from '../../src/theme/palette';
import { announce } from '../../src/ui/announce';
import { useDensity } from '../../src/ui/density';
import { AppButton, Body, EmptyState, Field, Heading, ListRow, Notice, Panel, Screen, SecondaryText } from '../../src/ui/Blocks';

export default function TripsScreen() {
  const { settings, lib, dataVersion, activeTrip } = useApp();
  const palette = PALETTES[settings.palette];
  const trips = useMemo(() => lib.trips.list().filter((t) => t.endedAt !== null), [lib, dataVersion]);

  return (
    <Screen>
      <Heading palette={palette}>Trips</Heading>
      {activeTrip !== undefined ? <ActiveTrip trip={activeTrip} /> : <StartTrip />}
      <AppButton label="Local commands" icon="mic-outline" onPress={() => router.push('/command')} palette={palette} accessibilityHint="Typed commands and on-device voice when supported; catch, spot and status require preview and confirmation." />
      <Body palette={palette}>Past trips</Body>
      {trips.length === 0 ? (
        <EmptyState icon="flag-outline" heading="No finished trips yet" body="Finished trips, with their catches and tracks, are listed here." palette={palette} />
      ) : (
        <Panel palette={palette}>
          {trips.map((t) => {
            const e = tripEffort(t, lib.catches.list({ tripId: t.id }), new Date().toISOString());
            return (
              <ListRow
                key={t.id}
                title={t.name}
                subtitle={`${new Date(t.startedAt).toLocaleDateString()} · ${effortLine(e)}`}
                icon="flag-outline"
                onPress={() => router.push({ pathname: '/trip/[id]', params: { id: t.id } })}
                palette={palette}
              />
            );
          })}
        </Panel>
      )}
      <SecondaryText palette={palette}>{TRIPS_FOOTER}</SecondaryText>
    </Screen>
  );
}

function StartTrip() {
  const { settings, lib, touch } = useApp();
  const palette = PALETTES[settings.palette];
  const [name, setName] = useState('');
  const [species, setSpecies] = useState('');
  const [method, setMethod] = useState('');
  return (
    <Panel palette={palette}>
      <Body palette={palette}>Start a trip</Body>
      <SecondaryText palette={palette}>Keep effort time, catches and an optional position track together.</SecondaryText>
      <Field label="Trip name" value={name} onChangeText={setName} placeholder={`Trip ${new Date().toLocaleDateString()}`} palette={palette} />
      <Field label="Target species (optional)" value={species} onChangeText={setSpecies} palette={palette} />
      <Field label="Method (optional)" value={method} onChangeText={setMethod} placeholder="e.g. trolling, drifting, casting" palette={palette} />
      <AppButton
        label="Start trip"
        icon="play"
        large
        onPress={() => {
          lib.trips.start({ name: name.trim() || `Trip ${new Date().toLocaleDateString()}`, targetSpecies: species.trim(), method: method.trim() });
          touch();
        }}
        palette={palette}
        tone="primary"
      />
    </Panel>
  );
}

function ActiveTrip({ trip }: { trip: Trip }) {
  const { settings, lib, dataVersion, touch } = useApp();
  const { state, fix } = usePosition();
  const palette = PALETTES[settings.palette];
  const now = useNow();
  const density = useDensity();
  const [last, setLast] = useState<{ id: string; text: string; undone: boolean } | null>(null);
  const catches = useMemo(() => lib.catches.list({ tripId: trip.id }), [lib, trip.id, dataVersion]);
  const trackCount = useMemo(() => lib.tracks.count(trip.id), [lib, trip.id, dataVersion, fix]);
  const effort = tripEffort(trip, catches, new Date(now).toISOString());

  function markCatch() {
    // Time and position are taken at the tap, before any typing (src/catchCapture.ts).
    const done = captureCatch(lib, trip.id, fix, state.kind === 'on');
    touch();
    setLast({ ...done, undone: false });
    announce(done.text);
  }

  function undoLast() {
    if (last === null) return;
    const text = undoCatch(lib, last.id);
    touch();
    setLast({ id: last.id, text, undone: true });
    announce(text);
  }

  const spot = spotFix(fix, now);
  function markSpot() {
    // Decision D2: only a current fix becomes a spot; re-checked at the tap.
    const at = spotFix(fix, Date.now());
    if (!at.ok) return;
    const id = lib.marks.add({
      name: `Spot ${lib.marks.list().length + 1}`,
      kind: 'spot',
      source: 'gps',
      position: at.fix,
      accuracyM: at.fix.accuracyM,
      observedAt: at.fix.observedAt,
    });
    touch();
    router.push({ pathname: '/mark/[id]', params: { id } });
  }

  return (
    <Panel palette={palette} style={styles.activePanel}>
      <View style={styles.tripHead}>
        <View style={styles.flex}>
          <Text style={[styles.eyebrow, { color: palette.accent }]}>●  TRIP IN PROGRESS</Text>
          <Text style={[styles.tripTitle, { color: palette.text }]}>{trip.name}</Text>
        </View>
        <Text style={[styles.elapsed, { color: palette.text }]} accessibilityLabel={`Elapsed ${formatDuration(effort.durationMs)}`}>
          {formatDuration(effort.durationMs)}
        </Text>
      </View>
      <View style={[styles.metricRow, { borderTopColor: palette.canvas, borderBottomColor: palette.canvas }]}>
        <Metric label="CATCHES" value={String(effort.catchCount)} color={palette.text} secondary={palette.secondary} />
        <Metric label="TRACK POINTS" value={String(trackCount)} color={palette.text} secondary={palette.secondary} />
        <Metric label="CATCH / HOUR" value={effort.perHour === null ? '—' : effort.perHour.toFixed(1)} color={palette.text} secondary={palette.secondary} />
      </View>
      {state.kind !== 'on' ? (
        <Notice text="Position is off, so no track is recorded and catches have no position. Turn it on from the Chart." palette={palette} />
      ) : null}
      <SecondaryText palette={palette}>{tripPositionLine(state.kind === 'on', fix, now)}</SecondaryText>
      {/* A limitation, not an explanation: shown in every density mode. */}
      {state.kind === 'on' ? <SecondaryText palette={palette}>Track records while PlotDeck is open.</SecondaryText> : null}
      <AppButton label="Mark catch" icon="fish" large onPress={markCatch} palette={palette} tone="primary" accessibilityHint="Saves the time and current position now; details can be added after." />
      {last !== null ? (
        <View style={[styles.captureFeedback, { backgroundColor: palette.canvas }]}>
          <Notice text={last.text} palette={palette} tone="info" />
          {last.undone ? null : (
            <>
              <AppButton label="Add catch details" onPress={() => router.push({ pathname: '/catch/[id]', params: { id: last.id } })} palette={palette} />
              <AppButton label="Undo" icon="arrow-undo" onPress={undoLast} palette={palette} accessibilityHint="Moves this catch to Recently deleted in the Library." />
            </>
          )}
        </View>
      ) : null}
      <AppButton label="Mark spot" icon="pin" onPress={markSpot} disabled={!spot.ok} palette={palette} />
      {!spot.ok ? <SecondaryText palette={palette}>{spot.reason}</SecondaryText> : null}
      <AppButton label="Trip details" onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })} palette={palette} />
      <View style={styles.endTrip}>
        <AppButton
          label="End trip"
          icon="stop"
          tone="danger"
          onPress={() =>
            Alert.alert(END_TRIP_TITLE, END_TRIP_BODY, [
              { text: 'Keep fishing', style: 'cancel' },
              {
                text: 'End trip',
                onPress: () => {
                  lib.trips.end(trip.id);
                  touch();
                },
              },
            ])
          }
          palette={palette}
        />
      </View>
    </Panel>
  );
}

function Metric({ label, value, color, secondary }: { label: string; value: string; color: string; secondary: string }) {
  return (
    <View style={styles.metric} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      <Text style={[styles.metricLabel, { color: secondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  activePanel: { gap: SPACE.s16 },
  tripHead: { flexDirection: 'row', alignItems: 'flex-end', gap: CONTROL_GAP },
  eyebrow: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 17, letterSpacing: 0.6 },
  tripTitle: { fontFamily: FONT.labelSemibold, fontSize: 20, lineHeight: 26 },
  elapsed: { fontFamily: FONT.monoMedium, fontSize: 30, lineHeight: 36 },
  metricRow: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: SPACE.s12 },
  metric: { flex: 1, gap: SPACE.s4 },
  metricValue: { fontFamily: FONT.monoMedium, fontSize: 24, lineHeight: 30 },
  metricLabel: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 16 },
  // End trip is last and sits 24dp from its neighbour: the panel gap is 16dp, plus this.
  endTrip: { marginTop: SPACE.s8 },
  captureFeedback: { padding: SPACE.s12, borderRadius: 12, gap: CONTROL_GAP },
});

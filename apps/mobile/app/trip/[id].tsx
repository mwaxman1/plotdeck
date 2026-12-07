import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { tripEffort, type Trip } from '../../src/db/library';
import { formatDistance, formatLatLon, inverse } from '../../src/geo';
import { garminSharePreview } from '../../src/exportPreview';
import type { GarminExportItem } from '../../src/garmin/exchange';
import { shareGarminGpx } from '../../src/garmin/share';
import { useApp } from '../../src/state/AppState';
import { tripPrimary } from '../../src/tripPanel';
import { effortLine, formatDuration } from '../../src/status/statusModel';
import { PALETTES } from '../../src/theme/palette';
import { announce } from '../../src/ui/announce';
import { AppButton, Body, Field, Heading, ListRow, Notice, Panel, Row, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';
import { SharePreview } from '../../src/ui/SharePreview';

export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings, lib } = useApp();
  const palette = PALETTES[settings.palette];
  const trip = lib.trips.get(id);
  if (trip === undefined) {
    return (
      <Screen>
        <BackRow to="Trips" palette={palette} />
        <Heading palette={palette}>Trip not found</Heading>
        <SecondaryText palette={palette}>It may have been deleted; see Library › Deleted.</SecondaryText>
      </Screen>
    );
  }
  return <TripEditor key={trip.id} trip={trip} />;
}

function TripEditor({ trip }: { trip: Trip }) {
  const { settings, lib, dataVersion, touch } = useApp();
  const palette = PALETTES[settings.palette];
  const [name, setName] = useState(trip.name);
  const [species, setSpecies] = useState(trip.targetSpecies);
  const [method, setMethod] = useState(trip.method);
  const [notes, setNotes] = useState(trip.notes);
  const [note, setNote] = useState<string | null>(null);
  const [pendingShare, setPendingShare] = useState<GarminExportItem | null>(null);
  const catches = useMemo(() => lib.catches.list({ tripId: trip.id }), [lib, trip.id, dataVersion]);
  const track = useMemo(() => lib.tracks.points(trip.id), [lib, trip.id, dataVersion]);
  const trackM = useMemo(() => track.slice(1).reduce((sum, p, i) => sum + inverse(track[i]!, p).distanceM, 0), [track]);
  const effort = tripEffort(trip, catches, new Date().toISOString());
  const dirty = name.trim() !== trip.name || species.trim() !== trip.targetSpecies || method.trim() !== trip.method || notes.trim() !== trip.notes;
  const primary = tripPrimary(dirty, track.length > 0);

  return (
    <>
      <Stack.Screen options={{ title: 'Trip' }} />
      <Screen>
        <BackRow to="Trips" palette={palette} />
        <Heading palette={palette}>Trip</Heading>
        <Panel>
          <Row label="Started" value={new Date(trip.startedAt).toLocaleString()} palette={palette} />
          <Row label="Ended" value={trip.endedAt === null ? 'in progress' : new Date(trip.endedAt).toLocaleString()} palette={palette} />
          <Row label="Effort" value={formatDuration(effort.durationMs)} palette={palette} />
          <Row label="Caught" value={String(effort.catchCount)} palette={palette} />
          <Row label="Catch per hour" value={effort.perHour === null ? '—' : effort.perHour.toFixed(1)} palette={palette} />
          <Row label="Track" value={track.length === 0 ? 'none recorded' : `${track.length} fixes · ${formatDistance(trackM, settings.units.distance)}`} palette={palette} />
          <SecondaryText palette={palette}>Catch per hour covers this trip only, zero-catch time included: {effortLine(effort)}.</SecondaryText>
        </Panel>
        <Field label="Name" value={name} onChangeText={setName} palette={palette} />
        <Field label="Target species" value={species} onChangeText={setSpecies} palette={palette} />
        <Field label="Method" value={method} onChangeText={setMethod} palette={palette} />
        <Field label="Notes" value={notes} onChangeText={setNotes} multiline palette={palette} />
        {note !== null ? <Notice text={note} palette={palette} tone="info" /> : null}
        <AppButton
          label="Save trip"
          icon="save"
          disabled={name.trim() === ''}
          onPress={() => {
            lib.trips.update(trip.id, { name: name.trim(), targetSpecies: species.trim(), method: method.trim(), notes: notes.trim() });
            touch();
            setNote('Saved on this phone.');
            announce('Saved on this phone.');
          }}
          palette={palette}
          tone={primary === 'save' ? 'primary' : 'default'}
        />
        <AppButton
          label="Replay trip"
          icon="play"
          disabled={track.length === 0}
          onPress={() => router.push({ pathname: '/replay/[id]', params: { id: trip.id } })}
          palette={palette}
          tone={primary === 'replay' ? 'primary' : 'default'}
        />
        <AppButton
          label="Export saved track GPX for Garmin"
          icon="share-outline"
          disabled={track.length === 0}
          onPress={() => {
            const savedTrip = lib.trips.get(trip.id);
            if (savedTrip === undefined) return;
            const item: GarminExportItem = { kind: 'track', value: { name: savedTrip.name, points: lib.tracks.points(trip.id) } };
            try {
              garminSharePreview(item);
              setPendingShare(item);
            } catch (e) {
              Alert.alert('Export failed', e instanceof Error ? e.message : String(e));
            }
          }}
          palette={palette}
        />
        {track.length === 0 ? <SecondaryText palette={palette}>No recorded track to export.</SecondaryText> : <SecondaryText palette={palette}>Only track points are included. Catches, trip notes and unsaved edits are not in GPX.</SecondaryText>}
        <Body palette={palette}>Catches</Body>
        {catches.length === 0 ? (
          <SecondaryText palette={palette}>No catches on this trip.</SecondaryText>
        ) : (
          <Panel>
            {catches.map((c) => (
              <ListRow
                key={c.id}
                title={`${c.species === '' ? 'Species not recorded' : c.species}${c.count === 1 ? '' : ` ×${c.count}`}`}
                subtitle={`${new Date(c.capturedAt).toLocaleTimeString()} · ${c.position === null ? 'no position' : formatLatLon(c.position)}`}
                icon="fish-outline"
                onPress={() => router.push({ pathname: '/catch/[id]', params: { id: c.id } })}
                palette={palette}
              />
            ))}
          </Panel>
        )}
        {trip.endedAt !== null ? (
          <AppButton
            label="Delete trip"
            icon="trash"
            tone="danger"
            onPress={() =>
              Alert.alert('Delete this trip?', 'It moves to Library › Deleted and can be restored. Its catches stay in the library.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: () => {
                    lib.trips.remove(trip.id);
                    touch();
                    router.back();
                  },
                },
              ])
            }
            palette={palette}
          />
        ) : (
          <SecondaryText palette={palette}>An active trip cannot be deleted; end it on the Trips tab first.</SecondaryText>
        )}
        <SharePreview
          content={pendingShare === null ? null : garminSharePreview(pendingShare)}
          palette={palette}
          onCancel={() => setPendingShare(null)}
          onConfirm={() => {
            const item = pendingShare;
            setPendingShare(null);
            if (item === null) return;
            void shareGarminGpx(item)
              .then((message) => {
                announce('GPX file created');
                Alert.alert('GPX file created', message);
              })
              .catch((e: unknown) => Alert.alert('Export failed', e instanceof Error ? e.message : String(e)));
          }}
        />
      </Screen>
    </>
  );
}

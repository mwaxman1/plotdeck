import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, View } from 'react-native';
import type { Catch } from '../../src/db/library';
import { expoMediaFiles, mediaUri } from '../../src/expoMedia';
import { formatLatLon } from '../../src/geo';
import { attachPhoto, deleteCatch, formatTakenAt } from '../../src/media';
import { useApp } from '../../src/state/AppState';
import { catchFixAge } from '../../src/tripPanel';
import { CONTROL_GAP, PALETTES } from '../../src/theme/palette';
import { AppButton, Body, Field, Heading, Notice, OptionButton, Panel, Row, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';

export default function CatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings, lib } = useApp();
  const palette = PALETTES[settings.palette];
  const c = lib.catches.get(id);
  if (c === undefined) {
    return (
      <Screen>
        <BackRow to="Trips" palette={palette} />
        <Heading palette={palette}>Catch not found</Heading>
        <SecondaryText palette={palette}>It may have been deleted; see Library › Deleted.</SecondaryText>
      </Screen>
    );
  }
  return <CatchEditor key={c.id} c={c} />;
}

/** Trust boundary: typed numbers are validated; blank stays unknown rather than 0. */
function parseOptionalNumber(text: string): number | null | 'invalid' {
  if (text.trim() === '') return null;
  const n = Number(text.trim());
  return Number.isFinite(n) && n > 0 ? n : 'invalid';
}

function CatchEditor({ c }: { c: Catch }) {
  const { settings, lib, touch } = useApp();
  const palette = PALETTES[settings.palette];
  const [species, setSpecies] = useState(c.species);
  const [count, setCount] = useState(String(c.count));
  const [length, setLength] = useState(c.length === null ? '' : String(c.length));
  const [unit, setUnit] = useState<'in' | 'cm'>(c.lengthUnit ?? (settings.units.depth === 'm' ? 'cm' : 'in'));
  const [kept, setKept] = useState<boolean | null>(c.kept);
  const [bait, setBait] = useState(c.bait);
  const [technique, setTechnique] = useState(c.technique);
  const [notes, setNotes] = useState(c.notes);
  const [tags, setTags] = useState(c.tags);
  const [note, setNote] = useState<string | null>(null);
  const [media, setMedia] = useState(() => lib.catches.media(c.id));
  const [shown, setShown] = useState<string | null>(null);

  // Permission is asked only here, from the user's tap; the gallery uses the system picker.
  async function addPhoto(source: 'camera' | 'gallery') {
    if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
      setNote('Camera permission was not granted, so no photo was taken.');
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
    const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.assets?.[0];
    if (result.canceled || asset === undefined) return;
    const ext = (asset.fileName ?? asset.uri).split('.').pop() ?? '';
    attachPhoto(lib, expoMediaFiles, c.id, await new File(asset.uri).bytes(), ext);
    setMedia(lib.catches.media(c.id));
    touch();
    setNote('Photo kept on this phone only. Its original is never shared.');
  }

  const countN = Number(count.trim());
  const countOk = /^\d+$/.test(count.trim()) && countN >= 0;
  const len = parseOptionalNumber(length);
  const problems = [
    ...(countOk ? [] : ['Count must be a whole number (0 or more).']),
    ...(len === 'invalid' ? ['Length must be a positive number, or blank for unknown.'] : []),
  ];
  const trip = c.tripId === null ? undefined : lib.trips.get(c.tripId);

  return (
    <>
      <Stack.Screen options={{ title: 'Catch' }} />
      <Screen>
        <BackRow to="Trips" palette={palette} />
        <Heading palette={palette}>Catch</Heading>
        <Panel palette={palette} style={[styles.captured, { borderLeftColor: palette.accent }]}>
          <Body palette={palette}>Recorded at the tap (cannot be edited)</Body>
          <Row label="Time" value={new Date(c.capturedAt).toLocaleString()} palette={palette} />
          <Row label="Position" value={c.position === null ? 'none — no fix at capture' : formatLatLon(c.position)} palette={palette} />
          {c.position !== null ? (
            <>
              <Row label="Accuracy" value={c.position.accuracyM === null ? 'unknown' : `±${Math.round(c.position.accuracyM)} m`} palette={palette} />
              <Row label="Fix age at capture" value={catchFixAge(c.capturedAt, c.position.observedAt)} palette={palette} />
            </>
          ) : null}
          <Row label="Trip" value={trip?.name ?? 'none'} palette={palette} />
        </Panel>
        <Panel>
          <Body palette={palette}>Photos (private, on this phone only)</Body>
          {media.length === 0 ? <SecondaryText palette={palette}>No photos.</SecondaryText> : null}
          {media.map((m) => (
            <View key={m.id}>
              <Pressable
                onPress={() => setShown(shown === m.file ? null : m.file)}
                accessibilityRole="button"
                accessibilityLabel={shown === m.file ? 'Hide photo' : 'Show full photo'}
                style={styles.media}
              >
                {m.thumb !== null ? (
                  <Image source={{ uri: mediaUri(m.thumb) }} style={styles.thumb} resizeMode="cover" />
                ) : (
                  <SecondaryText palette={palette}>No preview in this photo</SecondaryText>
                )}
                <Row label="Taken" value={formatTakenAt(m.takenAt)} palette={palette} />
              </Pressable>
              {shown === m.file ? <Image source={{ uri: mediaUri(m.file) }} style={styles.full} resizeMode="contain" /> : null}
            </View>
          ))}
          {(['camera', 'gallery'] as const).map((source) => (
            <AppButton
              key={source}
              label={source === 'camera' ? 'Take photo' : 'Choose photo'}
              icon={source === 'camera' ? 'camera-outline' : 'images-outline'}
              onPress={() => {
                addPhoto(source).catch((e: unknown) => setNote(`Photo not attached: ${e instanceof Error ? e.message : String(e)}`));
              }}
              palette={palette}
            />
          ))}
        </Panel>
        <Field label="Species" value={species} onChangeText={setSpecies} placeholder="blank = not recorded" palette={palette} />
        <Field label="Count" value={count} onChangeText={setCount} keyboardType="number-pad" palette={palette} />
        <Field label={`Length (${unit}), blank = unknown`} value={length} onChangeText={setLength} keyboardType="decimal-pad" palette={palette} />
        <View style={styles.options}>
          {(['in', 'cm'] as const).map((u) => (
            <OptionButton key={u} label={u === 'in' ? 'Inches' : 'Centimeters'} selected={unit === u} onPress={() => setUnit(u)} palette={palette} />
          ))}
        </View>
        <View style={styles.options}>
          {([
            ['Kept', true],
            ['Released', false],
            ['Unknown', null],
          ] as const).map(([label, value]) => (
            <OptionButton key={label} label={label} selected={kept === value} onPress={() => setKept(value)} palette={palette} />
          ))}
        </View>
        <Field label="Bait / lure" value={bait} onChangeText={setBait} palette={palette} />
        <Field label="Technique" value={technique} onChangeText={setTechnique} palette={palette} />
        <Field label="Notes" value={notes} onChangeText={setNotes} multiline palette={palette} />
        <Field label="Tags (comma separated)" value={tags} onChangeText={setTags} placeholder="keeper, ledge, incoming tide" palette={palette} />
        {problems.map((p) => (
          <Notice key={p} text={p} palette={palette} />
        ))}
        {note !== null ? <Notice text={note} palette={palette} tone="info" /> : null}
        <AppButton
          label="Save details"
          icon="save"
          disabled={problems.length > 0}
          tone="primary"
          onPress={() => {
            if (len === 'invalid' || !countOk) return;
            lib.catches.updateDetails(c.id, {
              species: species.trim(),
              count: countN,
              length: len,
              lengthUnit: len === null ? null : unit,
              kept,
              bait: bait.trim(),
              technique: technique.trim(),
              notes: notes.trim(),
              tags,
            });
            touch();
            setNote('Saved on this phone. Time and position are unchanged.');
          }}
          palette={palette}
        />
        <SecondaryText palette={palette}>PlotDeck does not judge whether a fish is legal to keep; check your local regulations.</SecondaryText>
        <AppButton
          label="Delete catch"
          icon="trash"
          tone="danger"
          onPress={() =>
            Alert.alert('Delete this catch?', media.length === 0
                ? 'It moves to Library › Deleted and can be restored.'
                : `It moves to Library › Deleted and can be restored, but its ${media.length} photo(s) are erased from this phone now.`, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  deleteCatch(lib, expoMediaFiles, c.id);
                  touch();
                  router.back();
                },
              },
            ])
          }
          palette={palette}
        />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  // What was measured at the tap is a different kind of fact from what is typed later.
  captured: { borderLeftWidth: 4 },
  options: { flexDirection: 'row', gap: CONTROL_GAP },
  media: { minHeight: 48, gap: CONTROL_GAP },
  thumb: { width: 96, height: 72 },
  full: { width: '100%', aspectRatio: 4 / 3 },
});

import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { MARK_KINDS, type Mark, type MarkKind } from '../../src/db/library';
import { formatLatLon } from '../../src/geo';
import { ADVICE_FOLDER, ADVICE_NOTE, adviceRefusal, saveAdviceRoute } from '../../src/markAdvice';
import { fromOwnShipValue, showOnChartAt } from '../../src/markView';
import { garminSharePreview } from '../../src/exportPreview';
import type { GarminExportItem } from '../../src/garmin/exchange';
import { shareGarminGpx } from '../../src/garmin/share';
import { useApp } from '../../src/state/AppState';
import { useNow, usePosition } from '../../src/state/Position';
import { CONTROL_GAP, PALETTES } from '../../src/theme/palette';
import { announce } from '../../src/ui/announce';
import { AppButton, Field, Heading, Notice, OptionButton, Panel, Row, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';
import { SharePreview } from '../../src/ui/SharePreview';

const KIND_LABELS = { spot: 'Spot', structure: 'Structure', bait: 'Bait', 'no-go': 'No-go' } as const satisfies Record<MarkKind, string>;
const SOURCE_LABELS = {
  gps: 'phone GPS fix',
  chart: 'placed by hand on the sheet (no measured accuracy)',
  entered: 'typed coordinates',
  gpx: 'imported from GPX',
} as const satisfies Record<Mark['source'], string>;

export default function MarkScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings, lib } = useApp();
  const palette = PALETTES[settings.palette];
  const mark = lib.marks.get(id);
  if (mark === undefined) {
    return (
      <Screen>
        <BackRow to="Library" palette={palette} />
        <Heading palette={palette}>Mark not found</Heading>
        <SecondaryText palette={palette}>It may have been deleted; see Library › Deleted.</SecondaryText>
      </Screen>
    );
  }
  return <MarkEditor key={mark.id} mark={mark} />;
}

function MarkEditor({ mark }: { mark: Mark }) {
  const { settings, lib, touch } = useApp();
  const { fix } = usePosition();
  const palette = PALETTES[settings.palette];
  const [name, setName] = useState(mark.name);
  const [kind, setKind] = useState<MarkKind>(mark.kind);
  const [tags, setTags] = useState(mark.tags);
  const [notes, setNotes] = useState(mark.notes);
  const [note, setNote] = useState<string | null>(null);
  const [pendingShare, setPendingShare] = useState<GarminExportItem | null>(null);
  const now = useNow();
  const adviceReason = adviceRefusal(fix, now);
  const dirty = name.trim() !== mark.name || kind !== mark.kind || tags.trim() !== mark.tags || notes.trim() !== mark.notes;

  return (
    <>
      <Stack.Screen options={{ title: 'Mark' }} />
      <Screen>
        <BackRow to="Library" palette={palette} />
        <Heading palette={palette}>Mark</Heading>
        <Panel>
          <Row label="Position" value={formatLatLon(mark)} palette={palette} />
          <Row label="Accuracy" value={mark.accuracyM === null ? 'unknown' : `±${Math.round(mark.accuracyM)} m`} palette={palette} />
          <Row label="Source" value={mark.source} palette={palette} />
          <SecondaryText palette={palette}>Position source: {SOURCE_LABELS[mark.source]}.{mark.observedAt === null ? '' : ` Fix time ${new Date(mark.observedAt).toLocaleString()}.`}</SecondaryText>
          <Row
            label="From own ship"
            value={fromOwnShipValue(fix, mark, now, settings.units.distance)}
            palette={palette}
          />
        </Panel>
        <Field label="Name" value={name} onChangeText={setName} palette={palette} />
        <View style={styles.kinds}>
          {MARK_KINDS.map((k) => (
            <View key={k} style={styles.kind}>
              <OptionButton label={KIND_LABELS[k]} selected={kind === k} onPress={() => setKind(k)} palette={palette} />
            </View>
          ))}
        </View>
        <Field label="Tags (comma separated)" value={tags} onChangeText={setTags} placeholder="bass, ledge, incoming tide" palette={palette} />
        <Field label="Notes" value={notes} onChangeText={setNotes} multiline palette={palette} />
        {note !== null ? <Notice text={note} palette={palette} tone="info" /> : null}
        <AppButton
          label="Save mark"
          icon="save"
          disabled={name.trim() === ''}
          onPress={() => {
            lib.marks.update(mark.id, { name: name.trim(), kind, tags: tags.trim(), notes: notes.trim() });
            touch();
            setNote('Saved on this phone.');
            announce('Saved on this phone.');
          }}
          palette={palette}
          tone={dirty ? 'primary' : 'default'}
        />
        {name.trim() === '' ? <SecondaryText palette={palette}>A mark needs a name.</SecondaryText> : null}
        <AppButton
          label="Show on chart"
          icon="locate"
          // dismissTo pops back to the existing tabs instead of stacking a second Chart.
          onPress={() => router.dismissTo({ pathname: '/(tabs)/chart', params: { at: showOnChartAt(mark) } })}
          palette={palette}
          accessibilityHint="Opens the Chart centred on this mark. Nothing is changed."
        />
        <AppButton
          label="Advice to this mark"
          icon="navigate-outline"
          disabled={adviceReason !== null}
          onPress={() => {
            // The button is disabled without a usable fix; recheck so a stale tap cannot save a route.
            if (fix === null || adviceRefusal(fix, Date.now()) !== null) return;
            try {
              const saved = saveAdviceRoute(lib, mark, fix);
              touch();
              const text = `Saved route ${saved.name} (revision ${saved.revision}) in Library › Routes, folder ${ADVICE_FOLDER}.`;
              setNote(text);
              announce(text);
              router.push({ pathname: '/route/guidance/[id]', params: { id: saved.routeId } });
            } catch (e) {
              Alert.alert('Advice not started', e instanceof Error ? e.message : String(e));
            }
          }}
          palette={palette}
          accessibilityHint="Opens route advice from your current position to this mark. Advisory only; no motor command is sent."
        />
        <SecondaryText palette={palette}>{adviceReason ?? ADVICE_NOTE}</SecondaryText>
        <AppButton
          label="Export saved waypoint GPX for Garmin"
          icon="share-outline"
          onPress={() => {
            const savedMark = lib.marks.get(mark.id);
            if (savedMark === undefined) return;
            const item: GarminExportItem = { kind: 'waypoint', value: savedMark };
            try {
              garminSharePreview(item);
              setPendingShare(item);
            } catch (e) {
              Alert.alert('Export failed', e instanceof Error ? e.message : String(e));
            }
          }}
          palette={palette}
        />
        <SecondaryText palette={palette}>Export uses the last saved name, position and notes. Save any edits above first.</SecondaryText>
        <AppButton
          label="Delete mark"
          icon="trash"
          tone="danger"
          onPress={() =>
            Alert.alert('Delete this mark?', 'It moves to Library › Deleted and can be restored.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  lib.marks.remove(mark.id);
                  touch();
                  router.back();
                },
              },
            ])
          }
          palette={palette}
        />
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

const styles = StyleSheet.create({
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: CONTROL_GAP },
  kind: { flexBasis: '45%', flexGrow: 1 },
});

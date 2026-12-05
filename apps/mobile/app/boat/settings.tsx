import { router, Stack } from 'expo-router';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { applyRestore, previewRestore, type EntityChange, type RestoreMode } from '../../src/backup';
import { DIMENSION_LIMITS_M, dimensionFieldText, formatDimension, parseDimensionInput } from '../../src/boatProfile';
import { openLocalDb } from '../../src/db/expoSqlite';
import { buildDiagnosticBundle, diagnosticFileName, diagnosticShare, readDiagnosticInput, type DiagnosticBundle } from '../../src/diagnostics';
import { shareDiagnosticFile } from '../../src/expoDiagnostics';
import Constants from 'expo-constants';
import { discardBackup, pickAndStage, shareBackup, writeBackup, type ExportedBackup, type PickedBackup } from '../../src/expoBackup';
import { backupShare } from '../../src/backupPreview';
import { expoMediaFiles } from '../../src/expoMedia';
import {
  DEPTH_LABELS,
  DEPTH_UNITS,
  DISTANCE_LABELS,
  DISTANCE_UNITS,
  SPEED_LABELS,
  SPEED_UNITS,
  type DepthUnit,
  type DistanceUnit,
  type SpeedUnit,
} from '../../src/settings';
import { useApp } from '../../src/state/AppState';
import { announce } from '../../src/ui/announce';
import {
  CONTROL_GAP,
  PALETTES,
  SPACE,
  TOUCH_TARGET,
  type Palette,
  type PaletteName,
} from '../../src/theme/palette';
import {
  AppButton,
  Body,
  Field,
  Heading,
  Notice,
  OptionButton,
  Panel,
  Row,
  Screen,
  SecondaryText,
} from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';
import { SharePreview } from '../../src/ui/SharePreview';

export default function BoatSettingsScreen() {
  const { settings, boatName, saveUnits, savePalette, saveBoatName, saveLargeTargets, dataVersion } = useApp();
  const palette = PALETTES[settings.palette];
  const [name, setName] = useState(boatName);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  return (
    <>
      <Stack.Screen options={{ title: 'Boat settings' }} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Screen>
          <BackRow to="Boat" palette={palette} />
          <Heading palette={palette}>Boat settings</Heading>
          <Body palette={palette}>
            Everything here is stored locally on this phone. There is no account and no sync.
          </Body>

          <Panel>
            <Text style={[styles.fieldLabel, { color: palette.secondary }]}>Boat name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. My Boat"
              placeholderTextColor={palette.secondary}
              accessibilityLabel="Boat name"
              style={[styles.input, { color: palette.text, borderColor: palette.secondary }]}
            />
            <AppButton
              label="Save boat name"
              onPress={() => {
                saveBoatName(name.trim());
                setSavedNote('Saved locally.');
              }}
              palette={palette}
              accessibilityHint="Stores the boat name on this phone only."
            />
            {savedNote !== null && (
              <Text style={[styles.fieldLabel, { color: palette.secondary }]}>{savedNote}</Text>
            )}
          </Panel>

          <Panel>
            <UnitRow
              title="Distance unit"
              options={DISTANCE_UNITS.map((u: DistanceUnit) => ({ value: u, label: DISTANCE_LABELS[u] }))}
              selected={settings.units.distance}
              onSelect={(u) => saveUnits({ ...settings.units, distance: u })}
              palette={palette}
            />
            <UnitRow
              title="Depth unit"
              options={DEPTH_UNITS.map((u: DepthUnit) => ({ value: u, label: DEPTH_LABELS[u] }))}
              selected={settings.units.depth}
              onSelect={(u) => saveUnits({ ...settings.units, depth: u })}
              palette={palette}
            />
            <UnitRow
              title="Speed unit"
              options={SPEED_UNITS.map((u: SpeedUnit) => ({ value: u, label: SPEED_LABELS[u] }))}
              selected={settings.units.speed}
              onSelect={(u) => saveUnits({ ...settings.units, speed: u })}
              palette={palette}
            />
          </Panel>

          <Panel>
            <Text style={[styles.fieldLabel, { color: palette.secondary }]}>Palette (manual day/night)</Text>
            <View style={styles.optionRow}>
              {(['day', 'night'] as const).map((p: PaletteName) => (
                <OptionButton
                  key={p}
                  label={p === 'day' ? 'Day' : 'Night'}
                  selected={settings.palette === p}
                  onPress={() => savePalette(p)}
                  palette={palette}
                />
              ))}
            </View>
          </Panel>

          <Panel>
            <Text style={[styles.fieldLabel, { color: palette.secondary }]}>Large targets during trips</Text>
            <View style={styles.optionRow}>
              {([true, false] as const).map((on) => (
                <OptionButton
                  key={String(on)}
                  label={on ? 'On' : 'Off'}
                  selected={settings.largeTargets === on}
                  onPress={() => saveLargeTargets(on)}
                  palette={palette}
                />
              ))}
            </View>
            <SecondaryText palette={palette}>
              On: controls are larger while a trip is active. Off: they keep their normal size. Labels and actions do not change.
            </SecondaryText>
          </Panel>

          <DimensionsPanel key={`${settings.units.depth}-${dataVersion}`} palette={palette} />

          <BackupPanel palette={palette} />
          <DiagnosticsPanel palette={palette} />

          <SecondaryText palette={palette}>
            Hull draft and air draft are stored only when you save them; blank means unknown and no default dimension is
            invented. Unit, palette and large-target changes apply immediately and persist across restarts.
          </SecondaryText>
          <AppButton
            label="Back to Boat"
            onPress={() => {
              router.back();
            }}
            palette={palette}
          />
        </Screen>
      </KeyboardAvoidingView>
    </>
  );
}

/** Hull and air draft, typed in the depth unit, stored in metres; blank is unknown (decision D10). */
function DimensionsPanel({ palette }: { palette: Palette }) {
  const { settings, boatDimensions, saveBoatDimensions } = useApp();
  const unit = settings.units.depth;
  const [hull, setHull] = useState(dimensionFieldText(boatDimensions.hullDraftM, unit));
  const [air, setAir] = useState(dimensionFieldText(boatDimensions.airDraftM, unit));
  const [errors, setErrors] = useState<{ hull: string | null; air: string | null }>({ hull: null, air: null });
  const [note, setNote] = useState<string | null>(null);
  const shown = (m: number | null) => `Saved: ${formatDimension(m, unit)}`;

  function save() {
    const h = parseDimensionInput(hull, unit, DIMENSION_LIMITS_M.hull);
    const a = parseDimensionInput(air, unit, DIMENSION_LIMITS_M.air);
    setErrors({ hull: h.ok ? null : h.error, air: a.ok ? null : a.error });
    if (!h.ok || !a.ok) {
      setNote('Not saved: fix the fields marked below.');
      return;
    }
    saveBoatDimensions(h.metres, a.metres);
    setNote('Saved locally.');
    announce('Boat dimensions saved locally.');
  }

  return (
    <Panel>
      <Text style={[styles.fieldLabel, { color: palette.secondary }]}>Boat dimensions</Text>
      <Field
        label={`Hull draft (${unit})`}
        value={hull}
        onChangeText={setHull}
        palette={palette}
        keyboardType="decimal-pad"
        hint={`${shown(boatDimensions.hullDraftM)}. Blank means unknown.`}
        error={errors.hull}
      />
      <Field
        label={`Air draft (${unit})`}
        value={air}
        onChangeText={setAir}
        palette={palette}
        keyboardType="decimal-pad"
        hint={`${shown(boatDimensions.airDraftM)}. Blank means unknown.`}
        error={errors.air}
      />
      <AppButton label="Save boat dimensions" onPress={save} palette={palette} accessibilityHint="Stores hull and air draft on this phone only, in metres." />
      {note !== null && <Text style={[styles.fieldLabel, { color: palette.secondary }]}>{note}</Text>}
    </Panel>
  );
}

/** F-OPS-03: a private troubleshooting file of counts and versions. It goes through the share preview (R14). */
function DiagnosticsPanel({ palette }: { palette: Palette }) {
  const { mode } = useApp();
  const [bundle, setBundle] = useState<DiagnosticBundle | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <Panel>
      <Text style={[styles.fieldLabel, { color: palette.secondary }]}>Diagnostics</Text>
      <SecondaryText palette={palette}>
        A file of versions and counts for troubleshooting. It holds no positions, names, notes, photos or tokens, and nothing is sent until you confirm.
      </SecondaryText>
      <AppButton
        label="Export diagnostics"
        onPress={() => {
          setMessage(null);
          setBundle(buildDiagnosticBundle(readDiagnosticInput(openLocalDb(), { appVersion: Constants.expoConfig?.version ?? 'unknown', buildVariant: mode.variant })));
        }}
        palette={palette}
      />
      {message !== null && <Text style={[styles.fieldLabel, { color: palette.secondary }]}>{message}</Text>}
      <SharePreview
        content={bundle === null ? null : diagnosticShare(bundle)}
        palette={palette}
        onCancel={() => setBundle(null)}
        onConfirm={() => {
          const b = bundle;
          setBundle(null);
          if (b === null) return;
          shareDiagnosticFile(diagnosticFileName(new Date().toISOString()), b.text).then(
            () => announce('Diagnostic file created.'),
            (e: unknown) => setMessage(`Diagnostics not shared: ${e instanceof Error ? e.message : String(e)}`),
          );
        }}
      />
    </Panel>
  );
}

const ENTITY_LABELS: Record<string, string> = {
  routes: 'Routes',
  route_revisions: 'Route revisions',
  route_drafts: 'Route drafts',
  marks: 'Marks',
  trips: 'Trips',
  track_points: 'Track fixes',
  catches: 'Catches',
  catch_media: 'Catch photos',
  settings: 'Settings',
  boat_profile: 'Boat profile',
};

const describeChange = (c: EntityChange) => (c.after === c.live ? `${c.live} (unchanged)` : `${c.live} → ${c.after}`);

/** Backup is user-initiated and local: a file the user saves where they choose. Restore is previewed, then explicit. */
function BackupPanel({ palette }: { palette: Palette }) {
  const { activeTrip, reloadFromDb } = useApp();
  // the verb in progress, or null; every backup control is disabled while one runs
  const [busy, setBusy] = useState<'export' | 'check' | 'restore' | null>(null);
  const [restoring, setRestoring] = useState<RestoreMode | null>(null);
  const [exported, setExported] = useState<ExportedBackup | null>(null);
  const [picked, setPicked] = useState<{ backup: PickedBackup; preview: Record<RestoreMode, EntityChange[]> } | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'warning' | 'info' } | null>(null);

  const fail = (what: string, e: unknown) => setMessage({ text: `${what}: ${e instanceof Error ? e.message : String(e)}`, tone: 'warning' });
  const closePicked = () => {
    picked?.backup.close();
    setPicked(null);
  };

  // Write locally first; the share preview then shows what the file holds before it leaves.
  const [toShare, setToShare] = useState<(ExportedBackup & { readonly uri: string }) | null>(null);
  function runExport() {
    setBusy('export');
    setMessage(null);
    setExported(null);
    try {
      const written = writeBackup(openLocalDb());
      setExported(written);
      setToShare(written);
    } catch (e) {
      fail('Backup not completed', e);
    } finally {
      setBusy(null);
    }
  }
  async function confirmShare(uri: string) {
    setToShare(null);
    try {
      await shareBackup(uri);
      announce('Backup file created.');
    } catch (e) {
      fail('Backup not shared', e);
    }
  }

  async function pick() {
    closePicked();
    setBusy('check');
    setMessage(null);
    try {
      const backup = await pickAndStage();
      if (backup !== null) setPicked({ backup, preview: previewRestore(openLocalDb(), backup.staged) });
    } catch (e) {
      fail('Backup refused, nothing on this phone was changed', e);
    } finally {
      setBusy(null);
    }
  }

  async function apply(mode: RestoreMode) {
    if (picked === null) return;
    setBusy('restore');
    setRestoring(mode);
    // let the in-progress label paint before the synchronous swap blocks the JS thread
    await new Promise((resolve) => setTimeout(resolve, 0));
    try {
      applyRestore(openLocalDb(), picked.backup.staged, expoMediaFiles, mode);
      setMessage({ text: mode === 'replace' ? 'Restored: library, settings and boat profile replaced from the backup.' : 'Merged: entities missing from this phone were added.', tone: 'info' });
      announce(mode === 'replace' ? 'Restored from backup.' : 'Merged from backup.');
      reloadFromDb();
    } catch (e) {
      fail('Restore not applied, nothing on this phone was changed', e);
    }
    closePicked();
    setRestoring(null);
    setBusy(null);
  }

  return (
    <Panel>
      <Text style={[styles.fieldLabel, { color: palette.secondary }]}>Backup and restore</Text>
      <SecondaryText palette={palette}>
        One file with every route, mark, trip, track, catch, original photo and setting. It holds exact positions (marks, tracks, photo locations): save it somewhere private. This app sends it nowhere else.
      </SecondaryText>
      <AppButton label={busy === 'export' ? 'Exporting…' : 'Export backup'} icon="download-outline" onPress={runExport} disabled={busy !== null} palette={palette} />
      <SharePreview
        content={toShare === null ? null : backupShare(toShare.manifest, toShare.size)}
        onCancel={() => {
          if (toShare !== null) discardBackup(toShare.uri);
          setToShare(null);
          setExported(null);
        }}
        onConfirm={() => {
          if (toShare !== null) void confirmShare(toShare.uri);
        }}
        palette={palette}
      />
      {exported !== null && (
        <>
          <Row label="File" value={exported.name} palette={palette} />
          <Row label="Size" value={`${(exported.size / 1048576).toFixed(2)} MiB`} palette={palette} />
          <Row label="Schema" value={String(exported.manifest.schemaVersion)} palette={palette} />
          <Row label="SHA-256" value={exported.sha256} palette={palette} valueFont="JetBrainsMono_400Regular" />
        </>
      )}
      <AppButton
        label={busy === 'check' ? 'Checking backup…' : 'Restore from backup…'}
        icon="refresh"
        onPress={() => void pick()}
        disabled={busy !== null || activeTrip !== undefined}
        palette={palette}
        accessibilityHint="Checks the whole file first and shows what would change. Nothing changes until you choose."
      />
      {activeTrip !== undefined && <Notice text="End the active trip before restoring." palette={palette} tone="info" />}
      {picked !== null && (
        <>
          <SecondaryText palette={palette}>
            {`Verified backup from ${picked.backup.staged.manifest.createdAt} (schema ${picked.backup.staged.manifest.schemaVersion}). Rows now → after:`}
          </SecondaryText>
          {(['merge', 'replace'] as const).map((mode) => (
            <View key={mode} style={styles.unitRow}>
              <Text style={[styles.fieldLabel, { color: palette.text }]}>
                {mode === 'merge' ? 'Merge: add what this phone lacks, keep everything here' : 'Replace: this phone matches the backup exactly'}
              </Text>
              {picked.preview[mode].map((c) => (
                <Row key={c.table} label={ENTITY_LABELS[c.table] ?? c.table} value={describeChange(c)} palette={palette} />
              ))}
            </View>
          ))}
          <AppButton label={restoring === 'merge' ? 'Restoring…' : 'Merge into this phone'} onPress={() => void apply('merge')} disabled={busy !== null} palette={palette} />
          <AppButton
            label={restoring === 'replace' ? 'Restoring…' : "Replace this phone's data"}
            tone="danger"
            disabled={busy !== null}
            onPress={() =>
              Alert.alert('Replace all library data?', 'Routes, marks, trips, catches, photos, settings and boat name on this phone become the backup’s.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Replace', style: 'destructive', onPress: () => void apply('replace') },
              ])
            }
            palette={palette}
          />
          <AppButton label="Cancel restore" onPress={closePicked} disabled={busy !== null} palette={palette} />
        </>
      )}
      {message !== null && <Notice text={message.text} palette={palette} tone={message.tone} />}
    </Panel>
  );
}

function UnitRow<T extends DistanceUnit | DepthUnit | SpeedUnit>({
  title,
  options,
  selected,
  onSelect,
  palette,
}: {
  title: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  selected: T;
  onSelect: (value: T) => void;
  palette: Palette;
}) {
  return (
    <View style={styles.unitRow}>
      <Text style={[styles.fieldLabel, { color: palette.secondary }]}>{title}</Text>
      <View style={styles.optionRow}>
        {options.map((option) => (
          <OptionButton
            key={option.value}
            label={option.label}
            selected={selected === option.value}
            onPress={() => {
              onSelect(option.value);
            }}
            palette={palette}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fieldLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 18 },
  input: {
    minHeight: TOUCH_TARGET,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: SPACE.s16,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
  },
  unitRow: { gap: CONTROL_GAP },
  optionRow: { flexDirection: 'row', gap: CONTROL_GAP },
});

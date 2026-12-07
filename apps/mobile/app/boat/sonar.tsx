import { File } from 'expo-file-system';
import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { openLocalDb } from '../../src/db/expoSqlite';
import { createAnnotation, listAnnotations } from '../../src/sonar/annotations';
import { displayUnknown, type SonarBundle } from '../../src/sonar/bundle';
import { getChannelIndexes, importSonarBundle, listSonarBundles, MAX_BUNDLE_BYTES } from '../../src/sonar/importer';
import { LEGEND, LEGEND_LINE, RECORDED_EYEBROW } from '../../src/sonar/legend';
import { waterfall } from '../../src/sonar/waterfall';
import { useApp } from '../../src/state/AppState';
import { FONT, PALETTES, SONAR_RAMP } from '../../src/theme/palette';
import { AppButton, Body, Field, OptionButton, Panel, Row, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';

export default function SonarScreen() {
  const { settings } = useApp();
  const palette = PALETTES[settings.palette];
  const db = openLocalDb();
  const [bundles, setBundles] = useState(() => listSonarBundles(db));
  const [selected, setSelected] = useState<string | null>(null);
  const [channelId, setChannelId] = useState<string | null>(null);
  const [json, setJson] = useState('');
  const [message, setMessage] = useState('');
  const [label, setLabel] = useState('');
  const [sampleIndex, setSampleIndex] = useState('');
  const [time, setTime] = useState('');
  const [annotationVersion, setAnnotationVersion] = useState(0);
  const bundle: SonarBundle | undefined = bundles.find(item => item.manifest.id === selected);
  const channel = bundle?.channels.find(item => item.id === channelId);
  const declared = bundle?.manifest.channels.find(item => item.id === channelId);
  const model = channel === undefined ? null : waterfall(channel.samples);
  const index = bundle === undefined || channelId === null ? undefined : getChannelIndexes(db, bundle.manifest.id).find(item => item.channelId === channelId);
  const annotations = bundle === undefined || channelId === null ? [] : listAnnotations(db, bundle.manifest.id, channelId);
  void annotationVersion;

  function importText(text: string) {
    try {
      const result = importSonarBundle(db, text);
      if (!result.ok) { setMessage(`Import refused: ${result.reason}`); return; }
      setBundles(listSonarBundles(db));
      setSelected(result.bundle.manifest.id);
      setChannelId(result.bundle.manifest.channels[0]?.id ?? null);
      setJson('');
      setMessage('Bundle imported locally. Provenance is shown below.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Import failed'); }
  }
  async function pickFile() {
    try {
      const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'application/octet-stream'] });
      if (picked.canceled) return;
      if (picked.result.size > MAX_BUNDLE_BYTES) { setMessage('Import refused: OVERSIZED_BYTES'); return; }
      importText(await picked.result.text());
    } catch (error) { setMessage(error instanceof Error ? error.message : 'File import failed'); }
  }
  function addAnnotation() {
    if (bundle === undefined || channelId === null) return;
    const at = time.trim() === '' ? null : Number(time);
    const sample = sampleIndex.trim() === '' ? null : Number(sampleIndex);
    try {
      createAnnotation(db, { bundleId: bundle.manifest.id, channelId, label, time: at, sampleIndex: sample });
      setAnnotationVersion(n => n + 1);
      setLabel(''); setSampleIndex(''); setTime(''); setMessage('Annotation saved locally.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Annotation failed'); }
  }
  const positions = index?.positionIndex.slice(0, 50) ?? [];
  const latitudes = positions.map(point => point.latitude);
  const longitudes = positions.map(point => point.longitude);
  const minLat = Math.min(...latitudes), maxLat = Math.max(...latitudes);
  const minLon = Math.min(...longitudes), maxLon = Math.max(...longitudes);
  return <>
    <Stack.Screen options={{ title: 'Recorded sonar' }} />
    <Screen>
      <BackRow to="Boat" palette={palette} />
      <Body palette={palette}>Recorded sonar bundles</Body>
      <SecondaryText palette={palette}>Offline, read-only replay of imported data. No GT56 recording or live sonar stream is available on this install. Only import data you trust.</SecondaryText>
      <Panel palette={palette}>
        <Field label="Paste bundle JSON" value={json} onChangeText={setJson} palette={palette} multiline />
        <AppButton label="Import pasted bundle" onPress={() => importText(json)} palette={palette} />
        <AppButton label="Pick local bundle file" onPress={() => void pickFile()} palette={palette} />
        {message === '' ? null : <SecondaryText palette={palette}>{message}</SecondaryText>}
      </Panel>
      {bundles.length === 0 ? <SecondaryText palette={palette}>No imported bundles.</SecondaryText> : bundles.map(item =>
        <OptionButton key={item.manifest.id} label={item.manifest.recordingLabel} selected={selected === item.manifest.id}
          onPress={() => { setSelected(item.manifest.id); setChannelId(item.manifest.channels[0]?.id ?? null); }} palette={palette} />)}
      {bundle === undefined ? null : <Panel palette={palette}>
        <Row label="Recording" value={bundle.manifest.recordingLabel} palette={palette} />
        <Row label="Provenance" value={bundle.manifest.provenance} palette={palette} />
        <Row label="Source device" value={displayUnknown(bundle.manifest.sourceDevice)} palette={palette} />
        <Row label="Time base" value={bundle.manifest.timeBase.unit} palette={palette} />
        <Row label="Time origin" value={displayUnknown(bundle.manifest.timeBase.origin)} palette={palette} />
        {bundle.manifest.channels.length === 0 ? <SecondaryText palette={palette}>Zero channels in this bundle; no sonar view is available.</SecondaryText> :
          bundle.manifest.channels.map(item => <OptionButton key={item.id} label={item.label} selected={channelId === item.id}
            onPress={() => setChannelId(item.id)} palette={palette} />)}
      </Panel>}
      {channel === undefined || declared === undefined || model === null ? null : <Panel palette={palette}>
        <Row label="Channel" value={declared.label} palette={palette} />
        <Row label="Intensity unit" value={declared.unit} palette={palette} />
        <Row label="Depth unit" value={declared.depthUnit ?? 'unknown'} palette={palette} />
        <Row label="Position unit" value={declared.positionUnit ?? 'unknown'} palette={palette} />
        <Row label="Channel state" value={model.state} palette={palette} />
        {model.state === 'empty' ? <SecondaryText palette={palette}>No samples in this channel.</SecondaryText> : <>
          <Text style={{ fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.8, color: palette.secondary }}>{RECORDED_EYEBROW}</Text>
          <ScrollView horizontal accessibilityLabel="Sonar waterfall">
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 2 }}>
              {model.columns.slice(0, 80).map(column => <View key={column.sampleIndex} style={{ width: 6 }}>
                {column.buckets.slice(0, 64).map((bucket, i) =>
                  <View key={i} style={{ height: 4, backgroundColor: SONAR_RAMP[bucket] ?? palette.secondary }} />)}
                {column.partial ? <View style={{ height: 8, borderWidth: 1, borderColor: palette.warning }} /> : null}
              </View>)}
            </View>
          </ScrollView></>}
        {model.state === 'empty' ? null : <>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }} accessibilityLabel="Intensity legend, four steps from lowest to highest">
            {LEGEND.map(step => <View key={step.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 16, height: 16, backgroundColor: step.color, borderWidth: 1, borderColor: palette.secondary }} />
              <Text style={{ fontFamily: FONT.label, fontSize: 13, lineHeight: 18, color: palette.secondary }}>{step.label}</Text>
            </View>)}
          </View>
          <SecondaryText palette={palette}>{LEGEND_LINE}</SecondaryText>
        </>}
        {model.columns.length > 80 ? <SecondaryText palette={palette}>Showing first 80 of {model.columns.length} columns.</SecondaryText> : null}
        {model.state === 'partial' ? <SecondaryText palette={palette}>Partial channel: missing intensity samples are outlined, not filled.</SecondaryText> : null}
        <Body palette={palette}>Position chart</Body>
        {positions.length === 0 ? <SecondaryText palette={palette}>No indexed positions.</SecondaryText> : <>
          <View accessibilityLabel="Recorded position chart" style={{ height: 160, borderWidth: 1, borderColor: palette.secondary }}>
            {positions.map(point => <View key={point.sampleIndex} style={{
              position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: palette.accent,
              left: `${maxLon === minLon ? 50 : 5 + 90 * (point.longitude - minLon) / (maxLon - minLon)}%`,
              top: `${maxLat === minLat ? 50 : 5 + 90 * (maxLat - point.latitude) / (maxLat - minLat)}%`,
            }} />)}
          </View>
          <SecondaryText palette={palette}>Latitude {minLat}–{maxLat}; longitude {minLon}–{maxLon} degrees. Showing {positions.length} recorded positions.</SecondaryText>
        </>}
        <Row label="Time index entries" value={index === undefined ? 'unknown' : String(index.timeIndex.length)} palette={palette} />
        <Row label="Position index entries" value={index === undefined ? 'unknown' : String(index.positionIndex.length)} palette={palette} />
        <Body palette={palette}>Annotations</Body>
        <Field label="Annotation label" value={label} onChangeText={setLabel} palette={palette} />
        <Field label="Sample index (optional)" value={sampleIndex} onChangeText={setSampleIndex} palette={palette} keyboardType="numeric" />
        <Field label={`Time in ${bundle?.manifest.timeBase.unit ?? 'unknown'} (optional)`} value={time} onChangeText={setTime} palette={palette} keyboardType="numeric" />
        <AppButton label="Add annotation" onPress={addAnnotation} palette={palette} />
        {annotations.length === 0 ? <SecondaryText palette={palette}>No annotations.</SecondaryText> :
          annotations.map(item => <Row key={item.id} label={item.label} value={item.sampleIndex === null ? `time ${item.time}` : `sample ${item.sampleIndex}`} palette={palette} />)}
      </Panel>}
    </Screen>
  </>;
}

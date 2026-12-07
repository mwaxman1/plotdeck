import { router, Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { BAND_NAMES, depthText, featureDetail, qualityAt } from '../../../src/chart/featureIndex';
import { useActivePack } from '../../../src/chart/useActivePack';
import { formatLatLon } from '../../../src/geo';
import { useApp } from '../../../src/state/AppState';
import { PALETTES } from '../../../src/theme/palette';
import { AppButton, Body, Heading, Notice, Panel, Row, Screen, SecondaryText } from '../../../src/ui/Blocks';
import { BackRow } from '../../../src/ui/BackRow';

/** Inspection of one chart object: every value is read from the pack's feature index. */
export default function ChartFeatureScreen() {
  const { settings } = useApp();
  const palette = PALETTES[settings.palette];
  const { fid } = useLocalSearchParams<{ fid: string }>();
  const { pack, problem } = useActivePack();
  const f = pack === null || typeof fid !== 'string' ? undefined : featureDetail(pack.index, fid);
  if (pack === null || f === undefined) {
    return (
      <Screen>
        <BackRow to="Chart" palette={palette} />
        <Stack.Screen options={{ title: 'Chart object' }} />
        <Notice text={problem ?? (pack === null ? 'No chart pack is active.' : 'This object is not in the active chart pack.')} palette={palette} />
      </Screen>
    );
  }
  const c = f.cellInfo;
  const depth = depthText(f.depthMin, f.depthMax, f.datum?.depthUnits ?? c.depthUnits);
  const quality = qualityAt(pack.index, f.center, f.cell);
  return (
    <>
      <Stack.Screen options={{ title: f.name ?? f.className }} />
      <Screen>
        <BackRow to="Chart" palette={palette} />
        <Heading palette={palette}>{f.name ?? f.className}</Heading>
        <SecondaryText palette={palette}>{pack.row.manifest.label}</SecondaryText>
        <Panel>
          <Row label="Class" value={`${f.className} (${f.objl})`} palette={palette} />
          <Row label="Geometry" value={f.prim} palette={palette} />
          <Row label="Position" value={formatLatLon(f.center)} palette={palette} />
          <Row label="Depth" value={depth ?? '— (not recorded on this object)'} palette={palette} />
          <Row
            label="Sounding datum here"
            value={f.datum === null ? 'unknown — outside this cell’s coverage' : `${f.datum.name} (${f.datum.source === 'M_SDAT' ? 'local M_SDAT area' : 'cell DSPM'})`}
            palette={palette}
          />
          <Row label="Horizontal datum" value={c.horizontalDatum} palette={palette} />
          <Row label="Vertical datum (heights)" value={c.verticalDatum} palette={palette} />
          <Row label="Scale band" value={`${BAND_NAMES[c.band] ?? `band ${c.band}`}`} palette={palette} />
          <Row label="Compilation scale" value={c.compilationScale === null ? 'unknown' : `1:${c.compilationScale.toLocaleString('en-US')}`} palette={palette} />
          <Row label="Survey quality (CATZOC)" value={quality === null ? 'unknown — no M_QUAL area here' : quality.meaning} palette={palette} />
        </Panel>
        <Panel>
          <Body palette={palette}>Attributes (source record)</Body>
          {f.attributes.length === 0 ? <SecondaryText palette={palette}>No attributes on this record.</SecondaryText> : null}
          {f.attributes.map((a) => (
            <Row key={a.acronym} label={a.acronym} value={a.meaning === null ? a.value : `${a.value} — ${a.meaning}`} palette={palette} />
          ))}
        </Panel>
        <Panel>
          <Body palette={palette}>Provenance</Body>
          <Row label="Source cell" value={`${c.name} — ${c.title}`} palette={palette} />
          <Row label="Edition / update" value={`${c.edition} / ${c.update}`} palette={palette} />
          <Row label="Issue date" value={c.issueDate ?? 'unknown'} palette={palette} />
          <Row label="Update applied" value={c.updateDate ?? 'unknown'} palette={palette} />
          <Row label="Record (RCID / RVER)" value={`${f.rcid} / ${f.rver ?? '—'}`} palette={palette} />
          <Row label="LNAM" value={f.lnam ?? '—'} palette={palette} />
          <Row label="FIDN / FIDS" value={`${f.fidn ?? '—'} / ${f.fids ?? '—'}`} palette={palette} />
        </Panel>
        <AppButton
          label="Show on chart"
          icon="map-outline"
          onPress={() => router.dismissTo({ pathname: '/(tabs)/chart', params: { at: `${f.center.lon},${f.center.lat}` } })}
          palette={palette}
        />
      </Screen>
    </>
  );
}

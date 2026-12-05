import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { FIXTURE_LABEL, INSTRUMENT_SOURCES } from '../../src/instruments/sources';
import { parseSignalK, type DeltaResult } from '../../src/instruments/signalK';
import { useApp } from '../../src/state/AppState';
import { PALETTES } from '../../src/theme/palette';
import { AppButton, Body, CapabilityStatusRow, Field, Panel, Row, Screen, SecondaryText } from '../../src/ui/Blocks';
import { Divider } from '../../src/ui/Divider';
import { BackRow } from '../../src/ui/BackRow';

export default function InstrumentsScreen() {
  const { settings } = useApp();
  const palette = PALETTES[settings.palette];
  const [text, setText] = useState('');
  const [result, setResult] = useState<DeltaResult | null>(null);
  const [devOpen, setDevOpen] = useState(false);
  return <>
    <Stack.Screen options={{ title: 'Instrument sources' }} />
    <Screen>
      <BackRow to="Boat" palette={palette} />
      <Body palette={palette}>Instrument sources</Body>
      <SecondaryText palette={palette}>{FIXTURE_LABEL}</SecondaryText>
      <SecondaryText palette={palette}>Offline parser only. No boat feed or NMEA 2000 bus is connected. Pasted fixture data is not live telemetry.</SecondaryText>
      {INSTRUMENT_SOURCES.map(source => <Panel key={source.id} palette={palette}>
        <CapabilityStatusRow label={source.label} status={source.status} link={source.link} palette={palette} />
        <Row label="Transport" value={source.transport} palette={palette} />
        <Row label="Evidence time" value={source.at ?? '—'} palette={palette} />
        <SecondaryText palette={palette}>{source.evidence}</SecondaryText>
      </Panel>)}
      <AppButton label={devOpen ? 'Hide developer section' : 'Developer: paste a Signal K delta'} onPress={() => setDevOpen((o) => !o)} palette={palette} />
      {!devOpen ? null : <Panel palette={palette}>
        <Field label="Paste a Signal K delta" value={text} onChangeText={setText} palette={palette} multiline />
        <AppButton label="Parse locally" onPress={() => setResult(parseSignalK(text))} palette={palette} />
        {result === null ? null : result.ok ? result.observations.map((item, index) =>
          <React.Fragment key={index}>
            <Divider palette={palette} />
            <SecondaryText palette={palette}>{FIXTURE_LABEL}</SecondaryText>
            <Row label="Path" value={item.path} palette={palette} />
            <Row label="Result" value={item.kind} palette={palette} />
            <Row label="Time" value={item.at ?? '—'} palette={palette} />
            {item.kind === 'recognized' ? <SecondaryText palette={palette}>{JSON.stringify(item.value)}</SecondaryText> :
              item.kind === 'unparseable' ? <SecondaryText palette={palette}>{item.reason}</SecondaryText> : null}
          </React.Fragment>) : <SecondaryText palette={palette}>Parse failed: {result.reason}</SecondaryText>}
      </Panel>}
    </Screen>
  </>;
}

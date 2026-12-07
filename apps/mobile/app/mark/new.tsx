import { router, Stack } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { packStore } from '../../src/chart/useActivePack';
import { coordinatePreview, saveEnteredMark } from '../../src/chartControls';
import { useApp } from '../../src/state/AppState';
import { FONT, PALETTES } from '../../src/theme/palette';
import { AppButton, Field, Heading, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';

export default function NewMarkScreen() {
  const { settings, lib, touch } = useApp();
  const palette = PALETTES[settings.palette];
  const [name, setName] = useState('');
  const [coords, setCoords] = useState('');
  // Whether a pack is active decides one line of the preview; it is not live data.
  const hasPack = useMemo(() => packStore().active() !== undefined, []);
  const parsed = coordinatePreview(coords);
  const ready = parsed.ok && name.trim() !== '';
  return (
    <>
      <Stack.Screen options={{ title: 'New mark' }} />
      <Screen>
        <BackRow to="Library" palette={palette} />
        <Heading palette={palette}>New mark by coordinates</Heading>
        <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. North ledge" palette={palette} />
        <Field label="Position" value={coords} onChangeText={setCoords} placeholder="35 54.000 N 075 36.000 W" palette={palette} />
        <Text style={[styles.preview, { color: parsed.ok ? palette.text : palette.secondary }]}>
          {coords.trim() === '' ? 'Degrees + decimal minutes, DMS or decimal degrees.' : parsed.ok ? parsed.text : parsed.error}
        </Text>
        {coords.trim() !== '' && parsed.ok && !hasPack ? <SecondaryText palette={palette}>No chart pack — plotting sheet only.</SecondaryText> : null}
        <AppButton
          label="Save mark"
          icon="save"
          disabled={!ready}
          tone="primary"
          onPress={() => {
            const id = saveEnteredMark(lib, parsed, name);
            if (id === null) return;
            touch();
            router.replace({ pathname: '/mark/[id]', params: { id } });
          }}
          palette={palette}
        />
        {!ready ? <SecondaryText palette={palette}>Needs a name and a valid position.</SecondaryText> : null}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({ preview: { fontFamily: FONT.mono, fontSize: 13, lineHeight: 18 } });

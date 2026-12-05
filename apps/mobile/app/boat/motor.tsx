import { router, Stack } from 'expo-router';
import React, { useState } from 'react';
import { Platform } from 'react-native';
import { inspectIphoneCapability } from '../../modules/plotdeck-motor-diagnostics';
import {
  DISABLED_MOTOR_CONTROLS,
  MOTOR_AUTHORITY,
  MOTOR_STOP_NOTE,
  MOTOR_TRANSPORT_STATUS,
  PROP_STATE,
} from '../../src/motor/motorState';
import type { IphoneCapability } from '../../src/motor/iphoneCapability';
import { MOTOR_CAPABILITIES } from '../../src/status/capability';
import { useApp } from '../../src/state/AppState';
import { PALETTES } from '../../src/theme/palette';
import {
  AppButton,
  Body,
  CapabilityStatusRow,
  DisabledRow,
  Heading,
  ListRow,
  Panel,
  Row,
  Screen,
  SecondaryText,
  Section,
  type IconName,
} from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';
import { IphoneCapabilityPanel } from '../../src/ui/IphoneCapabilityPanel';

/**
 * Read-only motor facts. Nothing on this screen transmits: link inspection, the session
 * handshake probe and capture replay live on Motor link diagnostics (decision D3).
 */
export default function MotorPanelScreen() {
  const { settings, mode } = useApp();
  const palette = PALETTES[settings.palette];
  const [iphone, setIphone] = useState<IphoneCapability | null>(null);
  const [inspecting, setInspecting] = useState(false);
  return (
    <>
      <Stack.Screen options={{ title: 'Motor panel' }} />
      <Screen>
        <BackRow to="Boat" palette={palette} />
        <Heading palette={palette}>Motor panel — no control</Heading>
        <Body palette={palette}>{mode.motorLine}</Body>
        <Panel>
          <Row label="PROP STATE" value={PROP_STATE} palette={palette} />
          <Row label="Motor authority" value={MOTOR_AUTHORITY} palette={palette} />
          <Row label="Transport" value="diagnostic only" palette={palette} />
        </Panel>
        <Section palette={palette}>Capability status</Section>
        <Panel palette={palette}>
          {MOTOR_CAPABILITIES.map((row) => (
            <CapabilityStatusRow key={row.label} label={row.label} status={row.status} link={row.link} palette={palette} />
          ))}
          <SecondaryText palette={palette}>{MOTOR_TRANSPORT_STATUS}</SecondaryText>
        </Panel>
        {Platform.OS === 'ios' ? (
          <>
            <AppButton
              label={inspecting ? 'Inspecting…' : 'Inspect iPhone capability'}
              disabled={inspecting}
              onPress={() => {
                setInspecting(true);
                void inspectIphoneCapability()
                  .then(setIphone)
                  .finally(() => setInspecting(false));
              }}
              palette={palette}
            />
            {iphone === null ? null : <IphoneCapabilityPanel result={iphone} palette={palette} />}
          </>
        ) : null}
        <Section palette={palette}>Controls not available</Section>
        <Panel>
          {DISABLED_MOTOR_CONTROLS.map((control) => (
            <DisabledRow
              key={control.action}
              action={control.action}
              reason={control.reason}
              icon={control.icon as IconName}
              palette={palette}
            />
          ))}
        </Panel>
        <SecondaryText palette={palette}>{MOTOR_STOP_NOTE}</SecondaryText>
        <ListRow
          title="Link diagnostics"
          subtitle={mode.handshakeProbe ? 'Bluetooth inspection, session handshake probe, capture replay' : 'Bluetooth inspection and capture replay · receive only'}
          icon="pulse-outline"
          onPress={() => router.push('/boat/motor-diagnostics')}
          palette={palette}
        />
      </Screen>
    </>
  );
}

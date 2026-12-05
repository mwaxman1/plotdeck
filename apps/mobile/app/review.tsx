import { router, Stack } from 'expo-router';
import React from 'react';
import { reviewPositionValue } from '../src/bootflow';
import { MOTOR_AUTHORITY, PROP_STATE } from '../src/motor/motorState';
import { formatUnits } from '../src/settings';
import { useApp } from '../src/state/AppState';
import { usePosition } from '../src/state/Position';
import { PALETTES, ZONE_GAP } from '../src/theme/palette';
import { AppButton, Body, Heading, Panel, Row, Screen, SecondaryText } from '../src/ui/Blocks';

export default function ReviewScreen() {
  const { settings, boatName, activeTrip } = useApp();
  const { state } = usePosition();
  const palette = PALETTES[settings.palette];
  return (
    <>
      <Stack.Screen options={{ title: 'Local review' }} />
      <Screen
        footer={
        <AppButton
          label="Continue locally"
          onPress={() => {
            // Not '/': the boot flow stays `review` for this whole process, so the root
            // redirect would bounce straight back here. The tabs are reached only via
            // this explicit navigation.
            router.replace('/(tabs)/chart');
          }}
          palette={palette}
          tone="primary"
          large
          accessibilityHint="Dismisses the review state and opens the five tabs. Nothing is started or armed."
        />
        }
      >
        <Heading palette={palette}>Local review — starting disarmed</Heading>
        <Body palette={palette}>
          PlotDeck restarted. It never auto-resumes any control state. No signup, network or motor is
          involved — everything below comes from this phone only.
        </Body>
        <Panel>
          <Row label="Boat name" value={boatName === '' ? 'unknown' : boatName} palette={palette} />
          <Row label="Units" value={formatUnits(settings.units)} palette={palette} />
          <Row label="Palette" value={settings.palette === 'day' ? 'Day' : 'Night'} palette={palette} />
          <Row label="Motor authority" value={MOTOR_AUTHORITY} palette={palette} />
          <Row label="PROP STATE" value={PROP_STATE} palette={palette} />
          <Row label="Active trip" value={activeTrip === undefined ? 'none' : activeTrip.name} palette={palette} />
          <Row label="Position" value={reviewPositionValue(settings.positionEnabled, state.kind === 'denied')} palette={palette} />
        </Panel>
        {activeTrip !== undefined ? (
          <SecondaryText palette={palette}>
            The trip is still open: its effort time includes the time PlotDeck was closed, and no track was recorded meanwhile.
            End it on the Trips tab if you have stopped fishing.
          </SecondaryText>
        ) : null}
        <SecondaryText palette={palette}>
          Values are the last locally saved values; anything not saved yet is shown as unknown.
          Motor authority and prop state never carry over between launches in this build. Position resumes only if the OS
          still grants the permission.
        </SecondaryText>
        <SecondaryText palette={palette}>Guidance, crew publishing and listening do not resume after a restart.</SecondaryText>
      </Screen>
    </>
  );
}

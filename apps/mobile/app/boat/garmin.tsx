import { router, Stack, useFocusEffect } from 'expo-router';
import React, { useCallback, useReducer, useState } from 'react';
import { observeDiscovery, startDiscovery, stopDiscovery } from '../../modules/plotdeck-network-diagnostics';
import { initialDiscovery, reduceDiscovery } from '../../src/garmin/discovery';
import { DISCOVERY_RUNNING_LINE, garminPrimary, LIVE_SONAR_NEEDS, LIVE_SONAR_REASON, observedText } from '../../src/garmin/screenModel';
import { acknowledgeBackup, currentBackupAck, PLOTTER_BACKUP_CHECKLIST } from '../../src/garmin/merge';
import { useApp } from '../../src/state/AppState';
import { PALETTES } from '../../src/theme/palette';
import { GARMIN_CAPABILITIES, GARMIN_DISCOVERY_TIERS } from '../../src/status/capability';
import { AppButton, CapabilityStatusRow, Heading, OptionButton, Panel, Row, Screen, SecondaryText, Section } from '../../src/ui/Blocks';
import { Divider } from '../../src/ui/Divider';
import { BackRow } from '../../src/ui/BackRow';

export default function GarminScreen() {
  const { settings } = useApp();
  const palette = PALETTES[settings.palette];
  const [discovery, dispatch] = useReducer(reduceDiscovery, initialDiscovery);
  const [scanning, setScanning] = useState(false);
  const [checked, setChecked] = useState<readonly string[]>([]);
  const [backupAck, setBackupAck] = useState(currentBackupAck);

  useFocusEffect(useCallback(() => {
    const subscription = observeDiscovery(event => dispatch(event));
    return () => { subscription?.remove(); setScanning(false); void stopDiscovery(); };
  }, []));

  async function start() {
    dispatch({ kind: 'reset' });
    setScanning(true);
    try { await startDiscovery(); }
    catch (error) {
      setScanning(false);
      dispatch({ kind: 'error', at: new Date().toISOString(), evidence: error instanceof Error ? error.message : 'Discovery failed' });
    }
  }

  const primary = garminPrimary({ scanning, ticked: backupAck !== null ? PLOTTER_BACKUP_CHECKLIST.length : checked.length, total: PLOTTER_BACKUP_CHECKLIST.length, acknowledged: backupAck !== null });

  async function stop() {
    setScanning(false);
    await stopDiscovery();
  }
  return (
    <>
      <Stack.Screen options={{ title: 'Garmin' }} />
      <Screen>
        <BackRow to="Boat" palette={palette} />
        <Heading palette={palette}>Garmin connection</Heading>
        <SecondaryText palette={palette}>ECHOMAP UHD2 92sv · GT56. PlotDeck is not connected to this plotter.</SecondaryText>
        <Section palette={palette}>Capability status</Section>
        <Panel palette={palette}>
          {GARMIN_CAPABILITIES.map((row) => (
            <CapabilityStatusRow key={row.label} label={row.label} status={row.status} link={row.link} palette={palette} />
          ))}
        </Panel>
        <SecondaryText palette={palette}>{LIVE_SONAR_REASON}</SecondaryText>
        <SecondaryText palette={palette}>{LIVE_SONAR_NEEDS} A third-party live GT56 stream has not been established and is not enabled.</SecondaryText>
        <Section palette={palette}>Direct Wi-Fi discovery</Section>
        <SecondaryText palette={palette}>
          Join the UHD2 Wi-Fi network with this phone first; discovery needs the plotter's own Wi-Fi, not the internet. Wi-Fi pairing alone does not establish access to waypoints, instruments or live sonar. The probe runs only after your tap and reads no user data. It lists services advertising a Garmin, ECHOMAP or UHD2 name and sends a bounded HTTP OPTIONS request only if the plotter advertises an HTTP service; only a reply from an advertised HTTP service counts as tier 2. No data decoder or live sonar stream is installed.
        </SecondaryText>
        <Panel palette={palette}>
          <AppButton label="Start discovery" onPress={() => void start()} disabled={scanning} palette={palette} tone={primary === 'discovery' ? 'primary' : 'default'} />
          <AppButton label="Stop discovery" onPress={() => void stop()} disabled={!scanning} palette={palette} />
          {scanning ? <SecondaryText palette={palette}>{DISCOVERY_RUNNING_LINE}</SecondaryText> : null}
          {GARMIN_DISCOVERY_TIERS.map(tier => {
            const observation = discovery[tier.key];
            return <React.Fragment key={tier.key}>
              <Divider palette={palette} />
              <CapabilityStatusRow label={tier.label} status={tier.status} link={tier.link} palette={palette} />
              <Row label="Observed" value={observedText(observation)} palette={palette} />
              <SecondaryText palette={palette}>{observation.evidence}</SecondaryText>
              <Row label="Time" value={observation.at ?? '—'} palette={palette} />
            </React.Fragment>;
          })}
          {discovery.services.map(service => <SecondaryText key={service.id} palette={palette}>Advertised: {service.name} · {service.serviceType} · {service.at}</SecondaryText>)}
          {discovery.error === null ? null : <SecondaryText palette={palette}>{discovery.error}</SecondaryText>}
        </Panel>
        <Section palette={palette}>File exchange</Section>
        <Section palette={palette}>Plotter backup checklist</Section>
        <Panel palette={palette}>
          <SecondaryText palette={palette}>
            Before any PlotDeck file goes onto the plotter, back up the plotter's own waypoints, routes and tracks. PlotDeck cannot see the plotter; it records only that you confirmed each step, for this app session.
          </SecondaryText>
          {PLOTTER_BACKUP_CHECKLIST.map((item) => (
            <OptionButton
              key={item.id}
              label={item.text}
              selected={backupAck !== null || checked.includes(item.id)}
              onPress={() => setChecked(checked.includes(item.id) ? checked.filter((id) => id !== item.id) : [...checked, item.id])}
              palette={palette}
            />
          ))}
          <AppButton
            label={backupAck === null ? 'I have backed up the plotter' : 'Backup confirmed'}
            icon="shield-checkmark-outline"
            disabled={backupAck !== null || checked.length < PLOTTER_BACKUP_CHECKLIST.length}
            onPress={() => setBackupAck(acknowledgeBackup(checked))}
            palette={palette}
            tone={primary === 'backup' ? 'primary' : 'default'}
          />
          <Row label="Backup confirmed" value={backupAck?.at ?? '—'} palette={palette} />
        </Panel>
        <SecondaryText palette={palette}>
          Then open a saved mark, route, or trip and choose Export GPX for Garmin. The share sheet creates a file handoff; it cannot confirm import. On the plotter, merge a named test item rather than replacing existing data.
        </SecondaryText>
        <AppButton label="Choose an item in Library" icon="folder-open-outline" onPress={() => router.push('/(tabs)/library')} palette={palette} />
        <AppButton
          label="Import the plotter's re-export (round trip)"
          icon="download-outline"
          disabled={backupAck === null}
          onPress={() => router.push('/import?roundTrip=1')}
          palette={palette}
        />
        <SecondaryText palette={palette}>
          Start with one waypoint, then a three-point route, then a track. Compare names, order and coordinates on the plotter and on export-back. GPX transfers do not steer the trolling motor.
        </SecondaryText>
      </Screen>
    </>
  );
}

import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { developerGroup, oldestSectionAt, boatAreaRows, sonarBundleCount, type BoatAreaKey } from '../../src/boatAreas';
import { SECTION_KEYS, type CoastalSnapshot } from '../../src/weather/coastal';
import { formatDimension } from '../../src/boatProfile';
import { openLocalDb } from '../../src/db/expoSqlite';
import { BOAT_BANKS, levelText, phonePower, runtimeRange } from '../../src/power';
import { formatUnits } from '../../src/settings';
import { useApp } from '../../src/state/AppState';
import { usePowerSamples } from '../../src/state/PowerSampler';
import { useNow } from '../../src/state/Position';
import { formatDuration } from '../../src/status/statusModel';
import { PALETTES } from '../../src/theme/palette';
import { createCoastalCache } from '../../src/weather/cache';
import { usePowerState } from 'expo-battery';
import { Heading, ListRow, Notice, Panel, Row, Screen, SecondaryText, type IconName } from '../../src/ui/Blocks';

/** Each area has its own glyph; none repeats a tab glyph (docs/ux 03 §6). */
const AREA_ICONS: Record<BoatAreaKey, IconName> = {
  motor: 'speedometer-outline',
  garmin: 'tablet-landscape-outline',
  instruments: 'pulse-outline',
  sonar: 'analytics-outline',
  weather: 'cloud-outline',
};

const GO: Record<BoatAreaKey, () => void> = {
  motor: () => router.push('/boat/motor'),
  garmin: () => router.push('/boat/garmin'),
  instruments: () => router.push('/boat/instruments'),
  sonar: () => router.push('/boat/sonar'),
  weather: () => router.push('/weather'),
};

const coastalOldest = (snap: CoastalSnapshot | null): string | null => (snap === null ? null : oldestSectionAt(SECTION_KEYS.map((k) => snap[k])));

export default function BoatScreen() {
  const { settings, boatName, boatDimensions } = useApp();
  const palette = PALETTES[settings.palette];
  const phone = phonePower(usePowerState());
  const now = useNow(60_000);
  // the sampler is mounted once in app/_layout.tsx, so the range keeps accumulating on other tabs
  const samples = usePowerSamples();
  // iOS reports battery level in 5% steps
  const range = runtimeRange(samples, now, Platform.OS === 'ios' ? 0.05 : 0.01);
  // facts owned by other screens are re-read each time this tab gains focus
  const [focusCount, setFocusCount] = useState(0);
  useFocusEffect(useCallback(() => setFocusCount((n) => n + 1), []));
  const areas = useMemo(() => {
    const db = openLocalDb();
    return boatAreaRows({ bundleCount: sonarBundleCount(db), coastalRetrievedAt: coastalOldest(createCoastalCache(db).get()), nowMs: now });
  }, [now, focusCount]);
  const depth = settings.units.depth;
  const [devOpen, setDevOpen] = useState(false);
  const dev = developerGroup(devOpen);
  return (
    <Screen>
      <Heading palette={palette}>Boat</Heading>
      <Panel>
        <Row label="Boat name" value={boatName === '' ? 'unknown' : boatName} palette={palette} />
        <Row label="Units" value={formatUnits(settings.units)} palette={palette} />
        <Row label="Hull draft" value={formatDimension(boatDimensions.hullDraftM, depth)} palette={palette} />
        <Row label="Air draft" value={formatDimension(boatDimensions.airDraftM, depth)} palette={palette} />
      </Panel>
      <SecondaryText palette={palette}>
        Hull draft and air draft are what you enter in Boat settings; blank means unknown and no value is assumed.
        The app does not measure them.
      </SecondaryText>
      {areas.map((area) => (
        <ListRow key={area.key} title={area.title} subtitle={area.subtitle} icon={AREA_ICONS[area.key]} onPress={GO[area.key]} palette={palette} />
      ))}
      <Panel palette={palette}>
        <Row label="Phone battery" value={phone.level === null ? 'unknown' : levelText(phone.level)} palette={palette} />
        <Row label="Phone power state" value={phone.charge} palette={palette} />
        <Row label="Power saver" value={phone.lowPower ? 'reported on' : 'not reported on'} palette={palette} />
        <Row label="Thermal" value="unknown · no OS thermal reading in this build" palette={palette} />
        <Row label="Runtime (measured range)" value={range.kind === 'range' ? `${formatDuration(range.lowMs)} – ${formatDuration(range.highMs)}` : `— (${range.reason})`} palette={palette} />
        {phone.lowPower ? <Notice text="Power saver is on: the OS may slow location and screen updates." palette={palette} tone="info" /> : null}
        <SecondaryText palette={palette}>
          Phone readings come from the operating system. The runtime range comes only from this phone's own measured drain
          while unplugged at a steady load; charging, a load change or a gap in readings restarts it.
        </SecondaryText>
        {BOAT_BANKS.map((bank) => (
          <React.Fragment key={bank.name}>
            <Row label={bank.name} value={bank.state} palette={palette} />
            <SecondaryText palette={palette}>Needs {bank.needs}.</SecondaryText>
          </React.Fragment>
        ))}
      </Panel>
      <ListRow
        title="Boat settings"
        subtitle="Boat name, hull and air draft, units, palette, large targets, backup and restore"
        icon="settings-outline"
        onPress={() => router.push('/boat/settings')}
        palette={palette}
      />
      <ListRow title={dev.title} subtitle={dev.subtitle} icon="construct-outline" onPress={() => setDevOpen((o) => !o)} palette={palette} />
      {dev.rows.map((area) => (
        <ListRow key={area.key} title={area.title} subtitle={area.subtitle} icon={AREA_ICONS[area.key]} onPress={GO[area.key]} palette={palette} />
      ))}
    </Screen>
  );
}

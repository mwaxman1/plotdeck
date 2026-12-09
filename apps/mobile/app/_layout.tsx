import { Inter_400Regular, Inter_600SemiBold, useFonts } from '@expo-google-fonts/inter';
import { JetBrainsMono_400Regular, JetBrainsMono_500Medium, useFonts as useMonoFonts } from '@expo-google-fonts/jetbrains-mono';
import { usePowerState } from 'expo-battery';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { chartStatus } from '../src/chart/useActivePack';
import { openLocalDb } from '../src/db/expoSqlite';
import { phonePower, reserveAlert } from '../src/power';
import { ActivityProvider, useActivity } from '../src/state/Activity';
import { AppProvider, useApp } from '../src/state/AppState';
import { CrewSessionProvider } from '../src/state/CrewSession';
import { PowerSampler } from '../src/state/PowerSampler';
import { PositionProvider, positionStatus, TrackRecorder, useNow, usePosition } from '../src/state/Position';
import { PALETTES } from '../src/theme/palette';
import { Banner } from '../src/ui/Banner';
import { DENSITY, DENSITY_LABEL, DensityContext, densityFor } from '../src/ui/density';
import { ConserveContext, useConserve } from '../src/ui/motion';
import { StatusRegion } from '../src/ui/StatusRegion';
import { alertSummary } from '../src/weather/alerts';
import { createCoastalCache } from '../src/weather/cache';

SplashScreen.preventAutoHideAsync().catch(() => {
  /* already prevented */
});

// The bare URL `/` matches the `index` route, which redirects on the boot flow.
// A flow-based anchor would stack that route beneath the matched route; `index`
// keeps the stack bottom consistent with the cold-start URL.
export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  const [labelFontsLoaded] = useFonts({ Inter_400Regular, Inter_600SemiBold });
  const [monoFontsLoaded] = useMonoFonts({ JetBrainsMono_400Regular, JetBrainsMono_500Medium });
  const loaded = labelFontsLoaded && monoFontsLoaded;
  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync().catch(() => {
        /* splash already hidden */
      });
    }
  }, [loaded]);
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <AppProvider>
        <PositionProvider>
          <ActivityProvider>
            <TrackRecorder />
            <PowerSampler />
            <Conserve>
              <CrewSessionProvider>
                <Density>
                  <Chrome />
                </Density>
              </CrewSessionProvider>
            </Conserve>
          </ActivityProvider>
        </PositionProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}

/**
 * The phone reserve alert, with its hysteresis, held once for the whole app: it drives
 * PHONE LOW in the rail and conserve behaviour everywhere (F-PWR-02).
 */
function Conserve({ children }: { children: React.ReactNode }) {
  const power = phonePower(usePowerState());
  const reserve = useRef(false);
  reserve.current = reserveAlert(reserve.current, power.level);
  return <ConserveContext.Provider value={reserve.current}>{children}</ConserveContext.Provider>;
}

/** The density mode for every screen (docs/ux 03 §9): FISHING during a trip unless switched off. */
function Density({ children }: { children: React.ReactNode }) {
  const { settings, activeTrip } = useApp();
  const { underway } = useActivity();
  const mode = densityFor({ tripActive: activeTrip !== undefined, largeTargets: settings.largeTargets, underway });
  return <DensityContext.Provider value={DENSITY[mode]}>{children}</DensityContext.Provider>;
}

/** Cached alerts as the Coastal conditions screen stored them; null when nothing is cached. */
function cachedAlerts(nowMs: number): { active: number; checkedAtMs: number } | null {
  const snapshot = createCoastalCache(openLocalDb()).get();
  if (snapshot === null || !snapshot.alerts.ok) return null;
  const active = alertSummary(snapshot.alerts, nowMs).entries.filter((e) => e.state === 'active').length;
  return { active, checkedAtMs: Date.parse(snapshot.alerts.provenance.retrievedAt) };
}

/** Persistent chrome around every route: banner (simulated builds) + status region. */
function Chrome() {
  const { settings, mode } = useApp();
  const palette = PALETTES[settings.palette];
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { backgroundColor: palette.canvas, paddingTop: insets.top }]}>
      <StatusBar style={settings.palette === 'night' ? 'light' : 'dark'} />
      {mode.bannerText !== null && <Banner text={mode.bannerText} palette={palette} />}
      <LiveStatus />
      <RootNav />
    </View>
  );
}

/** Ticks once a second so the position age is always current; isolated so only it re-renders. */
function LiveStatus() {
  const { settings, mode } = useApp();
  const power = phonePower(usePowerState());
  const conserve = useConserve();
  const { state } = usePosition();
  const { sharing, listening, underway, setUnderway } = useActivity();
  const { activeTrip } = useApp();
  const now = useNow();
  // Chart pack and cached alerts are re-read once a minute, not every tick.
  const minute = Math.floor(now / 60_000);
  const chart = useMemo(() => chartStatus(), [minute]);
  const alerts = useMemo(() => cachedAlerts(now), [minute]);
  const density = densityFor({ tripActive: activeTrip !== undefined, largeTargets: settings.largeTargets, underway });
  return (
    <StatusRegion
      mode={mode}
      inputs={{
        batteryLevel: power.level,
        phone: { charge: power.charge, lowPower: power.lowPower, reserve: conserve },
        conserve,
        position: positionStatus(state, now),
        sharing,
        listening,
        chart,
        alerts,
        density: DENSITY_LABEL[density],
        nowMs: now,
      }}
      palette={PALETTES[settings.palette]}
      underway={underway}
      onUnderway={setUnderway}
    />
  );
}

function RootNav() {
  const { settings } = useApp();
  const palette = PALETTES[settings.palette];
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.canvas },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="review" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="boat/settings" />
      <Stack.Screen name="boat/motor" />
      <Stack.Screen name="boat/motor-diagnostics" />
      <Stack.Screen name="boat/garmin" />
      <Stack.Screen name="boat/instruments" />
      <Stack.Screen name="boat/sonar" />
      <Stack.Screen name="route/[id]" />
      <Stack.Screen name="trip/[id]" />
      <Stack.Screen name="replay/[id]" />
      <Stack.Screen name="catch/[id]" />
      <Stack.Screen name="mark/[id]" />
      <Stack.Screen name="mark/new" />
      <Stack.Screen name="import" />
      <Stack.Screen name="command" />
      <Stack.Screen name="crew/connection" />
    </Stack>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });

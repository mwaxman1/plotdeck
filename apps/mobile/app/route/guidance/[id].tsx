import { Camera, GeoJSONSource, Layer, Map, type InitialViewState } from '@maplibre/maplibre-react-native';
import { Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useActivePack } from '../../../src/chart/useActivePack';
import { boundsOf, sheetStyle } from '../../../src/chartData';
import { ownShipForm } from '../../../src/chartControls';
import { formatBearing, formatDistance } from '../../../src/geo';
import { fixRefusal, joiningLeg, legFeatures } from '../../../src/guidanceStrip';
import {
  DEFAULT_GUIDANCE_POLICY,
  observeGuidance,
  pauseGuidance,
  planGuidance,
  resumeGuidance,
  skipWaypoint,
  startGuidance,
  type GuidanceSession,
  type PositionFix,
} from '../../../src/routeGuidance';
import { useApp } from '../../../src/state/AppState';
import { useNow, usePosition } from '../../../src/state/Position';
import { formatAge } from '../../../src/status/statusModel';
import { FONT, PALETTES, TYPE } from '../../../src/theme/palette';
import { AppButton, Heading, Notice, Panel, Row, Screen, Section, SecondaryText } from '../../../src/ui/Blocks';
import { BackRow } from '../../../src/ui/BackRow';

/**
 * Foreground-only route advice. A session is deliberately lost on navigation and restart
 * (the conservative half of gap G16); leaving while it runs asks first. The 200dp map strip
 * shows own-ship, the active leg and the next point.
 */
export default function GuidanceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { lib, settings } = useApp();
  const { fix, enable } = usePosition();
  const now = useNow();
  const palette = PALETTES[settings.palette];
  const route = lib.routes.latest(id);
  const [session, setSession] = useState<GuidanceSession | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const lastProcessed = useRef<string | null>(null);
  const { pack } = useActivePack();
  const navigation = useNavigation();
  const running = session !== null && session.phase !== 'completed';

  // Back while running asks `End advisory session?`; leaving ends it.
  useEffect(() => {
    if (!running) return;
    return navigation.addListener('beforeRemove', (e) => {
      e.preventDefault();
      Alert.alert('End advisory session?', 'Leaving this screen ends the session and discards its events. Nothing resumes after a restart.', [
        { text: 'Keep advice', style: 'cancel' },
        { text: 'End session', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
      ]);
    });
  }, [navigation, running]);

  const position: PositionFix | null = fix === null || fix.accuracyM === null
    ? null
    : { lat: fix.lat, lon: fix.lon, accuracyM: fix.accuracyM, measuredAtMs: Date.parse(fix.observedAt) };

  useEffect(() => {
    if (session?.phase !== 'running') return;
    if (fix === null || position === null || now - position.measuredAtMs > session.policy.maxFixAgeMs) {
      setSession((current) => current === null ? null : pauseGuidance(current, Date.now(), 'Position unavailable or stale'));
      return;
    }
    if (fix.observedAt === lastProcessed.current) return;
    lastProcessed.current = fix.observedAt;
    setSession((current) => current === null ? null : observeGuidance(current, position, Date.now()));
  }, [fix, position?.measuredAtMs, position?.accuracyM, now, session?.phase]);

  function begin() {
    if (route === undefined || position === null) return;
    try {
      const planned = planGuidance(route.points, route.id, position, Date.now());
      lastProcessed.current = fix?.observedAt ?? null;
      setSession(startGuidance(planned, Date.now()));
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }

  function resume() {
    if (session === null || position === null) return;
    try {
      lastProcessed.current = fix?.observedAt ?? null;
      setSession(resumeGuidance(session, position, Date.now()));
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }

  function skip() {
    if (session === null) return;
    Alert.alert('Skip this waypoint?', 'This changes only the advisory target. It sends nothing to the motor.', [
      { text: 'Keep target', style: 'cancel' },
      { text: 'Skip', onPress: () => {
        try { setSession(skipWaypoint(session, Date.now(), 'Operator skipped from the phone')); }
        catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
      } },
    ]);
  }

  const target = session?.route[session.targetIndex];
  const advice = session?.advice;
  const refusal = fixRefusal(fix, now);
  const join = joiningLeg(fix, route?.points[0], now);
  // Paused figures keep their last values, labelled with the age of the fix they came from.
  const staleWord = session?.phase === 'paused' && session.lastFixAtMs > 0 ? `STALE ${formatAge(now - session.lastFixAtMs)} · ` : '';
  const legs = useMemo(() => legFeatures(session), [session]);
  const form = ownShipForm(fix, now).form;
  const ownShip = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: fix === null || form === 'none' ? [] : [{ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [fix.lon, fix.lat] }, properties: { form } }],
    }),
    [fix, form],
  );
  const [initialView] = useState<InitialViewState>(() => {
    const b = boundsOf([...(route?.points ?? []), ...(fix === null ? [] : [fix])]);
    return b === null ? { zoom: 1 } : { bounds: b, padding: { top: 24, right: 24, bottom: 24, left: 24 } };
  });
  return (
    <>
      <Stack.Screen options={{ title: 'Route advice' }} />
      <Screen>
        <BackRow to="Library" palette={palette} />
        <Heading palette={palette}>Multi-waypoint guidance</Heading>
        <Notice text="Advisory only. This screen does not steer, start, stop, or monitor the motor. Keep an independent navigation and motor control method." palette={palette} />
        {route === undefined ? <Notice text="No saved route revision is available." palette={palette} /> : (
          <Panel palette={palette}>
            <Section palette={palette}>{route.name}</Section>
            <Row label="Saved revision" value={String(route.revision)} palette={palette} />
            <Row label="Waypoints" value={String(route.points.length)} palette={palette} />
            {session === null ? (
              <Row
                label="Joining leg to point 1"
                value={join === null ? '— (no position fix)' : `${formatDistance(join.distanceM, settings.units.distance)} ${formatBearing(join.bearingDeg)} · ${join.fixLine}`}
                palette={palette}
              />
            ) : null}
            <SecondaryText palette={palette}>Starting locks this revision and the joining leg for this foreground session. Edits require a new session.</SecondaryText>
          </Panel>
        )}
        {session === null ? (
          <>
            <SecondaryText palette={palette}>Advice pauses on stale or inaccurate fixes and never resumes automatically.</SecondaryText>
            {refusal !== null ? <SecondaryText palette={palette}>{refusal}</SecondaryText> : null}
            {fix === null ? <AppButton label="Turn on position" icon="navigate" onPress={() => void enable()} palette={palette} /> : null}
            <AppButton label="Start advisory route" icon="play" onPress={begin} disabled={route === undefined || route.points.length < 2 || position === null || refusal !== null} palette={palette} tone={fix === null ? 'default' : 'primary'} />
          </>
        ) : (
          <>
            <View style={styles.strip}>
              <Map style={styles.flex} mapStyle={pack === null ? sheetStyle(palette) : pack.style} attribution={false} logo={false} touchRotate={false} touchPitch={false}>
                <Camera initialViewState={initialView} />
                <GeoJSONSource id="advice-leg" data={legs}>
                  <Layer type="line" id="advice-leg-casing" filter={['==', ['get', 'kind'], 'leg']} paint={{ 'line-color': palette.text, 'line-width': 7 }} />
                  <Layer type="line" id="advice-leg-line" filter={['==', ['get', 'kind'], 'leg']} paint={{ 'line-color': palette.accent, 'line-width': 5 }} />
                  <Layer type="circle" id="advice-target" filter={['==', ['get', 'kind'], 'target']} paint={{ 'circle-radius': 6, 'circle-color': palette.accent, 'circle-stroke-color': palette.panel, 'circle-stroke-width': 2 }} />
                </GeoJSONSource>
                <GeoJSONSource id="advice-ownship" data={ownShip}>
                  <Layer type="circle" id="advice-ownship-current" filter={['==', ['get', 'form'], 'current']} paint={{ 'circle-radius': 10, 'circle-color': palette.panel, 'circle-stroke-color': palette.text, 'circle-stroke-width': 4 }} />
                  <Layer type="circle" id="advice-ownship-stale" filter={['==', ['get', 'form'], 'stale']} paint={{ 'circle-radius': 10, 'circle-color': palette.panel, 'circle-stroke-color': palette.warning, 'circle-stroke-width': 2 }} />
                </GeoJSONSource>
              </Map>
            </View>
            {pack === null ? <SecondaryText palette={palette}>No chart pack: the advice uses positions only.</SecondaryText> : null}
            <Panel palette={palette}>
              <Row label="State" value={session.phase.toUpperCase()} palette={palette} />
              <Row label="Target" value={target === undefined ? 'none' : `${session.targetIndex + 1}/${session.route.length} · ${target.name}`} palette={palette} />
              <Text style={[styles.eyebrow, { color: palette.secondary }]}>ADVISORY ONLY</Text>
              <Text style={[styles.display, { color: staleWord === '' ? palette.text : palette.warning }]} accessibilityLabel={`Distance to target: ${advice == null ? 'waiting for next fix' : `${staleWord}${formatDistance(advice.distanceToTargetM, settings.units.distance)}`}`}>
                {advice == null ? 'Distance: waiting for next fix' : `${staleWord}${formatDistance(advice.distanceToTargetM, settings.units.distance)}`}
              </Text>
              <Row label="Bearing" value={advice == null ? 'unknown' : `${staleWord}${formatBearing(advice.bearingToTargetDeg)}`} palette={palette} />
              <Row label="Cross-track" value={advice == null ? 'unknown' : `${staleWord}${Math.round(Math.abs(advice.crossTrackM))} m${advice.offTrack ? ' · OFF TRACK' : ''}`} palette={palette} />
              <SecondaryText palette={palette}>Arrival requires two distinct, fresh fixes inside {DEFAULT_GUIDANCE_POLICY.arrivalRadiusM} m. No automatic motor action occurs.</SecondaryText>
            </Panel>
            {session.phase === 'running' ? <AppButton label="Pause advice" icon="pause" onPress={() => setSession(pauseGuidance(session, Date.now(), 'Operator paused'))} palette={palette} /> : null}
            {session.phase === 'paused' ? <AppButton label="Resume advice with current fix" icon="play" onPress={resume} disabled={position === null} palette={palette} tone="primary" /> : null}
            {session.phase === 'paused' && session.targetIndex < session.route.length - 1 ? <AppButton label="Skip current waypoint" icon="play-skip-forward" onPress={skip} palette={palette} /> : null}
            <AppButton
              label="End advisory session"
              icon="stop"
              onPress={() =>
                Alert.alert('End advisory session?', 'The session and its events are discarded. Starting again begins from point 1 with a new joining leg.', [
                  { text: 'Keep advice', style: 'cancel' },
                  { text: 'End session', style: 'destructive', onPress: () => { setSession(null); lastProcessed.current = null; } },
                ])
              }
              palette={palette}
            />
            <Panel palette={palette}>
              <Section palette={palette}>Session events</Section>
              {session.events.slice(-6).reverse().map((event, index) => (
                <SecondaryText key={`${event.atMs}-${index}`} palette={palette}>{new Date(event.atMs).toLocaleTimeString()} · {event.kind}: {event.detail}</SecondaryText>
              ))}
            </Panel>
          </>
        )}
        {problem !== null ? <Notice text={problem} palette={palette} /> : null}
      </Screen>
    </>
  );
}


const styles = StyleSheet.create({
  flex: { flex: 1 },
  strip: { height: 200, borderRadius: 12, overflow: 'hidden' },
  eyebrow: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.8 },
  display: TYPE.display,
});

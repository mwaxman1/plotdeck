import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatBearing, formatDistance, formatLatLon, parseLatLon, type LatLon } from '../../src/geo';
import {
  describeIssue,
  edit,
  insertOnLeg,
  insertPoint,
  legs,
  MAX_ROUTE_POINTS,
  movePoint,
  newPoint,
  redo,
  removePoint,
  renamePoint,
  resync,
  reversePoints,
  startDraft,
  totalDistanceM,
  undo,
  validateRoute,
  type Draft,
} from '../../src/routeDraft';
import type { Library } from '../../src/db/library';
import { garminSharePreview } from '../../src/exportPreview';
import type { GarminExportItem } from '../../src/garmin/exchange';
import { shareGarminGpx } from '../../src/garmin/share';
import { guidanceEntryLine, ownShipPoint, routeEyebrow, routeFooterLine, routePrimary } from '../../src/routeView';
import { useApp } from '../../src/state/AppState';
import { useNow, usePosition } from '../../src/state/Position';
import { CONTROL_GAP, FONT, PALETTES, SPACE, TOUCH_TARGET } from '../../src/theme/palette';
import { announce } from '../../src/ui/announce';
import { AppButton, Body, Field, Heading, Notice, Panel, Row, Screen, SecondaryText, ToolButton } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';
import { SharePreview } from '../../src/ui/SharePreview';

export default function RouteEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings, lib, touch } = useApp();
  const { fix } = usePosition();
  const palette = PALETTES[settings.palette];
  const unit = settings.units.distance;
  const now = useNow();

  const [name, setName] = useState(() => storedRoute(lib, id).name);
  const [draft, setDraft] = useState<Draft>(() => startDraft(storedRoute(lib, id).points));
  // The stored draft is the source of truth: chart drafting may have changed it while this
  // screen was covered, and editing a stale copy would overwrite those points.
  useFocusEffect(
    useCallback(() => {
      const fresh = storedRoute(lib, id);
      setName(fresh.name);
      setDraft((d) => resync(d, true, fresh.points));
    }, [lib, id]),
  );
  const latest = lib.routes.latest(id);
  const [coordText, setCoordText] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [pendingShare, setPendingShare] = useState<GarminExportItem | null>(null);
  // Leg chosen for insertion: index of its first point, or null to append.
  const [leg, setLeg] = useState<number | null>(null);
  const [org, setOrg] = useState(() => {
    const r = lib.routes.list().find((x) => x.id === id);
    return { folder: r?.folder ?? '', tags: r?.tags ?? '' };
  });

  if (lib.routes.name(id) === undefined) {
    return (
      <Screen>
        <BackRow to="Library" palette={palette} />
        <Heading palette={palette}>Route not found</Heading>
      </Screen>
    );
  }

  // A stored draft is exactly the unsaved work: commit clears it, and saveDraft drops
  // one that matches the latest revision.
  const dirty = lib.routes.draft(id) !== undefined;
  const points = draft.present;
  const issues = validateRoute(points);
  const parsed = parseLatLon(coordText);
  const full = points.length >= MAX_ROUTE_POINTS;
  const primary = routePrimary(points.length, dirty);
  const ownShip = ownShipPoint(fix, now);

  // Every edit is persisted as the draft, so leaving or a crash never loses route work.
  function apply(next: Draft, nextName = name) {
    setDraft(next);
    setSaved(null);
    lib.routes.saveDraft(id, nextName, next.present);
    touch();
  }
  const change = (next: typeof points) => apply(edit(draft, next));
  function add(p: LatLon) {
    if (leg === null) return change(insertPoint(points, newPoint(points, p)));
    const r = insertOnLeg(points, leg, p);
    if (!r.ok) return Alert.alert('Point not inserted', r.error);
    change(r.points);
    setLeg(null);
  }
  function organize(next: typeof org) {
    setOrg(next);
    lib.routes.organize(id, next.folder, next.tags);
    touch();
  }

  function save() {
    try {
      const rev = lib.routes.commit(id, name, points);
      touch();
      const text = `Saved revision ${rev.revision}. Earlier revisions are kept unchanged.`;
      setSaved(text);
      announce(text);
    } catch (e) {
      Alert.alert('Not saved — still a draft', e instanceof Error ? e.message : String(e));
    }
  }

  function discard() {
    Alert.alert('Discard draft changes?', latest === undefined ? 'This route has no saved revision; its points will be cleared.' : `Returns to revision ${latest.revision}.`, [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          lib.routes.discardDraft(id);
          if (latest === undefined) lib.routes.saveDraft(id, name, []);
          touch();
          setDraft(startDraft(latest?.points ?? []));
          setName(latest?.name ?? name);
        },
      },
    ]);
  }

  function remove() {
    Alert.alert('Delete this route?', 'It moves to Library › Deleted and can be restored.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          lib.routes.remove(id);
          touch();
          router.back();
        },
      },
    ]);
  }

  const legList = legs(points);
  return (
    <>
      <Stack.Screen options={{ title: 'Route' }} />
      <Screen
        footer={
          <>
            <Text style={[styles.footerText, { color: palette.secondary }]}>{routeFooterLine(latest?.revision ?? null, dirty)}</Text>
            <AppButton label="Save revision" icon="save" onPress={save} disabled={issues.length > 0 || name.trim() === '' || !dirty} palette={palette} tone={primary === 'save' ? 'primary' : 'default'} />
          </>
        }
      >
        <BackRow to="Library" palette={palette} />
        <Text style={[styles.eyebrow, { color: palette.accent }]}>{routeEyebrow(latest?.revision ?? null, dirty)}</Text>
        <Heading palette={palette}>{name.trim() || 'Untitled route'}</Heading>
        <Field
          label="Route name"
          value={name}
          onChangeText={(t) => {
            setName(t);
            apply(draft, t);
          }}
          palette={palette}
        />

        <Field label="Folder" value={org.folder} onChangeText={(folder) => organize({ ...org, folder })} placeholder="e.g. Inshore" palette={palette} />
        <Field label="Tags" value={org.tags} onChangeText={(tags) => organize({ ...org, tags })} placeholder="e.g. flounder, drift" palette={palette} />

        <Panel palette={palette} style={styles.summary}>
          <Text style={[styles.summaryLabel, { color: palette.secondary }]}>PLANNED DISTANCE</Text>
          <Text style={[styles.summaryValue, { color: palette.text }]}>{formatDistance(totalDistanceM(points), unit)}</Text>
          <Row label="Waypoints" value={`${points.length} / ${MAX_ROUTE_POINTS}`} palette={palette} />
          <SecondaryText palette={palette}>Advisory route only · no motor control</SecondaryText>
        </Panel>

        <View style={styles.editTools}>
          <ToolButton label="Undo" icon="arrow-undo" onPress={() => apply(undo(draft))} disabled={draft.past.length === 0} palette={palette} />
          <ToolButton label="Redo" icon="arrow-redo" onPress={() => apply(redo(draft))} disabled={draft.future.length === 0} palette={palette} />
          <ToolButton label="Reverse route" icon="swap-vertical" onPress={() => change(reversePoints(points))} disabled={points.length < 2} palette={palette} />
          <Text style={[styles.toolHint, { color: palette.secondary }]}>Edit order</Text>
        </View>
        <Text style={[styles.eyebrow, { color: palette.secondary }]}>ADVISORY ONLY</Text>
        <AppButton
          label="Add points on chart"
          icon="map"
          // dismissTo pops back to the existing tabs instead of stacking a second copy.
          onPress={() => router.dismissTo({ pathname: '/(tabs)/chart', params: { route: id, insertAt: '' } })}
          palette={palette}
          tone={primary === 'add-points' ? 'primary' : 'default'}
          accessibilityHint="Opens the plotting sheet; each tap adds a point to this draft. No motor command is sent."
        />

        <Panel palette={palette}>
          <Body palette={palette}>{leg === null ? 'Add by coordinates or current position' : `Insert on leg ${leg + 1} (between points ${leg + 1} and ${leg + 2})`}</Body>
          {leg !== null ? (
            <>
              <AppButton
                label="Insert by chart tap"
                icon="map"
                onPress={() => router.dismissTo({ pathname: '/(tabs)/chart', params: { route: id, insertAt: String(leg) } })}
                palette={palette}
                accessibilityHint="The next chart tap inserts a point on this leg. No motor command is sent."
              />
              <AppButton label="Cancel insert — add at the end" onPress={() => setLeg(null)} palette={palette} />
            </>
          ) : null}
          <TextInput
            value={coordText}
            onChangeText={setCoordText}
            placeholder="35 54.000 N 075 36.000 W"
            placeholderTextColor={palette.secondary}
            accessibilityLabel="Coordinates for a new point"
            autoCapitalize="characters"
            style={[styles.input, { color: palette.text, borderColor: palette.secondary }]}
          />
          <Text style={[styles.preview, { color: parsed.ok ? palette.text : palette.secondary }]}>
            {coordText.trim() === '' ? 'Degrees + decimal minutes, DMS or decimal degrees.' : parsed.ok ? formatLatLon(parsed.value) : parsed.error}
          </Text>
          <AppButton
            label={leg === null ? 'Add coordinate point' : `Insert coordinate on leg ${leg + 1}`}
            onPress={() => {
              if (!parsed.ok) return;
              add(parsed.value);
              setCoordText('');
            }}
            disabled={!parsed.ok || full}
            palette={palette}
          />
          <AppButton label="Add own-ship position" icon="navigate" onPress={() => ownShip.ok && add(ownShip.fix)} disabled={!ownShip.ok || full} palette={palette} />
          {!ownShip.ok ? <SecondaryText palette={palette}>{ownShip.reason}</SecondaryText> : null}
          {full ? <SecondaryText palette={palette}>This route already has the maximum {MAX_ROUTE_POINTS} points.</SecondaryText> : null}
        </Panel>

        {points.length === 0 ? (
          <SecondaryText palette={palette}>No points yet.</SecondaryText>
        ) : (
          <Panel palette={palette}>
            {points.map((p, i) => {
              const leg = i > 0 ? legList[i - 1] : undefined;
              return (
                <View key={p.id} style={[styles.point, i > 0 && { borderTopColor: palette.canvas, borderTopWidth: StyleSheet.hairlineWidth }]}>
                  <View style={styles.pointHead}>
                    <Text style={[styles.index, { color: palette.accent }]}>{String(i + 1).padStart(2, '0')}</Text>
                    <TextInput
                      value={p.name}
                      onChangeText={(t) => change(renamePoint(points, i, t))}
                      accessibilityLabel={`Name of point ${i + 1}`}
                      style={[styles.input, styles.flex, { color: palette.text, borderColor: palette.secondary }]}
                    />
                  </View>
                  <Text style={[styles.coords, { color: palette.secondary }]}>
                    {formatLatLon(p)}
                    {leg !== undefined ? `  ·  leg ${formatDistance(leg.distanceM, unit)} ${formatBearing(leg.bearingDeg)} · advisory` : ''}
                  </Text>
                  <View style={styles.pointTools}>
                    <ToolButton label={`Move point ${i + 1} up`} icon="arrow-up" onPress={() => change(movePoint(points, i, i - 1))} disabled={i === 0} palette={palette} />
                    <ToolButton
                      label={`Move point ${i + 1} down`}
                      icon="arrow-down"
                      onPress={() => change(movePoint(points, i, i + 1))}
                      disabled={i === points.length - 1}
                      palette={palette}
                    />
                    {i > 0 ? (
                      <ToolButton label={`Insert point on leg ${i} (before point ${i + 1})`} icon="add-circle-outline" onPress={() => setLeg(i - 1)} disabled={full} palette={palette} />
                    ) : null}
                    <ToolButton label={`Remove point ${i + 1}`} icon="close" onPress={() => change(removePoint(points, i))} palette={palette} />
                  </View>
                </View>
              );
            })}
          </Panel>
        )}

        {issues.length > 0 || name.trim() === '' ? (
          <Panel palette={palette}>
            {name.trim() === '' ? <Notice text="The route needs a name." palette={palette} /> : null}
            {issues.map((issue) => (
              <Notice key={describeIssue(issue)} text={describeIssue(issue)} palette={palette} />
            ))}
          </Panel>
        ) : null}
        {saved !== null ? <Notice text={saved} palette={palette} tone="info" /> : null}
        {!dirty && issues.length === 0 ? <SecondaryText palette={palette}>No changes since the last saved revision.</SecondaryText> : null}
        <AppButton
          label="Export saved route GPX for Garmin"
          icon="share-outline"
          disabled={latest === undefined}
          onPress={() => {
            if (latest === undefined) return;
            const item: GarminExportItem = { kind: 'route', value: latest, revision: latest.revision };
            try {
              garminSharePreview(item);
              setPendingShare(item);
            } catch (e) {
              Alert.alert('Export failed', e instanceof Error ? e.message : String(e));
            }
          }}
          palette={palette}
        />
        {latest === undefined ? <SecondaryText palette={palette}>Save a route revision before exporting it.</SecondaryText> : null}
        {dirty && latest !== undefined ? <SecondaryText palette={palette}>Export uses revision {latest.revision}; your unsaved draft is excluded.</SecondaryText> : null}
        <AppButton
          label="Open advisory multi-waypoint guidance"
          icon="navigate-outline"
          disabled={latest === undefined || latest.points.length < 2}
          onPress={() => router.push({ pathname: '/route/guidance/[id]', params: { id } })}
          palette={palette}
          accessibilityHint="Uses phone position for route advice. Does not command the motor."
        />
        <SecondaryText palette={palette}>{guidanceEntryLine(latest, dirty)}</SecondaryText>
        <AppButton
          label="Screen corridor against the chart pack"
          icon="warning-outline"
          disabled={points.length < 2}
          onPress={() => router.push({ pathname: '/chart/clearance', params: { route: id } })}
          palette={palette}
          accessibilityHint="Advisory depth screening; legs without a verified chart basis are labelled unchecked."
        />
        <AppButton
          label="Duplicate route"
          icon="copy-outline"
          onPress={() => {
            const copy = lib.routes.duplicate(id);
            touch();
            router.replace({ pathname: '/route/[id]', params: { id: copy } });
          }}
          palette={palette}
          accessibilityHint="Creates a new draft route with the points shown here. This route's saved revisions are unchanged."
        />
        {dirty ? <AppButton label="Discard draft changes" onPress={discard} palette={palette} /> : null}
        <AppButton label="Delete route" icon="trash" onPress={remove} tone="danger" palette={palette} />
        <SharePreview
          content={pendingShare === null ? null : garminSharePreview(pendingShare)}
          palette={palette}
          onCancel={() => setPendingShare(null)}
          onConfirm={() => {
            const item = pendingShare;
            setPendingShare(null);
            if (item === null) return;
            void shareGarminGpx(item)
              .then((message) => {
                announce('GPX file created');
                Alert.alert('GPX file created', message);
              })
              .catch((e: unknown) => Alert.alert('Export failed', e instanceof Error ? e.message : String(e)));
          }}
        />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  eyebrow: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 17, letterSpacing: 0.8 },
  summary: { gap: SPACE.s8 },
  summaryLabel: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 17, letterSpacing: 0.8 },
  summaryValue: { fontFamily: FONT.monoMedium, fontSize: 30, lineHeight: 36 },
  editTools: { flexDirection: 'row', flexWrap: 'wrap', gap: CONTROL_GAP, alignItems: 'center' },
  toolHint: { fontFamily: FONT.label, fontSize: 13, lineHeight: 18 },
  input: { minHeight: TOUCH_TARGET, borderWidth: 1, borderRadius: 12, paddingHorizontal: SPACE.s12, fontFamily: FONT.label, fontSize: 16 },
  preview: { fontFamily: FONT.mono, fontSize: 13, lineHeight: 18 },
  point: { gap: SPACE.s8, paddingVertical: SPACE.s12 },
  pointHead: { flexDirection: 'row', gap: SPACE.s12, alignItems: 'center' },
  pointTools: { flexDirection: 'row', gap: CONTROL_GAP, justifyContent: 'flex-end' },
  index: { fontFamily: FONT.monoMedium, fontSize: 16, minWidth: 28, textAlign: 'right' },
  coords: { fontFamily: FONT.mono, fontSize: 13, lineHeight: 18 },
  footerText: { fontFamily: FONT.label, fontSize: 12, lineHeight: 17 },
});

/** What the editor should show: the unsaved draft if there is one, else the latest revision. */
function storedRoute(lib: Library, id: string): { readonly name: string; readonly points: Draft['present'] } {
  const draft = lib.routes.draft(id);
  const latest = lib.routes.latest(id);
  return { name: draft?.name ?? latest?.name ?? lib.routes.name(id) ?? '', points: draft?.points ?? latest?.points ?? [] };
}


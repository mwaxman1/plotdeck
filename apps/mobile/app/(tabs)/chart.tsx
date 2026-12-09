import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  ViewAnnotation,
  type CameraRef,
  type InitialViewState,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type * as GeoJSON from 'geojson';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { captureCatch, undoCatch } from '../../src/catchCapture';
import { BAND_NAMES, coverageAt, datumAt, featuresAt, summaryLine, type FeatureSummary } from '../../src/chart/featureIndex';
import { datumSummary } from '../../src/chart/manifest';
import {
  accessibleMapList,
  barMaxHeight,
  collapsesOnPan,
  startsCollapsed,
  isOverzoom,
  legendItems,
  NO_PACK_DETAIL,
  openSheet,
  packStrip,
  selectContext,
  toolColumn,
  USER_LAYER_LABELS,
  USER_LAYERS,
  withoutHiddenUserLayers,
  type ChartSheet,
  type ColumnTool,
  type MapEntry,
  type UserLayerId,
} from '../../src/chart/chartUi';
import { crewLine, crewPoints } from '../../src/chart/crewLayer';
import { BASE_LAYER_IDS, BASE_LAYERS, baseAttribution, withBaseLayer, type BaseLayerId } from '../../src/map/baseLayers';
import { boundsParam } from '../../src/map/offlineAreas';
import { NO_SOURCES, OVERLAY_IDS, OVERLAY_LABELS, depthFeatures, overlayState, DEPTH_BANDS_M } from '../../src/map/overlays';
import { SEARCH_KIND_LABELS, type SearchKind } from '../../src/map/mapSearch';
import { firstRunMapHint, pairs, pinTarget, soleOwnPick } from '../../src/map/placeCard';
import { ContextTools, LegendSheet, LegendTool, PackStrip, SEARCH_BOX_CLEARANCE, SearchPill, ToolColumn, WeatherSheet, type ColumnItem } from '../../src/chart/ui/ChartChrome';
import { MAP_MOTOR_LABELS, mapMotorBlockedReason } from '../../src/motor/mapActions';
import { weatherSheetModel } from '../../src/chart/weatherSheet';
import { useActivePack, type ActivePack } from '../../src/chart/useActivePack';
import { allPositions, boundsOf, chartFeatures, sheetStyle, uniquePicks, type PointProps } from '../../src/chartData';
import {
  accuracyRing,
  coordinatePreview,
  courseUp,
  DRAFT_CASING,
  followSurvives,
  followTarget,
  haloWidth,
  formatNmMi,
  layerGroups,
  measureChain,
  ownShipForm,
  parseRingRadii,
  rangeRings,
  recenterPlan,
  saveEnteredMark,
  spotFix,
  spotReason,
  styleWithToggles,
  type CoordinatePreview,
  type LayerGroup,
} from '../../src/chartControls';
import type { BoatSample } from '../../src/crew/model';
import { openLocalDb } from '../../src/db/expoSqlite';
import type { Fix, Library } from '../../src/db/library';
import { formatBearing, formatDistance, formatLatLon, inverse, type LatLon } from '../../src/geo';
import {
  edit,
  insertOnLeg,
  insertPoint,
  relocatePoint,
  MAX_ROUTE_POINTS,
  newPoint,
  redo,
  resync,
  totalDistanceM,
  undo,
  type Draft,
} from '../../src/routeDraft';
import type { DistanceUnit, LayerGroupId } from '../../src/settings';
import { useApp } from '../../src/state/AppState';
import { useCrewSession } from '../../src/state/CrewSession';
import { useNow, usePosition } from '../../src/state/Position';
import { formatAge } from '../../src/status/statusModel';
import { createCoastalCache } from '../../src/weather/cache';
import { DEFAULT_STATIONS, type CoastalSnapshot } from '../../src/weather/coastal';
import { CONTROL_GAP, FONT, GUTTER, PALETTES, SPACE, type Palette } from '../../src/theme/palette';
import { announce } from '../../src/ui/announce';
import { AppButton, DisabledRow, Field, OptionButton, ToolButton, type IconName } from '../../src/ui/Blocks';
import { useDensity } from '../../src/ui/density';
import { motionMs, useReducedMotion } from '../../src/ui/motion';

const HITBOX = { top: 24, right: 24, bottom: 24, left: 24 };

/** The context bar's collapsed height (03 §4). Expanded, it grows to 45% of the window. */
const COLLAPSED_BAR = 96;

/** Above this many points the draft shows plain dots instead of draggable handles. */
const MAX_DRAGGABLE = 50;

/** Tap tolerance for chart objects: 24 dp at the current zoom (MapLibre: 512 dp world at z0). */
const tapToleranceM = (lat: number, zoom: number) => (24 * 40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);

/** `tools` is the menu that opens measure, range rings, enter a position and the rest. */
type Tool = 'layers' | 'tools' | 'measure' | 'rings' | 'enter';
/** Range rings: off, around own ship, waiting for a tap, or around a picked point. */
type Rings = 'off' | 'ownship' | 'pick' | LatLon;
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const pointFc = (pts: readonly LatLon[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: pts.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: {} })),
});

/** A dropped pin or a chosen search result: the place card's subject (the Google Maps pattern). */
type Pin = { readonly at: LatLon; readonly title: string; readonly kind: SearchKind | 'pin'; /** the saved item or chart object this pin stands on, when there is one */ readonly ref?: string };

type ChartTap = { readonly at: LatLon; readonly inside: string | null; readonly datum: string; readonly hits: readonly FeatureSummary[] };

/** What the active pack holds at a tapped point: coverage, datum and overlapping objects. */
function chartTap(pack: ActivePack, at: LatLon, zoom: number): ChartTap {
  const cov = coverageAt(pack.index, at);
  if (cov === null) return { at, inside: null, datum: '', hits: [] };
  const d = datumAt(pack.index, at, cov);
  return {
    at,
    inside: `${cov.cell} · ${BAND_NAMES[cov.band] ?? `band ${cov.band}`} band`,
    datum: d === null ? 'sounding datum unknown' : `depths in ${d.depthUnits} below ${d.name}${d.source === 'M_SDAT' ? ' (local area)' : ''}`,
    hits: featuresAt(pack.index, at, tapToleranceM(at.lat, zoom)),
  };
}

export default function ChartScreen() {
  const { settings, lib, dataVersion, touch, activeTrip, saveChart } = useApp();
  const { state, fix, enable } = usePosition();
  const now = useNow();
  const density = useDensity();
  const reduced = useReducedMotion();
  const palette = PALETTES[settings.palette];
  const params = useLocalSearchParams<{ route?: string; at?: string; insertAt?: string; pin?: string; pinKind?: string; pinRef?: string }>();
  const { pack, problem } = useActivePack();
  const manifest = pack?.row.manifest ?? null;
  const [tap, setTap] = useState<ChartTap | null>(null);
  const zoom = useRef(1);
  // Whole-tenth zoom as state, so the overzoom strip follows the camera without a render per frame.
  const [zoomLevel, setZoomLevel] = useState(1);
  const routeId = typeof params.route === 'string' && params.route !== '' ? params.route : undefined;
  const camera = useRef<CameraRef>(null);
  const [picked, setPicked] = useState<readonly PointProps[]>([]);
  const [pin, setPin] = useState<Pin | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toolChoice, setTool] = useState<Tool | null>(null);
  // Route drafting owns map taps; the tools wait until it is done.
  const tool = draft === null ? toolChoice : null;
  const [measured, setMeasured] = useState<readonly LatLon[]>([]);
  const [rings, setRings] = useState<Rings>('off');
  const [courseMode, setCourseMode] = useState(false);
  const [recentered, setRecentered] = useState<string | null>(null);
  // Follow mode: set by Recenter on a current fix, cleared by the user's own pan.
  const [following, setFollowing] = useState(false);
  /** Until the Recenter fly-to has landed, a new fix must not cut it short. */
  const followHold = useRef(0);
  // One sheet at a time: opening one while another is open changes nothing (never a sheet over a sheet).
  const [sheetOpen, setSheetOpen] = useState<ChartSheet | null>(null);
  const legendOpen = sheetOpen === 'legend';
  const weatherOpen = sheetOpen === 'weather';
  // The weather sheet reads the local cache each time it opens; it never touches the network.
  const [cached, setCached] = useState<{ readonly snapshot: CoastalSnapshot | null; readonly stations: ReturnType<ReturnType<typeof createCoastalCache>['getStations']> } | null>(null);
  function openWeather() {
    if (sheetOpen !== null) return;
    const cache = createCoastalCache(openLocalDb());
    setCached({ snapshot: cache.get(), stations: cache.getStations(DEFAULT_STATIONS) });
    setSheetOpen(openSheet(sheetOpen, 'weather'));
  }
  const crew = useCrewSession();
  // The user's own layers are hidden per screen visit: settings.chart.hiddenLayers parses only pack groups.
  const [hiddenUser, setHiddenUser] = useState<readonly UserLayerId[]>([]);
  const [panCollapsed, setPanCollapsed] = useState(false);
  // Position and trip bars open short (head, position line, primary); `Show more` adds the rest.
  const [barMore, setBarMore] = useState(false);
  // The last catch from the context bar: its feedback strip stays until the next action.
  const [feedback, setFeedback] = useState<{ readonly id: string | null; readonly text: string } | null>(null);
  // Last camera view, so leaving course-up can rotate back to north in place.
  const view = useRef<{ center: [number, number]; bearing: number; bounds: readonly [number, number, number, number] } | null>(null);
  // Which route `draft` belongs to: equal points on a different route must not keep its history.
  const draftRoute = useRef<string | undefined>(undefined);

  // Re-read on every focus: the route editor may have changed the stored draft while this
  // tab stayed mounted, and drafting on a stale copy would overwrite that work.
  useFocusEffect(
    useCallback(() => {
      if (routeId === undefined) {
        setDraft(null);
        return;
      }
      const stored = lib.routes.draft(routeId)?.points ?? lib.routes.latest(routeId)?.points ?? [];
      const sameRoute = draftRoute.current === routeId;
      draftRoute.current = routeId;
      setDraft((d) => resync(d, sameRoute, stored));
    }, [lib, routeId]),
  );
  const routeName = routeId === undefined ? '' : (lib.routes.draft(routeId)?.name ?? lib.routes.name(routeId) ?? 'Route');

  // Live track re-read at most every 10 s of fixes; the recorder writes every fix.
  const trackTick = fix === null ? 0 : Math.floor(Date.parse(fix.observedAt) / 10_000);
  const inputs = useMemo(
    () => ({
      marks: lib.marks.list(),
      catches: lib.catches.list(),
      routes: lib.routes.allLatest().filter((r) => r.routeId !== routeId),
      draft: draft?.present ?? null,
      track: activeTrip === undefined ? [] : lib.tracks.points(activeTrip.id),
    }),
    // dataVersion and trackTick are refresh signals, not values read inside.
    [lib, dataVersion, draft, routeId, activeTrip, trackTick],
  );
  const allFeatures = useMemo(() => chartFeatures(inputs), [inputs]);
  // Crew boats: received samples only, current up to 30 s, never moved between samples. The map data
  // changes when a boat's sample or form does, not every second.
  const crewNow = crewPoints(crew.boats, crew.active, now);
  const crewKey = crewNow.map((p) => `${p.properties.ref}:${p.properties.style}:${p.geometry.coordinates.join(',')}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const crewFeatures = useMemo(() => crewNow, [crewKey]);
  const features = useMemo(
    () =>
      withoutHiddenUserLayers(
        crewFeatures.length === 0 ? allFeatures : { ...allFeatures, points: { ...allFeatures.points, features: [...allFeatures.points.features, ...crewFeatures] } },
        hiddenUser,
      ),
    [allFeatures, crewFeatures, hiddenUser],
  );
  // Stale own-ship is drawn lighter, expired own-ship not at all (rule R5, gap G2).
  const shipForm = ownShipForm(fix, now).form;
  const ownShip = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features:
        fix === null || shipForm === 'none'
          ? []
          : [{ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [fix.lon, fix.lat] }, properties: { form: shipForm } }],
    }),
    [fix, shipForm],
  );
  // The accuracy circle exists only for a current fix that reports one (F-MAP-06); recomputed per fix, not per second.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const accuracy = useMemo(() => accuracyRing(fix, now), [fix, shipForm]);
  const spot = spotFix(fix, now);

  const course = courseUp(state.kind === 'on' ? state.sample : null, now);
  const courseBearing = courseMode && course.ok ? course.bearingDeg : null;
  useEffect(() => {
    // courseBearing is non-null only for a fix under 5 s old, so the camera never follows a stale fix (R22).
    if (courseBearing !== null && fix !== null)
      camera.current?.easeTo({ center: [fix.lon, fix.lat], bearing: courseBearing, duration: motionMs(500, reduced) });
    else if (view.current !== null && view.current.bearing !== 0)
      camera.current?.easeTo({ center: view.current.center, bearing: 0, duration: motionMs(300, reduced) });
    // `reduced` only changes how the next move is made; it does not start one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseBearing, fix]);

  useEffect(() => {
    // Course-up already keeps own ship centred; north-up follows here. Never a stale fix (R22).
    if (courseBearing !== null || Date.now() < followHold.current) return;
    const at = followTarget(following, fix, Date.now());
    if (at !== null) camera.current?.easeTo({ center: [at.lon, at.lat], duration: motionMs(500, reduced) });
    // Only a new fix or turning follow on moves the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix, following]);

  const ringCenter = rings === 'ownship' ? fix : typeof rings === 'object' ? rings : null;
  const ringRadii = settings.chart.ringRadiiNm;
  const ringFeatures = useMemo(() => (ringCenter === null ? EMPTY : rangeRings(ringCenter, ringRadii)), [ringCenter, ringRadii]);
  const measureFeatures = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: [
        ...pointFc(measured).features,
        ...(measured.length < 2
          ? []
          : [{ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: measured.map((p) => [p.lon, p.lat]) }, properties: {} }]),
      ],
    }),
    [measured],
  );
  // No depth source is qualified yet (Garmin UHD2 work); the slot is wired and stays empty.
  const overlaySources = NO_SOURCES;
  const depthOverlay = useMemo(() => depthFeatures(overlaySources.depthSamples), [overlaySources]);
  const pinFeatures = useMemo(() => (pin === null ? EMPTY : pointFc([pin.at])), [pin]);
  const pinHollow = pin !== null && (pin.kind === 'mark' || pin.kind === 'catch') && pin.ref !== undefined;
  const [coordText, setCoordText] = useState('');
  const preview = useMemo(() => coordinatePreview(coordText), [coordText]);
  const previewFeatures = useMemo(() => (tool === 'enter' && preview.ok ? pointFc([preview.value]) : EMPTY), [tool, preview]);
  const previewWhere = useMemo(() => (preview.ok && pack !== null ? chartTap(pack, preview.value, zoom.current).inside : null), [pack, preview]);
  const hidden = settings.chart.hiddenLayers;
  const groups = useMemo(() => (pack === null ? null : layerGroups(pack.style, pack.coverage)), [pack]);
  const recenter = recenterPlan(fix, now, tap?.at ?? null, draft?.present ?? []);

  // Frozen at mount: the camera must not jump while the user pans.
  const [initialView] = useState<InitialViewState>(() => {
    const b = boundsOf(allPositions(inputs, fix));
    if (fix !== null) return { center: [fix.lon, fix.lat], zoom: 13 };
    if (b !== null) return { bounds: b, padding: { top: 64, right: 48, bottom: 64, left: 48 } };
    return { zoom: 1 };
  });

  /** One place the camera is moved to a point; the animation obeys the reduce-motion setting. */
  function moveCameraTo(at: LatLon, animate: boolean) {
    const target = { center: [at.lon, at.lat] as [number, number], zoom: 14 };
    if (animate) camera.current?.flyTo({ ...target, duration: motionMs(1000, reduced) });
    else camera.current?.jumpTo(target);
  }

  // "Show on chart" from an inspected object or search result.
  useEffect(() => {
    const [lon, lat] = (params.at ?? '').split(',').map(Number);
    if (lon !== undefined && lat !== undefined && Number.isFinite(lon) && Number.isFinite(lat)) {
      camera.current?.flyTo({ center: [lon, lat], zoom: 14, duration: motionMs(1000, reduced) });
      const kind = params.pinKind;
      if (typeof params.pin === 'string' && params.pin !== '') {
        setPicked([]);
        setTap(null);
        setPin({
          at: { lat, lon },
          title: params.pin,
          kind: typeof kind === 'string' && kind in SEARCH_KIND_LABELS ? (kind as SearchKind) : 'pin',
          ...(typeof params.pinRef === 'string' && params.pinRef !== '' ? { ref: params.pinRef } : {}),
        });
      }
    }
    // Only a new target moves the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.at, params.pin]);

  function applyDraft(next: Draft) {
    if (routeId === undefined) return;
    setDraft(next);
    lib.routes.saveDraft(routeId, routeName, next.present);
    touch();
  }

  // One-shot: the route editor chose a leg; the next tap inserts on it, later taps append.
  const insertLeg = params.insertAt !== undefined && params.insertAt !== '' ? Number(params.insertAt) : null;

  function addDraftPoint(p: LatLon) {
    if (draft === null) return;
    if (insertLeg !== null) {
      const r = insertOnLeg(draft.present, insertLeg, p);
      if (!r.ok) return Alert.alert('Point not inserted', r.error);
      router.setParams({ insertAt: '' });
      return applyDraft(edit(draft, r.points));
    }
    if (draft.present.length >= MAX_ROUTE_POINTS) {
      Alert.alert('Route is full', `A route holds at most ${MAX_ROUTE_POINTS} points.`);
      return;
    }
    applyDraft(edit(draft, insertPoint(draft.present, newPoint(draft.present, p))));
  }

  /** A draft point dragged to a new position: one undoable edit, saved as the draft. */
  function moveDraftPoint(id: string, at: LatLon) {
    if (draft === null) return;
    applyDraft(edit(draft, relocatePoint(draft.present, id, at)));
  }

  /** Save a hand-placed mark and open it, where it can be renamed or deleted. */
  function saveMarkAt(p: LatLon, name?: string) {
    const id = lib.marks.add({ name: name ?? `Mark ${lib.marks.list().length + 1}`, kind: 'spot', source: 'chart', position: p });
    touch();
    setPin(null);
    router.push({ pathname: '/mark/[id]', params: { id } });
  }

  /** The chart-centre path has no card to read first, so it asks before saving. */
  function addMarkAt(p: LatLon) {
    Alert.alert('Add a mark here?', `${formatLatLon(p)}\nPlaced by hand on the sheet — no measured accuracy.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Add mark', onPress: () => saveMarkAt(p) },
    ]);
  }

  /** Open the saved item or chart object a pin stands on. */
  function openPin(p: Pin) {
    const target = pinTarget(p.kind, p.ref);
    if (target === null) return;
    setPin(null);
    router.push(target);
  }

  /** The tap equivalent of a long-press: a mark at the camera centre last reported by the map. */
  function addMarkAtCentre() {
    const c = view.current?.center;
    if (c === undefined) {
      Alert.alert('Chart centre not known', 'The chart has not reported its view yet. Try again in a moment.');
      return;
    }
    setTool(null);
    addMarkAt({ lon: c[0], lat: c[1] });
  }

  /** Start a new route whose first point is the pinned place, then keep drafting on the chart. */
  function startRouteAt(p: LatLon) {
    const id = lib.routes.create(`Route ${lib.routes.list().length + 1}`);
    lib.routes.saveDraft(id, lib.routes.name(id) ?? 'Route', insertPoint([], newPoint([], p)));
    touch();
    setPin(null);
    router.setParams({ route: id, insertAt: '' });
  }

  function startDraft() {
    const id = lib.routes.create(`Route ${lib.routes.list().length + 1}`);
    touch();
    setTool(null);
    router.setParams({ route: id, insertAt: '' });
  }

  function markSpotHere() {
    // Re-checked at the tap: the fix may have gone stale since the last render.
    const at = spotFix(fix, Date.now());
    if (!at.ok) return;
    const id = lib.marks.add({
      name: `Spot ${lib.marks.list().length + 1}`,
      kind: 'spot',
      source: 'gps',
      position: at.fix,
      accuracyM: at.fix.accuracyM,
      observedAt: at.fix.observedAt,
    });
    touch();
    setPicked([{ kind: 'mark', ref: id, name: 'New spot', style: 'mark' }]);
  }

  function markCatch() {
    if (activeTrip === undefined) return;
    // Time and position are taken at the tap (catchCapture), the same code the Trips tab runs.
    const c = captureCatch(lib, activeTrip.id, fix, state.kind === 'on');
    touch();
    setFeedback({ id: c.id, text: c.text });
    announce(c.text);
  }

  function undoLastCatch() {
    if (feedback === null || feedback.id === null) return;
    const text = undoCatch(lib, feedback.id);
    touch();
    setFeedback({ id: null, text });
    announce(text);
  }

  // The feedback strip belongs to one trip.
  useEffect(() => setFeedback(null), [activeTrip?.id]);

  function open(p: PointProps) {
    setPicked([]);
    if (p.kind === 'mark') router.push({ pathname: '/mark/[id]', params: { id: p.ref } });
    else if (p.kind === 'catch') router.push({ pathname: '/catch/[id]', params: { id: p.ref } });
    else if (p.kind === 'crew') return;
    else if (p.kind === 'routept') router.push({ pathname: '/route/[id]', params: { id: p.ref } });
  }

  // A new style object would make MapLibre reload the style; rebuild only on palette change.
  // The active pack's style replaces the blank sheet; without one the sheet stays blank.
  // Hidden layer groups become `visibility: none` on the pack's own layers; nothing is added.
  // The base layer (satellite, NOAA chart) slots in above the background and under everything else.
  const baseLayer = settings.chart.baseLayer;
  const mapStyle = useMemo(
    () => withBaseLayer(pack === null ? sheetStyle(palette) : styleWithToggles(pack.style, hidden), baseLayer),
    [pack, palette, hidden, baseLayer],
  );
  const { width, height, fontScale } = useWindowDimensions();
  const landscape = width > height;
  const hasData = allFeatures.points.features.length > 0 || allFeatures.lines.features.length > 0 || fix !== null;
  const overzoom = isOverzoom(zoomLevel, manifest);

  const ctx = selectContext({
    tool: tool !== null,
    drafting: draft !== null,
    pickedCount: picked.length,
    objectsOpen: tap !== null && pack !== null,
    tripActive: activeTrip !== undefined,
    positionOn: state.kind === 'on',
  });
  // A new context state or panel starts expanded again.
  useEffect(() => {
    setPanCollapsed(false);
    setBarMore(false);
  }, [ctx.state, tool, picked, tap]);
  const shortBar = startsCollapsed(ctx.state) && !barMore;
  const barMax = barMaxHeight(height, fontScale, panCollapsed && collapsesOnPan(ctx.state, tool) ? COLLAPSED_BAR : null);

  // The search box shows in PLANNING only, where it replaces the column's Search tool (one way in, not two).
  const searchBox = density.chartTools === 5;

  const sheet = (
    <Map
      style={styles.flex}
      mapStyle={mapStyle}
      attribution={false}
      logo={false}
      compass
      scaleBar
      // Android draws the scale bar top-left only; it moves below the search box instead of under it.
      scaleBarPosition={{ top: searchBox ? SEARCH_BOX_CLEARANCE : SPACE.s8, left: SPACE.s8 }}
      touchRotate={false}
      touchPitch={false}
      onRegionDidChange={(e: { nativeEvent: ViewStateChangeEvent }) => {
        zoom.current = e.nativeEvent.zoom;
        setZoomLevel(Math.round(e.nativeEvent.zoom * 10) / 10);
        view.current = { center: e.nativeEvent.center, bearing: e.nativeEvent.bearing, bounds: e.nativeEvent.bounds };
        // Panning the map folds list panels back to the collapsed bar; a move the app made does not.
        if (e.nativeEvent.userInteraction) {
          setPanCollapsed(true);
          setBarMore(false);
          // A pinch zoom leaves own ship near the centre and keeps follow on; a pan stops it.
          const c = e.nativeEvent.center;
          setFollowing((f) => f && followSurvives({ lon: c[0], lat: c[1] }, fix, e.nativeEvent.zoom));
        }
      }}
      onPress={(e) => {
        // A feature press on the points source bubbles up here too (it carries `features`);
        // handling it again would clear the selection it just made.
        if ('features' in e.nativeEvent) return;
        const at = { lon: e.nativeEvent.lngLat[0], lat: e.nativeEvent.lngLat[1] };
        if (draft !== null) addDraftPoint(at);
        else if (tool === 'measure') setMeasured((m) => [...m, at]);
        else if (rings === 'pick') setRings(at);
        else {
          setPicked([]);
          setPin(null);
          setTap(pack === null ? null : chartTap(pack, at, zoom.current));
        }
      }}
      onLongPress={(e) => {
        // Long-press drops a pin; its card offers the mark, route and motor actions.
        if (draft !== null || tool !== null) return;
        setPicked([]);
        setTap(null);
        setPin({ at: { lon: e.nativeEvent.lngLat[0], lat: e.nativeEvent.lngLat[1] }, title: 'Dropped pin', kind: 'pin' });
      }}
    >
      <Camera ref={camera} initialViewState={initialView} />
      {pack !== null && !hidden.includes('coverage') ? (
        <GeoJSONSource id="pack-coverage" data={pack.coverage}>
          <Layer type="line" id="pack-coverage-halo" filter={['==', ['get', 'role'], 'region']} paint={{ 'line-color': palette.panel, 'line-width': haloWidth(2) }} />
          <Layer
            type="line"
            id="pack-coverage-line"
            filter={['==', ['get', 'role'], 'region']}
            paint={{ 'line-color': palette.warning, 'line-width': 2 }}
          />
        </GeoJSONSource>
      ) : null}
      {/* No line-dasharray: on this MapLibre Android build any dash pattern made the whole
          layer disappear (verified on the emulator). Lines differ by width, casing and color instead. */}
      <GeoJSONSource id="lines" data={features.lines}>
        {/* Halos first, so every line reads on imagery and on a chart pack, not only on the sheet. */}
        <Layer type="line" id="track-halo" filter={['==', ['get', 'kind'], 'track']} paint={{ 'line-color': palette.panel, 'line-width': haloWidth(1.5) }} />
        <Layer type="line" id="route-halo" filter={['==', ['get', 'kind'], 'route']} paint={{ 'line-color': palette.panel, 'line-width': haloWidth(3) }} />
        <Layer
          type="line"
          id="track"
          filter={['==', ['get', 'kind'], 'track']}
          paint={{ 'line-color': palette.secondary, 'line-width': 1.5 }}
        />
        <Layer type="line" id="route" filter={['==', ['get', 'kind'], 'route']} paint={{ 'line-color': palette.accent, 'line-width': 3 }} />
        {/* The draft differs from a saved route by the widest casing beneath its 3-wide line. */}
        <Layer type="line" id="draft-casing" filter={['==', ['get', 'kind'], 'draft']} paint={{ 'line-color': palette.panel, 'line-width': DRAFT_CASING }} />
        <Layer
          type="line"
          id="draft"
          filter={['==', ['get', 'kind'], 'draft']}
          paint={{ 'line-color': palette.warning, 'line-width': 3 }}
        />
      </GeoJSONSource>
      {/* Range rings: geometry only, one width and color, legend in the notice. */}
      <GeoJSONSource id="rings" data={ringFeatures}>
        <Layer type="line" id="range-rings-halo" paint={{ 'line-color': palette.panel, 'line-width': haloWidth(1.5) }} />
        <Layer type="line" id="range-rings" paint={{ 'line-color': palette.secondary, 'line-width': 1.5 }} />
      </GeoJSONSource>
      <GeoJSONSource id="measure" data={measureFeatures}>
        <Layer type="line" id="measure-halo" filter={['==', ['geometry-type'], 'LineString']} paint={{ 'line-color': palette.panel, 'line-width': haloWidth(2) }} />
        <Layer type="line" id="measure-line" filter={['==', ['geometry-type'], 'LineString']} paint={{ 'line-color': palette.text, 'line-width': 2 }} />
        <Layer
          type="circle"
          id="measure-points"
          filter={['==', ['geometry-type'], 'Point']}
          paint={{ 'circle-radius': 4, 'circle-color': palette.text, 'circle-stroke-color': palette.panel, 'circle-stroke-width': 2 }}
        />
      </GeoJSONSource>
      <GeoJSONSource id="preview" data={previewFeatures}>
        <Layer
          type="circle"
          id="preview-point"
          paint={{ 'circle-radius': 9, 'circle-color': palette.panel, 'circle-stroke-color': palette.warning, 'circle-stroke-width': 3 }}
        />
      </GeoJSONSource>
      <GeoJSONSource
        id="points"
        data={features.points}
        hitbox={HITBOX}
        {...(draft === null && tool !== 'measure' && rings !== 'pick'
          ? {
              onPress: (e) => {
                const hit = e.nativeEvent.features;
                const picks = uniquePicks(hit.map((f) => f.properties as PointProps));
                // The chart objects under the same point join the one list (F-MAP-04).
                const g = hit[0]?.geometry;
                const at = g?.type === 'Point' ? { lon: g.coordinates[0]!, lat: g.coordinates[1]! } : null;
                const under = pack !== null && at !== null ? chartTap(pack, at, zoom.current) : null;
                // One mark or catch with nothing under it gets the place card; an overlap stays a list.
                const own = at === null ? null : soleOwnPick(picks, under?.hits.length ?? 0);
                if (own !== null && at !== null) {
                  setPicked([]);
                  setTap(null);
                  setPin({ at, title: own.name, kind: own.kind, ref: own.ref });
                } else {
                  setPin(null);
                  setPicked(picks);
                  setTap(under);
                }
              },
            }
          : {})}
      >
        {/* Symbols by shape, not colour alone (03 §6): a no-go is a filled dot inside a ring, a catch a small dot inside a ring. */}
        {/* Panel under-rings keep the two ring symbols readable on imagery (03 §6). */}
        <Layer
          type="circle"
          id="nogo-halo"
          filter={['==', ['get', 'style'], 'nogo']}
          paint={{ 'circle-radius': 11, 'circle-opacity': 0, 'circle-stroke-color': palette.panel, 'circle-stroke-width': haloWidth(2) }}
        />
        <Layer
          type="circle"
          id="catch-halo"
          filter={['==', ['get', 'style'], 'catch']}
          paint={{ 'circle-radius': 8, 'circle-opacity': 0, 'circle-stroke-color': palette.panel, 'circle-stroke-width': haloWidth(2) }}
        />
        <Layer
          type="circle"
          id="nogo-ring"
          filter={['==', ['get', 'style'], 'nogo']}
          paint={{ 'circle-radius': 11, 'circle-opacity': 0, 'circle-stroke-color': palette.error, 'circle-stroke-width': 2 }}
        />
        <Layer
          type="circle"
          id="catch-ring"
          filter={['==', ['get', 'style'], 'catch']}
          paint={{ 'circle-radius': 8, 'circle-opacity': 0, 'circle-stroke-color': palette.accent, 'circle-stroke-width': 2 }}
        />
        {/* Crew boats: a panel-filled ring (03 §6); current has a centre dot, stale has none and is warning. */}
        <Layer
          type="circle"
          id="crew-ring"
          filter={['match', ['get', 'style'], ['crewcur', 'crewstale'], true, false]}
          paint={{
            'circle-radius': 9,
            'circle-color': palette.panel,
            'circle-stroke-color': ['match', ['get', 'style'], 'crewstale', palette.warning, palette.accent],
            'circle-stroke-width': 2,
          }}
        />
        <Layer
          type="circle"
          id="crew-dot"
          filter={['==', ['get', 'style'], 'crewcur']}
          paint={{ 'circle-radius': 3, 'circle-color': palette.accent }}
        />
        <Layer
          type="circle"
          id="point-circles"
          filter={['match', ['get', 'style'], ['crewcur', 'crewstale'], false, true]}
          paint={{
            'circle-radius': ['match', ['get', 'style'], 'routept', 5, 'draftpt', 5, 'catch', 3, 7],
            'circle-color': [
              'match',
              ['get', 'style'],
              'nogo',
              palette.error,
              'catch',
              palette.accent,
              'draftpt',
              palette.warning,
              'routept',
              palette.accent,
              palette.text,
            ],
            'circle-stroke-color': palette.panel,
            'circle-stroke-width': ['match', ['get', 'style'], 'catch', 0, 2],
          }}
        />
      </GeoJSONSource>
      {/* Boat-data overlay slot: real positioned depth samples only; empty until a depth source is qualified. */}
      <GeoJSONSource id="overlay-depth" data={depthOverlay}>
        <Layer
          type="circle"
          id="overlay-depth-dots"
          paint={{
            'circle-radius': 3,
            'circle-color': ['step', ['get', 'depthM'], palette.error, DEPTH_BANDS_M[0], palette.warning, DEPTH_BANDS_M[1], palette.accent],
          }}
        />
      </GeoJSONSource>
      {/* Draft points are draggable (long-press, then drag) while a route is being drafted. */}
      {draft !== null && draft.present.length <= MAX_DRAGGABLE
        ? draft.present.map((p, i) => (
            <ViewAnnotation
              key={p.id}
              id={`wp-${p.id}`}
              lngLat={[p.lon, p.lat]}
              draggable
              onDragEnd={(e) => moveDraftPoint(p.id, { lon: e.nativeEvent.lngLat[0], lat: e.nativeEvent.lngLat[1] })}
            >
              <View style={[styles.handle, { backgroundColor: palette.panel, borderColor: palette.warning }]} accessibilityLabel={`Route point ${i + 1}, ${p.name}`}>
                <Text style={[styles.handleText, { color: palette.text }]}>{i + 1}</Text>
              </View>
            </ViewAnnotation>
          ))
        : null}
      {/* The pin: a thick warning ring around a text-colour dot, unlike every other symbol. On a
          saved item it is the ring alone, hollow, so the item's own symbol still shows inside it. */}
      <GeoJSONSource id="pin" data={pinFeatures}>
        <Layer
          type="circle"
          id="pin-ring"
          paint={{
            'circle-radius': 12,
            'circle-color': palette.panel,
            'circle-opacity': pinHollow ? 0 : 1,
            'circle-stroke-color': palette.warning,
            'circle-stroke-width': 4,
          }}
        />
        <Layer type="circle" id="pin-dot" paint={{ 'circle-radius': 4, 'circle-color': palette.text, 'circle-opacity': pinHollow ? 0 : 1 }} />
      </GeoJSONSource>
      <GeoJSONSource id="accuracy" data={accuracy}>
        <Layer type="line" id="ownship-accuracy-halo" paint={{ 'line-color': palette.panel, 'line-width': haloWidth(1.5) }} />
        <Layer type="line" id="ownship-accuracy" paint={{ 'line-color': palette.text, 'line-width': 1.5 }} />
      </GeoJSONSource>
      <GeoJSONSource id="ownship" data={ownShip}>
        <Layer
          type="circle"
          id="ownship-dot"
          filter={['==', ['get', 'form'], 'current']}
          // Hollow ring: distinct in shape, not just color, from filled marks and waypoints.
          paint={{ 'circle-radius': 10, 'circle-color': palette.panel, 'circle-stroke-color': palette.text, 'circle-stroke-width': 4 }}
        />
        <Layer
          type="circle"
          id="ownship-stale"
          filter={['==', ['get', 'form'], 'stale']}
          // Stale: thinner ring in the warning colour; the position line says STALE <age>.
          paint={{ 'circle-radius': 10, 'circle-color': palette.panel, 'circle-stroke-color': palette.warning, 'circle-stroke-width': 2 }}
        />
      </GeoJSONSource>
    </Map>
  );

  const strip = packStrip({ manifest, problem, overzoom, base: BASE_LAYERS[baseLayer].strip });
  const datum = pack === null ? null : datumSummary(pack.row.manifest);

  /** Search is biased to the chart's centre, or own ship before the chart reports a view. */
  function openSearch() {
    const c = view.current?.center ?? (fix === null ? null : ([fix.lon, fix.lat] as const));
    router.push({ pathname: '/chart/search', params: c === null ? {} : { near: `${c[0]},${c[1]}` } });
  }

  // ---- tool column over the map's trailing edge (03 §4); legend tool at the leading bottom corner ----
  const inTools = tool === 'tools' || tool === 'measure' || tool === 'rings' || tool === 'enter';
  const columnItems: Record<ColumnTool, ColumnItem> = {
    layers: {
      id: 'layers',
      label: 'Chart layers',
      icon: 'layers-outline',
      selectedIcon: 'layers',
      selected: tool === 'layers',
      disabled: draft !== null,
      onPress: () => setTool(tool === 'layers' ? null : 'layers'),
    },
    orientation: {
      id: 'orientation',
      label: courseMode ? 'Switch to north-up' : 'Switch to course-up',
      icon: 'compass-outline',
      selectedIcon: 'compass',
      selected: courseMode,
      disabled: !courseMode && !course.ok,
      onPress: () => setCourseMode((c) => !c),
    },
    recenter: {
      id: 'recenter',
      label: recenter === null ? 'Recenter (nothing to center on)' : following ? 'Following own ship. Pan the chart to stop' : recenter.label,
      icon: 'locate-outline',
      selectedIcon: 'locate',
      selected: following,
      disabled: recenter === null,
      onPress: () => {
        if (recenter === null) return;
        moveCameraTo(recenter.at, recenter.animate);
        setRecentered(recenter.label.replace('Recenter on ', ''));
        // Only a current own-ship fix is followed; a stale fix or another target is a one-off move.
        setFollowing(shipForm === 'current');
        followHold.current = Date.now() + motionMs(1000, reduced);
      },
    },
    tools: {
      id: 'tools',
      label: 'Chart tools',
      icon: 'construct-outline',
      selectedIcon: 'construct',
      selected: inTools,
      disabled: draft !== null,
      onPress: () => setTool(inTools ? null : 'tools'),
    },
    search: {
      id: 'search',
      label: 'Search',
      icon: 'search',
      onPress: openSearch,
    },
  };
  const column = <ToolColumn items={toolColumn(density.chartTools, searchBox).map((id) => columnItems[id])} palette={palette} />;

  // ---- legend: what is on the map now, then the same things as a list ----
  const legend = legendItems({
    ownShip: shipForm,
    accuracy: accuracy.features.length > 0,
    features,
    coverage: pack !== null && !hidden.includes('coverage') && pack.coverage.features.some((f) => f.properties?.['role'] === 'region'),
    rings: ringCenter !== null,
    measure: tool === 'measure' && measured.length > 0,
    preview: previewFeatures.features.length > 0,
    pin: pin !== null,
  });
  const mapEntries = (): readonly MapEntry[] => [
    ...(fix !== null && shipForm !== 'none'
      ? [{ kind: 'ownship' as const, name: 'position', at: fix, ...(fix.accuracyM === null ? {} : { extra: `±${Math.round(fix.accuracyM)} m` }) }]
      : []),
    ...(hiddenUser.includes('marks') ? [] : inputs.marks.map((m) => ({ kind: m.kind === 'no-go' ? ('nogo' as const) : ('mark' as const), name: m.name, at: m }))),
    ...(hiddenUser.includes('catches')
      ? []
      : inputs.catches.flatMap((c) => (c.position === null ? [] : [{ kind: 'catch' as const, name: c.species === '' ? 'Catch' : c.species, at: c.position }]))),
    ...(hiddenUser.includes('crew') || !crew.active
      ? []
      : crewNow.map((p) => ({ kind: 'crew' as const, name: crewLine(p.properties.ref, crew.boats, now), at: { lat: p.geometry.coordinates[1]!, lon: p.geometry.coordinates[0]! } }))),
    ...(hiddenUser.includes('routes')
      ? []
      : inputs.routes.map((r) => ({ kind: 'route' as const, name: r.name, at: r.points[0] ?? null, extra: `${r.points.length} point${r.points.length === 1 ? '' : 's'}` }))),
  ];
  const chartLines =
    pack === null || datum === null
      ? [problem ?? NO_PACK_DETAIL, 'Chart search and route clearance need a chart pack.']
      : [
          `Horizontal ${datum.horizontal} · soundings ${datum.units} below ${datum.sounding}`,
          ...pack.row.manifest.portrayalLimitations,
          'Regulated areas and place names are always shown.',
        ];
  const legendSheet = (
    <LegendSheet
      visible={legendOpen}
      items={legend}
      list={legendOpen ? accessibleMapList(mapEntries(), fix, now, settings.units.distance) : []}
      chartLines={chartLines}
      reducedMotion={reduced}
      onClose={() => setSheetOpen(null)}
      palette={palette}
    />
  );
  const weatherSheet = (
    <WeatherSheet
      visible={weatherOpen}
      model={weatherSheetModel(cached?.snapshot ?? null, cached?.stations ?? DEFAULT_STATIONS, now)}
      reducedMotion={reduced}
      onOpenConditions={() => {
        setSheetOpen(null);
        router.push('/weather');
      }}
      onClose={() => setSheetOpen(null)}
      palette={palette}
    />
  );
  const contextTools = (title: string) => (
    <ContextTools
      title={title}
      onMic={() => router.push('/command')}
      onWeather={openWeather}
      weatherOpen={weatherOpen}
      more={startsCollapsed(ctx.state) ? { expanded: barMore, onToggle: () => setBarMore((m) => !m) } : undefined}
      palette={palette}
    />
  );
  const mapArea = (
    <View style={styles.flex}>
      {sheet}
      {searchBox ? <SearchPill onPress={openSearch} palette={palette} /> : null}
      {column}
      <LegendTool open={legendOpen} onPress={() => setSheetOpen((s) => openSheet(s, 'legend'))} palette={palette} />
    </View>
  );
  const packStripView = <PackStrip kind={strip.kind} text={strip.text} label={strip.label} onPress={() => router.push('/chart/packs')} palette={palette} />;

  const orientationLine = (
    <Text style={[styles.small, { color: palette.secondary }]}>
      {courseBearing !== null
        ? `Course-up ${formatBearing(courseBearing)} (course reported by the latest fix)`
        : `North-up${course.ok ? '' : ` · course-up unavailable: ${course.reason}`}`}
      {following ? ' · following own ship (pan to stop)' : recentered !== null ? ` · centered on ${recentered}` : ''}
    </Text>
  );
  const markSpotButton = (primary: boolean) => (
    <AppButton label="Mark spot" icon="pin" onPress={markSpotHere} disabled={!spot.ok} palette={palette} tone={primary ? 'primary' : 'default'} />
  );
  const reason = spotReason(fix, now);

  const bar = (
    <View style={[styles.bottom, { backgroundColor: palette.panel }]}>
      {tool === 'layers' ? (
        <LayersPanel
          base={baseLayer}
          setBase={(id) => saveChart({ ...settings.chart, baseLayer: id })}
          saveArea={() => {
            const v = view.current;
            router.push({
              pathname: '/chart/offline',
              params: v === null ? { base: baseLayer } : { base: baseLayer, bounds: boundsParam(v.bounds), zoom: String(zoom.current) },
            });
          }}
          overlays={OVERLAY_IDS.map((id) => ({ id, label: OVERLAY_LABELS[id], state: overlayState(id, overlaySources) }))}
          groups={groups}
          hidden={hidden}
          toggle={(id) => saveChart({ ...settings.chart, hiddenLayers: hidden.includes(id) ? hidden.filter((g) => g !== id) : [...hidden, id] })}
          hiddenUser={hiddenUser}
          toggleUser={(id) => setHiddenUser((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))}
          close={() => setTool(null)}
          palette={palette}
        />
      ) : tool === 'tools' ? (
        <ToolsMenu
          measure={() => setTool('measure')}
          rings={() => setTool('rings')}
          enter={() => setTool('enter')}
          markCentre={addMarkAtCentre}
          draft={startDraft}
          close={() => setTool(null)}
          palette={palette}
        />
      ) : tool === 'measure' ? (
        <MeasurePanel points={measured} setPoints={setMeasured} close={() => setTool(null)} palette={palette} />
      ) : tool === 'rings' ? (
        <RingsPanel
          rings={rings}
          setRings={setRings}
          hasFix={fix !== null}
          radii={ringRadii}
          saveRadii={(ringRadiiNm) => saveChart({ ...settings.chart, ringRadiiNm })}
          close={() => setTool(null)}
          palette={palette}
        />
      ) : tool === 'enter' ? (
        <EnterPanel
          text={coordText}
          setText={setCoordText}
          preview={preview}
          where={previewWhere}
          hasPack={pack !== null}
          fix={fix}
          unit={settings.units.distance}
          show={(p) => moveCameraTo(p, true)}
          save={(name) => {
            const id = saveEnteredMark(lib, preview, name);
            if (id === null) return;
            touch();
            setCoordText('');
            setTool(null);
            router.push({ pathname: '/mark/[id]', params: { id } });
          }}
          close={() => setTool(null)}
          palette={palette}
        />
      ) : ctx.state === 'draft' && draft !== null && routeId !== undefined ? (
        <>
          <Text style={[styles.eyebrow, { color: palette.secondary }]}>ROUTE DRAFT · ADVISORY ONLY</Text>
          <Text style={[styles.line, { color: palette.text }]}>
            {routeName} · {draft.present.length} point{draft.present.length === 1 ? '' : 's'} ·{' '}
            {formatDistance(totalDistanceM(draft.present), settings.units.distance)}
          </Text>
          <Text style={[styles.small, { color: palette.secondary }]}>
            {insertLeg !== null ? `Tap to insert a point on leg ${insertLeg + 1}.` : 'Tap to add a point.'}{' '}
            {draft.present.length <= MAX_DRAGGABLE ? 'Long-press a numbered point and drag to move it. ' : ''}Changes save as a draft.
          </Text>
          <View style={styles.tools}>
            <ToolButton label="Undo" icon="arrow-undo" onPress={() => applyDraft(undo(draft))} disabled={draft.past.length === 0} palette={palette} />
            <ToolButton label="Redo" icon="arrow-redo" onPress={() => applyDraft(redo(draft))} disabled={draft.future.length === 0} palette={palette} />
            <ToolButton
              label={pack === null ? 'Check clearance — needs a chart pack' : 'Check clearance'}
              icon="water-outline"
              disabled={pack === null}
              onPress={() => router.push({ pathname: '/chart/clearance', params: { route: routeId } })}
              palette={palette}
            />
            <View style={styles.flex}>
              <AppButton
                label="Done — review route"
                onPress={() => {
                  router.setParams({ route: '', insertAt: '' });
                  router.push({ pathname: '/route/[id]', params: { id: routeId } });
                }}
                palette={palette}
                tone="primary"
              />
            </View>
          </View>
          {pack === null ? <Text style={[styles.small, { color: palette.secondary }]}>Clearance needs a chart pack.</Text> : null}
        </>
      ) : ctx.state === 'picked' || ctx.state === 'objects' ? (
        <InspectList
          picked={picked}
          tap={pack === null ? null : tap}
          units={pack?.row.manifest.verticalReference.depthUnits.name ?? ''}
          boats={crew.boats}
          now={now}
          fix={fix}
          lib={lib}
          open={open}
          close={() => {
            setPicked([]);
            setTap(null);
          }}
          palette={palette}
          unit={settings.units.distance}
        />
      ) : pin !== null ? (
        <PlaceCard
          pin={pin}
          fix={fix}
          unit={settings.units.distance}
          open={pinTarget(pin.kind, pin.ref) === null ? null : () => openPin(pin)}
          addMark={pin.kind === 'mark' && pin.ref !== undefined ? null : () => saveMarkAt(pin.at, pin.kind === 'place' ? pin.title : undefined)}
          startRoute={() => startRouteAt(pin.at)}
          measureFrom={() => {
            setMeasured([pin.at]);
            setPin(null);
            setTool('measure');
          }}
          ringsHere={() => {
            setRings(pin.at);
            setPin(null);
          }}
          close={() => setPin(null)}
          palette={palette}
        />
      ) : ctx.state === 'trip' && activeTrip !== undefined ? (
        <>
          {contextTools(`TRIP IN PROGRESS · ${activeTrip.name}`)}
          <AppButton label="Mark catch" icon="fish-outline" onPress={markCatch} palette={palette} tone="primary" large />
          {feedback !== null ? (
            <View accessibilityRole="alert" style={styles.feedback}>
              <Text style={[styles.line, { color: palette.text }]}>{feedback.text}</Text>
              {feedback.id !== null ? (
                <View style={styles.tools}>
                  <View style={styles.flex}>
                    <AppButton label="Add catch details" onPress={() => router.push({ pathname: '/catch/[id]', params: { id: feedback.id! } })} palette={palette} />
                  </View>
                  <View style={styles.flex}>
                    <AppButton label="Undo" onPress={undoLastCatch} palette={palette} />
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
          <PositionLine palette={palette} now={now} />
          {state.kind !== 'on' ? <AppButton label="Turn on position" icon="navigate" onPress={() => void enable()} palette={palette} /> : null}
          {shortBar ? null : (
            <>
              {state.kind === 'on' ? (
                <>
                  {markSpotButton(false)}
                  {reason !== null ? <Text style={[styles.small, { color: palette.secondary }]}>{reason}</Text> : null}
                </>
              ) : null}
              {orientationLine}
            </>
          )}
        </>
      ) : (
        <>
          {contextTools('YOUR POSITION')}
          {!hasData && draft === null ? (
            <Text style={[styles.line, { color: palette.text }]}>Nothing to plot yet. Turn on position, or add marks and routes from the Library.</Text>
          ) : null}
          {firstRunMapHint({ hasData: hasData || draft !== null, pack: pack !== null, base: baseLayer }) ? (
            <AppButton label="Choose a map type" icon="layers-outline" onPress={() => setTool('layers')} palette={palette} />
          ) : null}
          <PositionLine palette={palette} now={now} />
          {state.kind === 'on' ? markSpotButton(true) : <AppButton label="Turn on position" icon="navigate" onPress={() => void enable()} palette={palette} tone="primary" />}
          {state.kind === 'on' && reason !== null ? <Text style={[styles.small, { color: palette.secondary }]}>{reason}</Text> : null}
          {shortBar ? null : (
            <>
          {orientationLine}
          {rings !== 'off' ? (
            <Text style={[styles.small, { color: palette.secondary }]}>
              {ringCenter === null
                ? rings === 'pick'
                  ? 'Range rings: tap the chart to pick their center.'
                  : 'Range rings hidden — no position fix. Pick a point instead.'
                : `Range rings ${ringRadii.join(' · ')} nm around ${rings === 'ownship' ? 'own ship' : formatLatLon(ringCenter)} — distance only, not a safety or protected-area boundary.`}
            </Text>
          ) : null}
          {pack === null ? <Text style={[styles.small, { color: palette.secondary }]}>Chart search and route clearance need a chart pack.</Text> : null}
          <Text style={[styles.small, { color: palette.secondary }]}>Long-press, or use Chart tools, to place a mark by hand.</Text>
            </>
          )}
        </>
      )}
    </View>
  );

  // Phone landscape has too little height for strip + map + bar stacked: the strip and the bar
  // move into a trailing side column (at most 45% wide) and the map keeps the full height. The
  // tool column stays on the map.
  if (landscape) {
    return (
      <View style={[styles.flex, styles.row]}>
        {mapArea}
        <ScrollView style={[styles.side, { backgroundColor: palette.panel }]} keyboardShouldPersistTaps="handled">
          {packStripView}
          {bar}
        </ScrollView>
        {legendSheet}
        {weatherSheet}
      </View>
    );
  }
  return (
    <View style={styles.flex}>
      {packStripView}
      {mapArea}
      <ScrollView
        style={{ maxHeight: barMax, flexGrow: 0 }}
        contentContainerStyle={{ minHeight: COLLAPSED_BAR }}
        keyboardShouldPersistTaps="handled"
      >
        {bar}
      </ScrollView>
      {legendSheet}
        {weatherSheet}
    </View>
  );
}

/**
 * Items under a tap in one scrolling list: the user's own marks, catches and route points first,
 * then the chart pack's objects at the same point. Nothing is capped and the app never picks one.
 */
function InspectList({
  picked,
  tap,
  units,
  boats,
  now,
  fix,
  lib,
  open,
  close,
  palette,
  unit,
}: {
  picked: readonly PointProps[];
  tap: ChartTap | null;
  units: string;
  boats: Readonly<Record<string, BoatSample>>;
  now: number;
  fix: Fix | null;
  lib: Library;
  open: (p: PointProps) => void;
  close: () => void;
  palette: Palette;
  unit: DistanceUnit;
}) {
  const label = { mark: 'Mark', catch: 'Catch', routept: 'Route point', draftpt: 'Draft point', crew: 'Boat' } as const;
  const where = (p: PointProps): LatLon | null => {
    if (p.kind === 'mark') return lib.marks.get(p.ref) ?? null;
    if (p.kind === 'catch') return lib.catches.get(p.ref)?.position ?? null;
    return null;
  };
  const total = picked.length + (tap?.hits.length ?? 0);
  return (
    <>
      {total > 1 ? <Text style={[styles.small, { color: palette.secondary }]}>{total} items overlap here — choose one:</Text> : null}
      {picked.map((p) => {
        // A crew boat has nothing to open: its line is the id, the reported position and the sample's age.
        if (p.kind === 'crew') {
          return (
            <Text key={`crew-${p.ref}`} style={[styles.line, { color: palette.text }]}>
              {crewLine(p.ref, boats, now)}
            </Text>
          );
        }
        const pos = where(p);
        const rel = pos !== null && fix !== null ? { ...inverse(fix, pos), ageMs: Date.now() - Date.parse(fix.observedAt) } : null;
        return (
          <View key={`${p.kind}-${p.ref}-${p.name}`} style={styles.tools}>
            <View style={styles.flex}>
              <Text style={[styles.line, { color: palette.text }]}>
                {label[p.kind]}: {p.name}
              </Text>
              {pos !== null ? (
                <Text style={[styles.small, { color: palette.secondary, fontFamily: FONT.mono }]}>
                  {formatLatLon(pos)}
                  {rel !== null ? ` · ${formatDistance(rel.distanceM, unit)} ${formatBearing(rel.bearingDeg)} from own ship (fix ${formatAge(rel.ageMs)} old)` : ''}
                </Text>
              ) : null}
            </View>
            <ToolButton label={`Open ${label[p.kind]}`} icon="open-outline" onPress={() => open(p)} palette={palette} />
          </View>
        );
      })}
      {tap !== null ? (
        <>
          <Text style={[styles.small, { color: palette.secondary, fontFamily: FONT.mono }]}>{formatLatLon(tap.at)}</Text>
          {tap.inside === null ? (
            <Text style={[styles.line, { color: palette.text }]}>
              Outside chart pack coverage — no chart data here. The outlined area is what the pack covers.
            </Text>
          ) : (
            <>
              <Text style={[styles.small, { color: palette.secondary }]}>
                {tap.inside} · {tap.datum}
              </Text>
              {tap.hits.length === 0 ? <Text style={[styles.line, { color: palette.text }]}>No chart objects at this point.</Text> : null}
              {tap.hits.map((s) => (
                <View key={s.fid} style={styles.tools}>
                  <View style={styles.flex}>
                    <Text style={[styles.line, { color: palette.text }]}>{s.name ?? s.className}</Text>
                    <Text style={[styles.small, { color: palette.secondary }]}>{summaryLine(s, units)}</Text>
                  </View>
                  <ToolButton
                    label={`Inspect ${s.name ?? s.className}`}
                    icon="open-outline"
                    onPress={() => router.push({ pathname: '/chart/feature/[fid]', params: { fid: s.fid } })}
                    palette={palette}
                  />
                </View>
              ))}
            </>
          )}
        </>
      ) : null}
      <AppButton label="Close" onPress={close} palette={palette} />
    </>
  );
}

function LayersPanel({
  base,
  setBase,
  saveArea,
  overlays,
  groups,
  hidden,
  toggle,
  hiddenUser,
  toggleUser,
  close,
  palette,
}: {
  base: BaseLayerId;
  setBase: (id: BaseLayerId) => void;
  saveArea: () => void;
  overlays: readonly { id: string; label: string; state: ReturnType<typeof overlayState> }[];
  groups: readonly LayerGroup[] | null;
  hidden: readonly LayerGroupId[];
  toggle: (id: LayerGroupId) => void;
  hiddenUser: readonly UserLayerId[];
  toggleUser: (id: UserLayerId) => void;
  close: () => void;
  palette: Palette;
}) {
  return (
    <>
      <Text style={[styles.eyebrow, { color: palette.secondary }]}>MAP TYPE</Text>
      {pairs(BASE_LAYER_IDS).map((row) => (
        <View key={row.join('-')} style={styles.tools}>
          {row.map((id) => (
            <View key={id} style={styles.flex}>
              <OptionButton label={BASE_LAYERS[id].label} selected={base === id} onPress={() => setBase(id)} palette={palette} />
            </View>
          ))}
        </View>
      ))}
      <Text style={[styles.small, { color: palette.secondary }]}>{BASE_LAYERS[base].detail}</Text>
      {base !== 'sheet' ? (
        <Text style={[styles.small, { color: palette.warning }]}>{baseAttribution(base)} · not for navigation. Areas you have viewed stay in the map cache.</Text>
      ) : null}
      <AppButton label={base === 'sheet' ? 'Offline areas' : 'Save this area for offline'} icon="download-outline" onPress={saveArea} palette={palette} />
      <Text style={[styles.eyebrow, { color: palette.secondary }]}>BOAT DATA</Text>
      {overlays.map((o) => (
        <Text key={o.id} style={[styles.line, { color: palette.secondary }]}>
          {o.label} — {o.state.available ? o.state.detail : `UNAVAILABLE. ${o.state.reason}`}
        </Text>
      ))}
      <Text style={[styles.eyebrow, { color: palette.secondary }]}>CHART LAYERS</Text>
      {groups === null ? (
        <Text style={[styles.line, { color: palette.text }]}>No chart pack installed — there are no chart layers to show or hide.</Text>
      ) : (
        groups.map((g) =>
          g.available ? (
            <OptionButton key={g.id} label={g.label} selected={!hidden.includes(g.id)} onPress={() => toggle(g.id)} palette={palette} />
          ) : (
            <Text key={g.id} style={[styles.line, { color: palette.secondary }]}>
              {g.label} — UNAVAILABLE. {g.reason}
            </Text>
          ),
        )
      )}
      <Text style={[styles.eyebrow, { color: palette.secondary }]}>YOUR DATA</Text>
      {USER_LAYERS.map((id) => (
        <OptionButton key={id} label={USER_LAYER_LABELS[id]} selected={!hiddenUser.includes(id)} onPress={() => toggleUser(id)} palette={palette} />
      ))}
      <Text style={[styles.small, { color: palette.secondary }]}>
        Regulated areas and place names are always shown. Hidden layers are still in the pack; hidden items are still saved.
      </Text>
      <AppButton label="Done" onPress={close} palette={palette} tone="primary" />
    </>
  );
}

/**
 * The place card for a dropped pin, a search result or one tapped mark or catch: where it is, how
 * far from own ship, and what to do there. Close sits at the top so it stays in reach when the bar
 * scrolls. Motor actions are one DisabledRow with its reason (canon R9), never a button, until
 * every gate in src/motor/mapActions.ts has passed; nothing here can send.
 */
function PlaceCard({
  pin,
  fix,
  unit,
  open,
  addMark,
  startRoute,
  measureFrom,
  ringsHere,
  close,
  palette,
}: {
  pin: Pin;
  fix: Fix | null;
  unit: DistanceUnit;
  /** null when the pin does not stand on a saved item or chart object */
  open: (() => void) | null;
  /** null when the pin is already a saved mark */
  addMark: (() => void) | null;
  startRoute: () => void;
  measureFrom: () => void;
  ringsHere: () => void;
  close: () => void;
  palette: Palette;
}) {
  const rel = fix === null ? null : { ...inverse(fix, pin.at), ageMs: Date.now() - Date.parse(fix.observedAt) };
  const kind = pin.kind === 'pin' ? 'Dropped pin' : SEARCH_KIND_LABELS[pin.kind];
  const motorReason = mapMotorBlockedReason();
  const actions: readonly { label: string; icon: IconName; onPress: () => void; primary?: boolean }[] = [
    ...(open === null ? [] : [{ label: `Open ${kind.toLowerCase()}`, icon: 'open-outline' as const, onPress: open, primary: true }]),
    ...(addMark === null ? [] : [{ label: 'Add mark here', icon: 'pin' as const, onPress: addMark, primary: open === null }]),
    { label: 'Start route here', icon: 'git-commit-outline', onPress: startRoute },
    { label: 'Measure from here', icon: 'resize-outline', onPress: measureFrom },
    { label: 'Range rings here', icon: 'radio-button-off-outline', onPress: ringsHere },
  ];
  return (
    <>
      <View style={styles.tools}>
        <View style={styles.flex}>
          <Text style={[styles.eyebrow, { color: palette.secondary }]}>{kind.toUpperCase()}</Text>
          <Text style={[styles.line, { color: palette.text }]}>{pin.title}</Text>
        </View>
        <ToolButton label="Close place card" icon="close" onPress={close} palette={palette} />
      </View>
      <Text style={[styles.small, { color: palette.secondary, fontFamily: FONT.mono }]}>
        {formatLatLon(pin.at)}
        {rel !== null ? ` · ${formatDistance(rel.distanceM, unit)} ${formatBearing(rel.bearingDeg)} from own ship (fix ${formatAge(rel.ageMs)} old)` : ''}
      </Text>
      {pairs(actions).map((row) => (
        <View key={row[0]!.label} style={styles.tools}>
          {row.map((a) => (
            <View key={a.label} style={styles.flex}>
              <AppButton label={a.label} icon={a.icon} onPress={a.onPress} palette={palette} {...(a.primary === true ? { tone: 'primary' as const } : {})} />
            </View>
          ))}
        </View>
      ))}
      {motorReason !== null ? (
        <DisabledRow action={`${MAP_MOTOR_LABELS.goto} · ${MAP_MOTOR_LABELS.spotlock}`} reason={motorReason} icon="navigate-circle-outline" palette={palette} />
      ) : null}
    </>
  );
}

/** The tools tool: choices only, each opens its panel in this bar or does its one thing. */
function ToolsMenu({
  measure,
  rings,
  enter,
  markCentre,
  draft,
  close,
  palette,
}: {
  measure: () => void;
  rings: () => void;
  enter: () => void;
  markCentre: () => void;
  draft: () => void;
  close: () => void;
  palette: Palette;
}) {
  return (
    <>
      <Text style={[styles.eyebrow, { color: palette.secondary }]}>CHART TOOLS</Text>
      <AppButton label="Measure distance" icon="resize-outline" onPress={measure} palette={palette} />
      <AppButton label="Range rings" icon="radio-button-off-outline" onPress={rings} palette={palette} />
      <AppButton label="Enter a position" icon="keypad-outline" onPress={enter} palette={palette} />
      <AppButton label="Add mark at chart centre" icon="pin" onPress={markCentre} palette={palette} />
      <AppButton label="Draft a route" icon="add" onPress={draft} palette={palette} />
      <AppButton label="Close" onPress={close} palette={palette} />
    </>
  );
}

function MeasurePanel({
  points,
  setPoints,
  close,
  palette,
}: {
  points: readonly LatLon[];
  setPoints: (p: readonly LatLon[]) => void;
  close: () => void;
  palette: Palette;
}) {
  const m = measureChain(points);
  return (
    <>
      <Text style={[styles.eyebrow, { color: palette.secondary }]}>MEASURE · GEODESIC (WGS84)</Text>
      {points.length < 2 ? (
        <Text style={[styles.line, { color: palette.text }]}>{points.length === 0 ? 'Tap the chart to start measuring.' : 'Tap the next point.'}</Text>
      ) : (
        <>
          {m.legs.slice(-3).map((l, i) => (
            <Text key={m.legs.length - 3 + i} style={[styles.small, { color: palette.secondary, fontFamily: FONT.mono }]}>
              Leg {Math.max(m.legs.length - 3, 0) + i + 1}: {formatNmMi(l.distanceM)} · {formatBearing(l.bearingDeg)}
            </Text>
          ))}
          <Text style={[styles.line, { color: palette.text }]}>
            Total {formatNmMi(m.totalM)} over {m.legs.length} leg{m.legs.length === 1 ? '' : 's'}
          </Text>
        </>
      )}
      <View style={styles.tools}>
        <ToolButton label="Remove last point" icon="arrow-undo" onPress={() => setPoints(points.slice(0, -1))} disabled={points.length === 0} palette={palette} />
        <ToolButton label="Clear measurement" icon="trash-outline" onPress={() => setPoints([])} disabled={points.length === 0} palette={palette} />
        <View style={styles.flex}>
          <AppButton
            label="Done measuring"
            onPress={() => {
              setPoints([]);
              close();
            }}
            palette={palette}
          />
        </View>
      </View>
    </>
  );
}

function RingsPanel({
  rings,
  setRings,
  hasFix,
  radii,
  saveRadii,
  close,
  palette,
}: {
  rings: Rings;
  setRings: (r: Rings) => void;
  hasFix: boolean;
  radii: readonly number[];
  saveRadii: (r: readonly number[]) => void;
  close: () => void;
  palette: Palette;
}) {
  const [text, setText] = useState(radii.join(' '));
  const parsed = parseRingRadii(text);
  return (
    <>
      <Text style={[styles.eyebrow, { color: palette.secondary }]}>RANGE RINGS · DISTANCE ONLY</Text>
      <OptionButton label="Off" selected={rings === 'off'} onPress={() => setRings('off')} palette={palette} />
      <OptionButton label={hasFix ? 'Around own ship' : 'Around own ship (no position fix yet)'} selected={rings === 'ownship'} onPress={() => setRings('ownship')} palette={palette} />
      <OptionButton
        label={typeof rings === 'object' ? `Around ${formatLatLon(rings)} — tap to repick` : 'Around a point I tap on the chart'}
        selected={rings === 'pick' || typeof rings === 'object'}
        onPress={() => setRings('pick')}
        palette={palette}
      />
      <Field label="Radii (nm)" value={text} onChangeText={setText} placeholder="0.25 0.5 1" keyboardType="numbers-and-punctuation" palette={palette} />
      <Text style={[styles.small, { color: parsed.ok ? palette.secondary : palette.error }]}>
        {parsed.ok ? `Rings at ${parsed.value.join(' · ')} nm.` : parsed.error}
      </Text>
      <View style={styles.tools}>
        <View style={styles.flex}>
          <AppButton
            label="Apply radii"
            onPress={() => {
              if (parsed.ok) saveRadii(parsed.value);
            }}
            disabled={!parsed.ok || parsed.value.join() === radii.join()}
            palette={palette}
          />
        </View>
        <View style={styles.flex}>
          <AppButton label="Close" onPress={close} palette={palette} />
        </View>
      </View>
    </>
  );
}

function EnterPanel({
  text,
  setText,
  preview,
  where,
  hasPack,
  fix,
  unit,
  show,
  save,
  close,
  palette,
}: {
  text: string;
  setText: (t: string) => void;
  preview: CoordinatePreview;
  where: string | null;
  hasPack: boolean;
  fix: Fix | null;
  unit: DistanceUnit;
  show: (p: LatLon) => void;
  save: (name: string) => void;
  close: () => void;
  palette: Palette;
}) {
  const [name, setName] = useState('');
  const rel = preview.ok && fix !== null ? inverse(fix, preview.value) : null;
  return (
    <>
      <Text style={[styles.eyebrow, { color: palette.secondary }]}>ENTER A POSITION · PREVIEW</Text>
      <Field label="Position" value={text} onChangeText={setText} placeholder="35 54.000 N 075 36.000 W" palette={palette} />
      {text.trim() === '' ? (
        <Text style={[styles.small, { color: palette.secondary }]}>Degrees + decimal minutes, DMS or decimal degrees.</Text>
      ) : !preview.ok ? (
        <Text style={[styles.line, { color: palette.error }]}>{preview.error}</Text>
      ) : (
        <>
          <Text style={[styles.line, { color: palette.text, fontFamily: FONT.mono }]}>{preview.text}</Text>
          <Text style={[styles.small, { color: palette.secondary }]}>
            {!hasPack ? 'No chart pack — plotting sheet only.' : where === null ? 'Outside chart pack coverage.' : `In chart pack: ${where}.`}
            {rel !== null ? ` ${formatDistance(rel.distanceM, unit)} ${formatBearing(rel.bearingDeg)} from own ship.` : ''}
          </Text>
          <AppButton label="Show on chart" icon="locate" onPress={() => show(preview.value)} palette={palette} />
        </>
      )}
      <Field label="Mark name" value={name} onChangeText={setName} placeholder="e.g. North ledge" palette={palette} />
      <View style={styles.tools}>
        <View style={styles.flex}>
          <AppButton label="Save as mark" icon="pin" onPress={() => save(name)} disabled={!preview.ok || name.trim() === ''} palette={palette} tone="primary" />
        </View>
        <View style={styles.flex}>
          <AppButton label="Cancel" onPress={close} palette={palette} />
        </View>
      </View>
      <Text style={[styles.small, { color: palette.secondary }]}>Nothing is saved until you tap Save as mark.</Text>
    </>
  );
}

function PositionLine({ palette, now }: { palette: Palette; now: number }) {
  const { state } = usePosition();
  const fresh = ownShipForm(state.kind === 'on' ? (state.sample?.fix ?? null) : null, now);
  const text =
    state.kind === 'off'
      ? 'Position off — no location permission requested.'
      : state.kind === 'denied'
        ? state.canAskAgain
          ? 'Location permission denied. Turn on position to ask again.'
          : 'Location permission is blocked. Allow it for PlotDeck in Android Settings.'
        : state.sample === null
          ? 'Waiting for the first position fix…'
          : fresh.form === 'none'
            ? 'Last position fix is too old to show — waiting for a new fix.'
            : fresh.form === 'stale' && fresh.ageMs !== null
              ? `${formatLatLon(state.sample.fix)} · STALE ${formatAge(fresh.ageMs)}`
              : `${formatLatLon(state.sample.fix)}${state.sample.fix.accuracyM === null ? '' : ` ±${Math.round(state.sample.fix.accuracyM)} m`}`;
  const measured = state.kind === 'on' && state.sample !== null && fresh.form !== 'none';
  return (
    <Text style={[styles.line, { color: fresh.form === 'stale' ? palette.warning : palette.text, fontFamily: measured ? FONT.mono : FONT.label }]}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  side: { maxWidth: '45%' },
  bottom: { paddingHorizontal: GUTTER, paddingVertical: SPACE.s12, gap: CONTROL_GAP },
  eyebrow: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.8 },
  tools: { flexDirection: 'row', gap: CONTROL_GAP, alignItems: 'center' },
  feedback: { gap: CONTROL_GAP },
  line: { fontFamily: FONT.label, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: FONT.label, fontSize: 12, lineHeight: 16 },
  // 32dp drag handle; its hit area is the annotation, the long-press starts the drag.
  handle: { width: 32, height: 32, borderRadius: 16, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  handleText: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 16 },
});

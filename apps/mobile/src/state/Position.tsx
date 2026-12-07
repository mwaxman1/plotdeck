import * as Location from 'expo-location';
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Fix } from '../db/library';
import { isValidLatLon } from '../geo';
import type { PositionStatus } from '../status/statusModel';
import { useApp } from './AppState';

/** One real OS location sample. Speed/course are over ground and null when not reported. */
export interface Sample {
  readonly fix: Fix;
  readonly speedMps: number | null;
  readonly courseDeg: number | null;
}

export type PositionState =
  | { readonly kind: 'off' }
  | { readonly kind: 'denied'; readonly canAskAgain: boolean }
  | { readonly kind: 'on'; readonly sample: Sample | null };

interface PositionValue {
  readonly state: PositionState;
  /** the latest fix, or null when off/denied/waiting */
  readonly fix: Fix | null;
  /** asks for foreground permission; only ever called from a user action */
  enable(): Promise<void>;
  disable(): void;
}

const PositionContext = createContext<PositionValue | null>(null);

const nonNegative = (v: number | null | undefined): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

/** Trust boundary: OS location objects are validated before anything stores them. */
function toSample(loc: Location.LocationObject): Sample | null {
  const p = { lat: loc.coords.latitude, lon: loc.coords.longitude };
  if (!isValidLatLon(p) || !Number.isFinite(loc.timestamp)) return null;
  return {
    fix: { ...p, accuracyM: nonNegative(loc.coords.accuracy), observedAt: new Date(loc.timestamp).toISOString() },
    speedMps: nonNegative(loc.coords.speed),
    courseDeg: nonNegative(loc.coords.heading),
  };
}

/**
 * Foreground-only own-ship position. Nothing is requested at launch: a persisted opt-in
 * resumes watching only if the OS still reports the permission granted.
 */
export function PositionProvider({ children }: { children: React.ReactNode }) {
  const { settings, savePositionEnabled } = useApp();
  const [state, setState] = useState<PositionState>({ kind: 'off' });

  useEffect(() => {
    if (!settings.positionEnabled) {
      setState({ kind: 'off' });
      return;
    }
    let cancelled = false;
    let sub: Location.LocationSubscription | undefined;
    let lastMs = -Infinity;
    (async () => {
      const perm = await Location.getForegroundPermissionsAsync();
      if (cancelled) return;
      if (!perm.granted) {
        setState({ kind: 'denied', canAskAgain: perm.canAskAgain });
        return;
      }
      setState({ kind: 'on', sample: null });
      const s = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
        (loc) => {
          const sample = toSample(loc);
          // Out-of-order or invalid samples never replace a newer fix.
          if (sample === null || loc.timestamp <= lastMs) return;
          lastMs = loc.timestamp;
          setState({ kind: 'on', sample });
        },
      );
      if (cancelled) s.remove();
      else sub = s;
    })().catch(() => {
      if (!cancelled) setState({ kind: 'denied', canAskAgain: false });
    });
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [settings.positionEnabled]);

  const value = useMemo<PositionValue>(
    () => ({
      state,
      fix: state.kind === 'on' ? (state.sample?.fix ?? null) : null,
      enable: async () => {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.granted) savePositionEnabled(true);
        else setState({ kind: 'denied', canAskAgain: perm.canAskAgain });
      },
      disable: () => savePositionEnabled(false),
    }),
    [state, savePositionEnabled],
  );
  return <PositionContext.Provider value={value}>{children}</PositionContext.Provider>;
}

export function usePosition(): PositionValue {
  const ctx = useContext(PositionContext);
  if (ctx === null) throw new Error('usePosition used outside PositionProvider');
  return ctx;
}

/** Re-renders every second so ages stay truthful between fixes. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function positionStatus(state: PositionState, now: number): PositionStatus {
  if (state.kind === 'off') return { kind: 'off' };
  if (state.kind === 'denied') return { kind: 'denied' };
  if (state.sample === null) return { kind: 'waiting' };
  return { kind: 'fix', ageMs: now - Date.parse(state.sample.fix.observedAt) };
}

/**
 * Appends every new fix to the active trip's track while the app is in the foreground.
 * Raw fixes at ~1 Hz (~29k rows per 8 h trip) are stored as recorded; the chart draws a
 * display-only subset (`src/trackDisplay.ts`).
 */
export function TrackRecorder() {
  const { lib, activeTrip } = useApp();
  const { state } = usePosition();
  const last = useRef<string | null>(null);
  const sample = state.kind === 'on' ? state.sample : null;
  useEffect(() => {
    if (activeTrip === undefined || sample === null || sample.fix.observedAt === last.current) return;
    last.current = sample.fix.observedAt;
    lib.tracks.append(activeTrip.id, {
      t: sample.fix.observedAt,
      lat: sample.fix.lat,
      lon: sample.fix.lon,
      accuracyM: sample.fix.accuracyM,
      speedMps: sample.speedMps,
      courseDeg: sample.courseDeg,
    });
  }, [lib, activeTrip, sample]);
  return null;
}

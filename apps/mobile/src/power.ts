/** Phone power states and a measured drain-window runtime range. Boat banks have no source. */

export type ChargeState = 'unknown' | 'unplugged' | 'charging' | 'full' | 'not charging';
/** No OS thermal API is wired in this build, so the app only ever passes 'unknown'. */
export type ThermalState = 'unknown' | 'nominal' | 'fair' | 'serious' | 'critical';

export interface PhonePower {
  /** 0..1, or null when the OS reports nothing (Expo's -1 sentinel included) */
  readonly level: number | null;
  readonly charge: ChargeState;
  readonly lowPower: boolean;
  readonly thermal: ThermalState;
}

/** Expo `BatteryState` numbering: UNKNOWN, UNPLUGGED, CHARGING, FULL, NOT_CHARGING. */
const CHARGE: readonly ChargeState[] = ['unknown', 'unplugged', 'charging', 'full', 'not charging'];

export const batteryFraction = (raw: number | null | undefined): number | null =>
  typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : null;

export const levelText = (level: number | null): string => level === null ? '—' : `${Math.round(level * 100)}%`;

export function phonePower(raw: { batteryLevel: number; batteryState: number; lowPowerMode: boolean }, thermal: ThermalState = 'unknown'): PhonePower {
  return { level: batteryFraction(raw.batteryLevel), charge: CHARGE[raw.batteryState] ?? 'unknown', lowPower: raw.lowPowerMode === true, thermal };
}

export interface PowerSample {
  readonly atMs: number;
  readonly level: number | null;
  readonly charge: ChargeState;
  readonly thermal: ThermalState;
  /** what the phone is doing (e.g. "position on"); a change restarts the window */
  readonly workload: string;
}

/** Most readings kept: 720 at one a minute is 12 hours, enough for any steady-load window. */
export const SAMPLE_LOG_MAX = 720;

/** A bounded, observable list of readings; the app-level sampler writes it, the Boat tab reads it. */
export function createSampleLog(max = SAMPLE_LOG_MAX) {
  let list: readonly PowerSample[] = [];
  const listeners = new Set<() => void>();
  return {
    push(sample: PowerSample): void {
      list = [...list.slice(-(max - 1)), sample];
      listeners.forEach((l) => l());
    },
    get: (): readonly PowerSample[] => list,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export const DRAIN_MIN_WINDOW_MS = 15 * 60_000;
/** Samples further apart than this (app suspended) break the window; the latest older than this is stale. */
export const SAMPLE_GAP_MS = 10 * 60_000;

export type RuntimeRange =
  | { readonly kind: 'range'; readonly lowMs: number; readonly highMs: number; readonly windowMs: number }
  | { readonly kind: 'unknown'; readonly reason: string };

/**
 * Runtime from the level drop over the current unbroken window. The OS level is quantized
 * (`quantum`: 1% Android, 5% on iOS), so the true drop is only known to ±quantum, which is
 * what makes this a range. The window restarts on any charge, thermal or workload change,
 * a level rise, a sampling gap, or an unknown level.
 */
export function runtimeRange(samples: readonly PowerSample[], nowMs: number, quantum = 0.01): RuntimeRange {
  const last = samples[samples.length - 1];
  if (last === undefined) return { kind: 'unknown', reason: 'no readings yet' };
  if (nowMs - last.atMs > SAMPLE_GAP_MS) return { kind: 'unknown', reason: 'readings stale' };
  if (last.level === null) return { kind: 'unknown', reason: 'OS reports no battery level' };
  if (last.charge !== 'unplugged') return { kind: 'unknown', reason: `phone ${last.charge === 'unknown' ? 'charge state unknown' : 'on external power'}` };
  let first = last;
  for (let i = samples.length - 2; i >= 0; i--) {
    const s = samples[i]!;
    if (s.level === null || s.level < first.level! || s.charge !== last.charge || s.thermal !== last.thermal ||
      s.workload !== last.workload || first.atMs - s.atMs > SAMPLE_GAP_MS) break;
    first = s;
  }
  const windowMs = last.atMs - first.atMs;
  if (windowMs < DRAIN_MIN_WINDOW_MS) return { kind: 'unknown', reason: `measuring: ${Math.floor(windowMs / 60_000)} of ${DRAIN_MIN_WINDOW_MS / 60_000} min unplugged at steady load` };
  const drop = first.level! - last.level;
  if (drop < 2 * quantum - 1e-9) return { kind: 'unknown', reason: 'drain too small to measure over this window' };
  return { kind: 'range', windowMs, lowMs: last.level * windowMs / (drop + quantum), highMs: last.level * windowMs / (drop - quantum) };
}

export const RESERVE_ON = 0.2;
/** Must rise this far before the reserve alert clears, so it cannot flap at the threshold. */
export const RESERVE_OFF = 0.25;

export function reserveAlert(wasOn: boolean, level: number | null): boolean {
  if (level === null) return wasOn;
  return wasOn ? level < RESERVE_OFF : level <= RESERVE_ON;
}

/** No transmitting monitor exists on this install; these never show a value. */
export const BOAT_BANKS = [
  { name: 'Trolling battery', state: 'unavailable', needs: 'a shunt battery monitor on the trolling bank that transmits over Bluetooth or NMEA 2000, plus an adapter for it in this app' },
  { name: 'House battery', state: 'unavailable', needs: 'a shunt battery monitor on the house bank that transmits over Bluetooth or NMEA 2000, plus an adapter for it in this app' },
  { name: 'Start battery', state: 'unavailable', needs: 'a voltage sense on the start bank reported by a transmitting monitor, plus an adapter for it in this app' },
] as const;

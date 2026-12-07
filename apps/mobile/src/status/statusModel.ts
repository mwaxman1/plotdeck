import type { BuildModePresentation } from '../buildmode';
import { batteryFraction, levelText, type ChargeState } from '../power';

/** Own-ship position as actually observed; never synthesized. */
export type PositionStatus =
  | { readonly kind: 'off' }
  | { readonly kind: 'denied' }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'fix'; readonly ageMs: number }
  /** the location service errored; `failure` names the class */
  | { readonly kind: 'failed'; readonly failure: string };

/** A fix older than this is shown as STALE rather than as a current position. */
export const POSITION_STALE_MS = 30_000;
/** Past this a fix no longer says where the boat is: shown as `unknown`, not an ever-growing STALE age. */
export const POSITION_EXPIRED_MS = 10 * 60_000;

export interface StatusInputs {
  /** Measured battery level in 0..1, or null when the OS reports nothing. */
  readonly batteryLevel: number | null;
  /** OS charge/low-power states and the app's reserve alert (with hysteresis, see power.ts) */
  readonly phone?: { readonly charge: ChargeState; readonly lowPower: boolean; readonly reserve: boolean };
  /** defaults to off: no location permission requested */
  readonly position?: PositionStatus;
  /** a position being published to a crew session; absent or null when not publishing */
  readonly sharing?: { readonly precision: string; readonly untilMs: number } | null;
  /** the microphone is open for an on-device command */
  readonly listening?: boolean;
  /** the active chart pack as the app last loaded it */
  readonly chart?: ChartStatus;
  /** cached marine alerts; null when nothing has ever been cached */
  readonly alerts?: { readonly active: number; readonly checkedAtMs: number } | null;
  /** conserving power while the reserve alert is on (F-PWR-02) */
  readonly conserve?: boolean;
  /** the status sheet's CONTROLS row; omitted rows are not shown */
  readonly density?: string;
  /** used for ages in the sheet; defaults to Date.now() */
  readonly nowMs?: number;
}

export type ChartStatus =
  | { readonly kind: 'none' }
  | { readonly kind: 'active'; readonly name: string; readonly editions: string }
  | { readonly kind: 'problem'; readonly text: string };

export function formatAge(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return `${Math.floor(s / 3600)}h`;
}

export function formatDuration(ms: number): string {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

export function effortLine(e: { readonly durationMs: number; readonly catchCount: number; readonly perHour: number | null }): string {
  return `${formatDuration(e.durationMs)} · ${e.catchCount} caught${e.perHour === null ? '' : ` · ${e.perHour.toFixed(1)}/h`}`;
}

function positionValue(p: PositionStatus): string {
  switch (p.kind) {
    case 'off':
      return '—';
    case 'denied':
      return 'denied';
    case 'waiting':
      return 'waiting';
    case 'failed':
      return `FAILED: ${p.failure}`;
    case 'fix':
      if (!(p.ageMs <= POSITION_EXPIRED_MS)) return 'unknown';
      return p.ageMs > POSITION_STALE_MS ? `STALE ${formatAge(p.ageMs)}` : formatAge(p.ageMs);
    default: {
      const unhandled: never = p;
      throw new Error(`unhandled position status: ${JSON.stringify(unhandled)}`);
    }
  }
}

export type StatusId =
  | 'build'
  | 'position'
  | 'motor'
  | 'prop'
  | 'sharing'
  | 'microphone'
  | 'power'
  | 'powerMode'
  | 'chart'
  | 'alerts'
  | 'network'
  | 'bluetooth'
  | 'density';

export interface StatusItem {
  readonly id: StatusId;
  /** compact label rendered on screen (fits two rows at 360dp; >= 12sp) */
  readonly shortLabel: string;
  /** displayed value */
  readonly value: string;
  /** full accessibility text: keeps the original long label and value verbatim */
  readonly spoken: string;
  /** the screen that owns this fact; the sheet row opens it */
  readonly home?: '/boat/motor' | '/crew' | '/chart/packs' | '/weather';
}

/**
 * Build chip value: the profile stays explicit on screen even though the long
 * status line is gone. Never a bare abbreviation like "SIM"/"LOCAL".
 */
function buildChipValue(mode: BuildModePresentation): string {
  switch (mode.variant) {
    case 'development':
      return 'DEV · LOCAL ONLY';
    case 'preview-sim':
      return 'PREVIEW-SIM';
    case 'preview-live':
      return 'LOCAL ONLY';
    default: {
      const unhandled: never = mode.variant;
      throw new Error(`unhandled build variant: ${JSON.stringify(unhandled)}`);
    }
  }
}

/**
 * Status values with no real source are shown as `—` or `unknown`, never fabricated:
 * - position: `—` until the user enables it; then the age of the last real fix.
 * - network / bluetooth: not observed (no netinfo/BT module in this build).
 * The spoken text for the build item is the full mode statement, so removing the
 * verbose on-screen status line loses nothing for screen readers.
 */
export function buildStatusItems(mode: BuildModePresentation, inputs: StatusInputs): readonly StatusItem[] {
  const phone = inputs.phone;
  const power = [levelText(batteryFraction(inputs.batteryLevel)), phone?.charge === 'charging' ? 'CHG' : null,
    phone?.lowPower === true ? 'SAVER' : null, phone?.reserve === true ? 'LOW' : null].filter((x) => x !== null).join(' ');
  const pos = positionValue(inputs.position ?? { kind: 'off' });
  const sharing = sharingValue(inputs.sharing ?? null);
  const mic = inputs.listening === true ? 'listening' : 'off';
  const chart = chartValue(inputs.chart ?? { kind: 'none' });
  const alerts = alertsValue(inputs.alerts ?? null, inputs.nowMs ?? Date.now());
  // Sheet order is the rail's priority order (docs/ux 03 §5).
  const items: StatusItem[] = [
    { id: 'build', shortLabel: 'BUILD', value: buildChipValue(mode), spoken: mode.statusLabel },
    { id: 'position', shortLabel: 'POS', value: pos, spoken: `POSITION AGE: ${pos}` },
    { id: 'motor', shortLabel: 'MOTOR', value: 'NONE/UNVERIFIED', spoken: 'MOTOR AUTHORITY: NONE/UNVERIFIED', home: '/boat/motor' },
    { id: 'prop', shortLabel: 'PROP STATE', value: 'UNKNOWN', spoken: 'PROP STATE: UNKNOWN', home: '/boat/motor' },
    { id: 'sharing', shortLabel: 'SHARING', value: sharing, spoken: `POSITION SHARING: ${sharing}`, home: '/crew' },
    { id: 'microphone', shortLabel: 'MIC', value: mic, spoken: `MICROPHONE: ${mic}` },
    { id: 'power', shortLabel: 'PHONE', value: power, spoken: `PHONE POWER: ${power}` },
    ...(inputs.conserve === true
      ? [{ id: 'powerMode' as const, shortLabel: 'POWER MODE', value: CONSERVING, spoken: `POWER MODE: ${CONSERVING}` }]
      : []),
    { id: 'chart', shortLabel: 'CHART', value: chart, spoken: `CHART PACK: ${chart}`, home: '/chart/packs' },
    { id: 'alerts', shortLabel: 'ALERTS', value: alerts, spoken: `MARINE ALERTS: ${alerts}`, home: '/weather' },
    { id: 'network', shortLabel: 'NET', value: 'unknown', spoken: 'NETWORK: unknown' },
    { id: 'bluetooth', shortLabel: 'BT', value: 'unknown', spoken: 'BLUETOOTH: unknown' },
  ];
  if (inputs.density !== undefined) items.push({ id: 'density', shortLabel: 'CONTROLS', value: inputs.density, spoken: `CONTROLS: ${inputs.density}` });
  return items;
}

/** What conserving changes, said once so the sheet and its test agree. */
export const CONSERVING = 'conserving · map animation off · crew position every 2 min';

function chartValue(chart: ChartStatus): string {
  switch (chart.kind) {
    case 'none':
      return 'no pack';
    case 'active':
      return `${chart.name} · editions ${chart.editions}`;
    case 'problem':
      return `problem: ${chart.text}`;
    default: {
      const unhandled: never = chart;
      throw new Error(`unhandled chart status: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** No cached data is not an all-clear, and no alert response is never said to be one. */
function alertsValue(alerts: StatusInputs['alerts'], nowMs: number): string {
  if (alerts === null || alerts === undefined) return 'no alert data cached';
  return `${alerts.active} active · checked ${formatAge(nowMs - alerts.checkedAtMs)} ago`;
}

function sharingValue(sharing: StatusInputs['sharing']): string {
  if (sharing === null || sharing === undefined) return 'not publishing';
  const until = new Date(sharing.untilMs);
  const hhmm = `${String(until.getHours()).padStart(2, '0')}:${String(until.getMinutes()).padStart(2, '0')}`;
  return `position · ${sharing.precision} · until ${hhmm}`;
}

/**
 * The rail's fourth slot (docs/ux 03 §5): the single highest-priority degraded item, with a
 * count when more than one is active, or null when nothing is. Order, highest first:
 * SHARING, LISTENING, PHONE LOW, CHART PROBLEM, ALERT. Network and Bluetooth have no source
 * in this build and never escalate; the slot never shows an item it cannot observe.
 */
export function escalation(inputs: StatusInputs): string | null {
  const active = [
    inputs.sharing !== null && inputs.sharing !== undefined ? 'SHARING' : null,
    inputs.listening === true ? 'LISTENING' : null,
    inputs.phone?.reserve === true ? 'PHONE LOW' : null,
    inputs.chart?.kind === 'problem' ? 'CHART PROBLEM' : null,
    inputs.alerts !== null && inputs.alerts !== undefined && inputs.alerts.active > 0 ? 'ALERT' : null,
  ].filter((x): x is string => x !== null);
  const first = active[0];
  if (first === undefined) return null;
  return active.length === 1 ? first : `${first} +${active.length - 1}`;
}

/** The always-visible rail keeps three safety/context facts; all six remain one tap away. */
export function compactStatus(mode: BuildModePresentation, inputs: StatusInputs): {
  readonly build: string;
  readonly position: string;
  readonly motor: string;
  /** the escalation slot, null when nothing is degraded */
  readonly escalation: string | null;
  readonly spoken: string;
} {
  const items = buildStatusItems(mode, inputs);
  const position = items.find((item) => item.id === 'position');
  return {
    build: mode.variant === 'preview-sim' ? 'SIMULATED' : mode.variant === 'development' ? 'DEV · LOCAL' : 'LOCAL ONLY',
    position: position?.value ?? '—',
    motor: 'NO CONTROL',
    escalation: escalation(inputs),
    spoken: `Status details. ${escalation(inputs) === null ? '' : `${escalation(inputs)}. `}${items.map((item) => item.spoken).join('. ')}`,
  };
}

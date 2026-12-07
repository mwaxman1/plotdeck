/**
 * The only capability status words (docs/build/09 §1). Do not map one to another
 * automatically; each row's word must match its dated docs/test-results/ evidence.
 */
export const CAPABILITY_STATUSES = [
  'NOT BUILT',
  'IMPLEMENTED / FIXTURE-TESTED',
  'NATIVE BUILD PASSED',
  'DEVICE-TESTED',
  'PHYSICALLY QUALIFIED',
  'UNSUPPORTED',
] as const;

export type CapabilityStatus = (typeof CAPABILITY_STATUSES)[number];

export function isCapabilityStatus(value: unknown): value is CapabilityStatus {
  return (CAPABILITY_STATUSES as readonly unknown[]).includes(value);
}

export function parseCapabilityStatus(raw: string): CapabilityStatus {
  if (!isCapabilityStatus(raw)) throw new Error(`"${raw}" is not a capability status`);
  return raw;
}

export interface CapabilityBadge {
  readonly color: 'secondary' | 'warning' | 'accent' | 'error';
  readonly weight: 'regular' | 'medium';
}

/** Anything short of a device result is a caution color; a word is always shown, never color alone. */
export function capabilityBadge(status: CapabilityStatus): CapabilityBadge {
  switch (status) {
    case 'NOT BUILT':
      return { color: 'secondary', weight: 'regular' };
    case 'IMPLEMENTED / FIXTURE-TESTED':
    case 'NATIVE BUILD PASSED':
      return { color: 'warning', weight: 'medium' };
    case 'DEVICE-TESTED':
    case 'PHYSICALLY QUALIFIED':
      return { color: 'accent', weight: 'medium' };
    case 'UNSUPPORTED':
      return { color: 'error', weight: 'medium' };
  }
}

/**
 * Link state (docs/build/07 §5, decision D9): whether the capability is linked right now.
 * A second, independent column beside maturity; never merged with it (rule R12). In this
 * build nothing holds a live link, so no row is `available`.
 */
export const LINK_STATES = ['available', 'not connected', 'unsupported', 'untested'] as const;
export type LinkState = (typeof LINK_STATES)[number];

export interface CapabilityRow {
  readonly label: string;
  readonly status: CapabilityStatus;
  readonly link: LinkState;
}

/** Boat → Garmin. Evidence: wp11-garmin-files.md, wp11-roundtrip-comparator.md; no UHD2 test has run. */
export const GARMIN_CAPABILITIES: readonly CapabilityRow[] = [
  { label: 'Direct Wi-Fi discovery', status: 'IMPLEMENTED / FIXTURE-TESTED', link: 'not connected' },
  { label: 'GPX file creation/import', status: 'IMPLEMENTED / FIXTURE-TESTED', link: 'not connected' },
  { label: 'Plotter round-trip comparator', status: 'IMPLEMENTED / FIXTURE-TESTED', link: 'not connected' },
  { label: 'Live instruments', status: 'IMPLEMENTED / FIXTURE-TESTED', link: 'not connected' },
  { label: 'Recorded sonar replay', status: 'IMPLEMENTED / FIXTURE-TESTED', link: 'not connected' },
  { label: 'Live sonar / side-scan', status: 'NOT BUILT', link: 'not connected' },
  { label: 'Plotter control', status: 'UNSUPPORTED', link: 'unsupported' },
];

/** Boat → Motor. Evidence: wp02-03-native-diagnostic-first-pass.md (EAS a15f90f0); no S22/motor session has run. */
export const MOTOR_CAPABILITIES: readonly CapabilityRow[] = [
  { label: 'Motor command transport', status: 'NOT BUILT', link: 'not connected' },
  { label: 'Android read-only diagnostic', status: 'NATIVE BUILD PASSED', link: 'not connected' },
  { label: 'Captured button-identity replay', status: 'IMPLEMENTED / FIXTURE-TESTED', link: 'not connected' },
  // Slice 20: Swift compile and iPhone run are NOT RUN (wp-iphone-capability-2026-09-28.md).
  { label: 'iPhone capability inspector', status: 'IMPLEMENTED / FIXTURE-TESTED', link: 'not connected' },
];

/**
 * An iPhone inspector outcome is a single observation, not a maturity level. Only `unsupported`
 * has a 09 §1 word; every other outcome is shown as its own text, never promoted to one.
 */
export function iphoneOutcomeStatus(outcome: string): CapabilityStatus | null {
  return outcome === 'unsupported' ? 'UNSUPPORTED' : null;
}

/** D0 feature maturity is separate from each run's observation. */
export const GARMIN_DISCOVERY_TIERS = [
  { key: 'association', label: '1 · Wi-Fi association', status: 'IMPLEMENTED / FIXTURE-TESTED', link: 'not connected' },
  { key: 'reachability', label: '2 · Plotter service response', status: 'IMPLEMENTED / FIXTURE-TESTED', link: 'not connected' },
  { key: 'data', label: '3 · Instrument/user data decoded', status: 'NOT BUILT', link: 'not connected' },
  { key: 'sonar', label: '4 · Live sonar decoded', status: 'NOT BUILT', link: 'not connected' },
] as const satisfies readonly (CapabilityRow & { key: string })[];

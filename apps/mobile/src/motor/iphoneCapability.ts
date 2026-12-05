/**
 * Slice 20: typed iPhone capability inspection results. Each check is independent and carries
 * the native timestamp and API evidence. Framework presence is never a motor transport.
 */
export const IPHONE_OUTCOMES = [
  'available',
  'not-determined',
  'permission-denied',
  'unavailable',
  'unsupported',
  'unexpected',
] as const;
export type IphoneOutcome = (typeof IPHONE_OUTCOMES)[number];

export interface IphoneCheck {
  readonly outcome: IphoneOutcome;
  /** ISO 8601 time of the native read, or null when nothing ran. */
  readonly at: string | null;
  readonly evidence: string;
}

export const IPHONE_CHECKS = [
  { key: 'coreBluetooth', label: 'Core Bluetooth permission' },
  { key: 'externalAccessory', label: 'External Accessory framework' },
  { key: 'classicSpp', label: 'Classic SPP (RFCOMM) for this app' },
] as const;
export type IphoneCheckKey = (typeof IPHONE_CHECKS)[number]['key'];
export type IphoneCapability = Readonly<Record<IphoneCheckKey, IphoneCheck>>;

/** One outcome for all three checks: no native module (`unavailable`) or a native throw (`unexpected`). */
export function uniformCapability(outcome: 'unavailable' | 'unexpected', evidence: string, at: string | null = null): IphoneCapability {
  const check: IphoneCheck = { outcome, at, evidence };
  return { coreBluetooth: check, externalAccessory: check, classicSpp: check };
}

function parseCheck(raw: unknown): IphoneCheck {
  const value = (raw ?? {}) as Record<string, unknown>;
  const { outcome, at, evidence } = value;
  if (
    !(IPHONE_OUTCOMES as readonly unknown[]).includes(outcome) ||
    typeof at !== 'string' ||
    Number.isNaN(Date.parse(at)) ||
    typeof evidence !== 'string'
  ) {
    return { outcome: 'unexpected', at: typeof at === 'string' ? at : null, evidence: `Malformed native result: ${JSON.stringify(raw) ?? 'undefined'}` };
  }
  return { outcome: outcome as IphoneOutcome, at, evidence };
}

/** Validates the native payload; any malformed check becomes `unexpected`, never a pass. */
export function parseIphoneCapability(raw: unknown): IphoneCapability {
  const value = (raw ?? {}) as Record<string, unknown>;
  const spp = parseCheck(value['classicSpp']);
  return {
    coreBluetooth: parseCheck(value['coreBluetooth']),
    externalAccessory: parseCheck(value['externalAccessory']),
    // Classic SPP has no honest `available` outcome on iOS; one is unexpected, never a pass.
    classicSpp: spp.outcome === 'available' ? { ...spp, outcome: 'unexpected', evidence: `Native reported available: ${spp.evidence}` } : spp,
  };
}

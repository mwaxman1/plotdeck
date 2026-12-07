import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CAPABILITY_STATUSES,
  GARMIN_CAPABILITIES,
  MOTOR_CAPABILITIES,
  capabilityBadge,
  isCapabilityStatus,
  parseCapabilityStatus,
  type CapabilityStatus,
} from '../src/status/capability';
import { PALETTES } from '../src/theme/palette';

const SIX = [
  'NOT BUILT',
  'IMPLEMENTED / FIXTURE-TESTED',
  'NATIVE BUILD PASSED',
  'DEVICE-TESTED',
  'PHYSICALLY QUALIFIED',
  'UNSUPPORTED',
];

// Strings screens used before the 09 §1 vocabulary, plus near-misses.
const ROGUE = [
  'NOT TESTED',
  'UNTESTED',
  'LOCAL ONLY',
  'NOT CONNECTED',
  'UNPROVEN',
  'NOT AVAILABLE',
  'not built',
  'NOT BUILT ',
  'IMPLEMENTED',
  'FIXTURE-TESTED',
  'PASS',
  '',
];

describe('capability status vocabulary (09 §1)', () => {
  it('is exactly the six official words', () => {
    expect([...CAPABILITY_STATUSES]).toEqual(SIX);
  });

  it('accepts each official word', () => {
    for (const word of SIX) {
      expect(isCapabilityStatus(word)).toBe(true);
      expect(parseCapabilityStatus(word)).toBe(word);
    }
  });

  it('rejects the rogue strings and anything else', () => {
    for (const word of ROGUE) {
      expect(isCapabilityStatus(word)).toBe(false);
      expect(() => parseCapabilityStatus(word)).toThrow(/not a capability status/);
    }
    for (const value of [null, undefined, 0, {}, ['NOT BUILT']]) {
      expect(isCapabilityStatus(value)).toBe(false);
    }
  });

  it('rejects rogue words at compile time', () => {
    // @ts-expect-error NOT TESTED is not a capability status
    const a: CapabilityStatus = 'NOT TESTED';
    // @ts-expect-error UNTESTED is not a capability status
    const b: CapabilityStatus = 'UNTESTED';
    // @ts-expect-error LOCAL ONLY is not a capability status
    const c: CapabilityStatus = 'LOCAL ONLY';
    expect([a, b, c].some(isCapabilityStatus)).toBe(false);
  });

  it('gives every word a real palette color and a weight', () => {
    for (const word of CAPABILITY_STATUSES) {
      const badge = capabilityBadge(word);
      for (const palette of Object.values(PALETTES)) {
        expect(palette[badge.color]).toMatch(/^#[0-9A-F]{6}$/);
      }
      expect(['regular', 'medium']).toContain(badge.weight);
    }
    expect(capabilityBadge('UNSUPPORTED').color).toBe('error');
    expect(capabilityBadge('NOT BUILT').color).toBe('secondary');
  });
});

describe('screen capability tables', () => {
  it('use only official words', () => {
    for (const row of [...GARMIN_CAPABILITIES, ...MOTOR_CAPABILITIES]) {
      expect(isCapabilityStatus(row.status), `${row.label}: ${row.status}`).toBe(true);
    }
  });

  it('never claim a device or physical result (none has been run)', () => {
    for (const row of [...GARMIN_CAPABILITIES, ...MOTOR_CAPABILITIES]) {
      expect(['DEVICE-TESTED', 'PHYSICALLY QUALIFIED']).not.toContain(row.status);
    }
  });

  it('keep motor command transport NOT BUILT and Garmin discovery fixture-tested', () => {
    expect(MOTOR_CAPABILITIES.find((r) => r.label === 'Motor command transport')?.status).toBe('NOT BUILT');
    expect(GARMIN_CAPABILITIES.find((r) => r.label === 'Direct Wi-Fi discovery')?.status).toBe('IMPLEMENTED / FIXTURE-TESTED');
  });

  it('are what the Garmin and motor screens render; no hardcoded status values remain', () => {
    for (const [file, table] of [
      ['app/boat/garmin.tsx', 'GARMIN_CAPABILITIES'],
      ['app/boat/motor.tsx', 'MOTOR_CAPABILITIES'],
    ] as const) {
      const source = readFileSync(join(__dirname, '..', file), 'utf8');
      expect(source).toContain(`${table}.map`);
      for (const word of ['NOT TESTED', 'UNTESTED', 'LOCAL ONLY', 'NOT CONNECTED', 'UNPROVEN', 'NOT AVAILABLE']) {
        expect(source, `${file} still shows ${word}`).not.toContain(`"${word}"`);
      }
    }
  });
});

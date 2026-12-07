import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as motor from '../src/motor/motorState';

interface ReportTap {
  control: string;
  expectedCode: string | null;
  status: string;
  events: { kind: string; code: string }[];
}

function readResult(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(__dirname, '../../../docs/test-results', file), 'utf8')) as Record<string, unknown>;
}

/**
 * Negative actuator test: this module is the ONLY motor surface in WP-01. If an actuator
 * interface is ever exposed here (sendCommand, pair, arm, socket...), the export-surface
 * equality below fails the build.
 */
const EXPECTED_EXPORTS = [
  'MOTOR_AUTHORITY',
  'PROP_STATE',
  'MOTOR_TRANSPORT_STATUS',
  'VERIFIED_BUTTON_IDENTITIES',
  'VERIFIED_IDENTITIES_NOTE',
  'REPLAY_RUNS',
  'MOTOR_STOP_NOTE',
  'DISABLED_MOTOR_CONTROLS',
];

describe('motor surface is read-only by construction', () => {
  it('exports exactly the expected data-only allowlist', () => {
    expect(Object.keys(motor).sort()).toEqual(EXPECTED_EXPORTS.sort());
  });

  it('exposes no callable value anywhere', () => {
    for (const value of Object.values(motor)) {
      expect(typeof value === 'string' || Array.isArray(value)).toBe(true);
    }
  });

  it('export names contain no actuator verbs', () => {
    for (const name of Object.keys(motor)) {
      for (const banned of ['send', 'write', 'command', 'connect', 'pair', 'arm', 'socket', 'encode']) {
        expect(name).not.toMatch(new RegExp(banned, 'i'));
      }
    }
  });

  it('motor state never claims authority, connection or a stop', () => {
    expect(motor.MOTOR_AUTHORITY).toBe('NONE/UNVERIFIED');
    expect(motor.PROP_STATE).toBe('UNKNOWN');
    const text = JSON.stringify(motor).toLowerCase();
    for (const banned of ['"connected"', '"stopped"', 'prop: on', 'prop: off', 'motor ready']) {
      expect(text).not.toContain(banned);
    }
  });

  it('button identities equal the audited WP-00 profile, and that profile has no live sender', () => {
    const profile = readResult('protocol-profile.json');
    expect(profile['movementEnabled']).toBe(false);
    expect(profile['supportedLiveCommands']).toEqual([]);
    const codes = profile['buttonCodes'] as Record<string, string>;
    expect(motor.VERIFIED_BUTTON_IDENTITIES).toEqual(
      Object.entries(codes).map(([code, label]) => ({ code, label })),
    );
    expect(motor.VERIFIED_BUTTON_IDENTITIES).toHaveLength(8);
  });

  it('replayed map/verify runs equal the PASSing WP-00 verification report, tap for tap', () => {
    const report = readResult('verification-report.json');
    expect(report['result']).toBe('PASS');
    const runs = report['runs'] as Record<string, { taps: Record<string, ReportTap[]> }>;
    const replay = (run: string) =>
      (runs[run]?.taps[`${run}.btsnoop`] ?? []).map((tap) => ({
          label: tap.control,
          expectedCode: tap.expectedCode,
          observedCodes: tap.events.filter((e) => e.kind === 'mapped').map((e) => e.code),
          status: tap.status,
        }));
    expect(motor.REPLAY_RUNS.map((run) => run.taps)).toEqual([replay('map'), replay('verify')]);
    expect(motor.REPLAY_RUNS[0]?.taps).toHaveLength(9); // 8 identities + the null control tap
    expect(motor.REPLAY_RUNS[1]?.taps).toHaveLength(8);
  });

  it('replay carries no raw frame bytes into the app', () => {
    const text = JSON.stringify(motor);
    expect(text).not.toMatch(/payload|dbff|5001080/i);
  });

  it('every disabled control carries an adjacent plain-text reason', () => {
    expect(motor.DISABLED_MOTOR_CONTROLS.length).toBeGreaterThan(0);
    for (const control of motor.DISABLED_MOTOR_CONTROLS) {
      expect(control.reason.length).toBeGreaterThan(10);
      expect(control.reason.toLowerCase()).not.toContain('coming soon');
    }
  });
});

describe('slice 19 decode-only modules stay read-only', () => {
  const src = (file: string) => readFileSync(join(__dirname, '../src/motor', file), 'utf8');

  it('frames.ts and observations.ts export exactly a decoder and an observer', async () => {
    expect(Object.keys(await import('../src/motor/frames')).sort()).toEqual(['FrameDecodeError', 'FrameDecoder', 'RECEIVED_FRAME_SHAPES']);
    expect(Object.keys(await import('../src/motor/observations')).sort()).toEqual(['DiagnosticSession']);
  });

  it('neither module can encode, write, send, pair or name a button identity', () => {
    for (const file of ['frames.ts', 'observations.ts']) {
      const text = src(file);
      expect(text).not.toMatch(/\.write\s*\(|OutputStream|send[A-Z(]|encode\w*\s*\(|createBond|pair\(|connect\(/);
      // The eight audited identities are replay data in motorState.ts only, never decoder input or output.
      expect(text).not.toMatch(/0x(11|22|33|44|55|69|99|bb)\b/i);
    }
  });

  it('the decoder does not accept the phone-sent button frame type', async () => {
    const { RECEIVED_FRAME_SHAPES } = await import('../src/motor/frames');
    expect(RECEIVED_FRAME_SHAPES[0x01]).toBeUndefined();
  });
});

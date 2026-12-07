import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseSignalK } from '../src/instruments/signalK';
import { INSTRUMENT_SOURCES } from '../src/instruments/sources';
import { GARMIN_CAPABILITIES, GARMIN_DISCOVERY_TIERS } from '../src/status/capability';

const delta = {
  self: 'vessels.self',
  vessels: { 'vessels.self': { updates: [{ values: [
    { path: 'navigation.position', value: { latitude: 12, longitude: 34 }, timestamp: '2026-09-29T00:00:00Z' },
    { path: 'navigation.speedOverGround', value: 2.5 },
    { path: 'environment.depth.belowTransducer', value: 3 },
    { path: 'environment.water.temperature', value: 290 },
    { path: 'unknown.path', value: 7 },
    { path: 'navigation.courseOverGroundTrue', value: 'bad' },
  ] }] } },
};

describe('offline Signal K-shaped parser', () => {
  it('returns typed values with explicit units and independent timestamps', () => {
    const result = parseSignalK(JSON.stringify(delta));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.observations.slice(0, 4)).toEqual([
      { kind: 'recognized', path: 'navigation.position', at: '2026-09-29T00:00:00Z',
        value: { kind: 'position', latitude: 12, longitude: 34, unit: 'degrees' } },
      { kind: 'recognized', path: 'navigation.speedOverGround', at: null, value: { kind: 'scalar', value: 2.5, unit: 'm/s' } },
      { kind: 'recognized', path: 'environment.depth.belowTransducer', at: null, value: { kind: 'scalar', value: 3, unit: 'm' } },
      { kind: 'recognized', path: 'environment.water.temperature', at: null, value: { kind: 'scalar', value: 290, unit: 'K' } },
    ]);
  });
  it('accepts the self vessel key with or without the vessels prefix', () => {
    const keyed = { ...delta, vessels: { self: delta.vessels['vessels.self'] } };
    expect(parseSignalK(JSON.stringify(keyed)).ok).toBe(true);
  });
  it('keeps unknown paths unrecognized and bad known values unparseable, never zero', () => {
    const result = parseSignalK(JSON.stringify(delta));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.observations[4]).toEqual({ kind: 'unrecognized', path: 'unknown.path', at: null });
    expect(result.observations[5]).toEqual({ kind: 'unparseable', path: 'navigation.courseOverGroundTrue', at: null, reason: 'invalid number' });
  });
  it('rejects malformed documents without observations', () => {
    expect(parseSignalK('{')).toEqual({ ok: false, reason: 'malformed-json' });
    expect(parseSignalK('{}')).toEqual({ ok: false, reason: 'bad-document' });
  });
  it('has no network primitive or host literal in the pure parser', () => {
    const source = readFileSync(join(__dirname, '../src/instruments/signalK.ts'), 'utf8');
    expect(source).not.toMatch(/fetch\s*\(|XMLHttpRequest|WebSocket|https?:\/\/|\b(?:\d{1,3}\.){3}\d{1,3}\b|\b(?:host|port)\s*[:=]\s*['"]/i);
  });
  it('keeps fixture maturity separate from live discovery tiers', () => {
    expect(GARMIN_CAPABILITIES.find(row => row.label === 'Live instruments')?.status).toBe('IMPLEMENTED / FIXTURE-TESTED');
    expect(GARMIN_CAPABILITIES.find(row => row.label === 'Recorded sonar replay')?.status).toBe('IMPLEMENTED / FIXTURE-TESTED');
    expect(GARMIN_DISCOVERY_TIERS.find(row => row.key === 'data')?.status).toBe('NOT BUILT');
    expect(GARMIN_DISCOVERY_TIERS.find(row => row.key === 'sonar')?.status).toBe('NOT BUILT');
    expect(GARMIN_CAPABILITIES.find(row => row.label === 'Live sonar / side-scan')?.status).toBe('NOT BUILT');
    expect(GARMIN_CAPABILITIES.find(row => row.label === 'Plotter control')?.status).toBe('UNSUPPORTED');
  });
  it('declares all source adapters unimplemented with no observation time', () => {
    expect(INSTRUMENT_SOURCES.every(source => source.status === 'NOT BUILT' && source.at === null)).toBe(true);
  });
});

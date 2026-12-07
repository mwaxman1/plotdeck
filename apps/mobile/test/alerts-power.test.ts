import { describe, expect, it } from 'vitest';
import { alertSummary, carryDroppedAlerts, ALERT_ENDED_VISIBLE_MS } from '../src/weather/alerts';
import { alertsSection, parseActiveAlerts } from '../src/weather/nws';
import { SECTION_KEYS, mergeSnapshot, type CoastalSnapshot } from '../src/weather/coastal';
import { presentBuildMode } from '../src/buildmode';
import { buildStatusItems } from '../src/status/statusModel';
import {
  BOAT_BANKS, RESERVE_OFF, RESERVE_ON, batteryFraction, levelText, phonePower, reserveAlert, runtimeRange, type PowerSample,
} from '../src/power';

const T = '2026-09-28T15:00:00.000Z';
const now = Date.parse(T);
const alert = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, properties: { headline: `Alert ${id}`, severity: 'Minor', messageType: 'Alert', sent: '2026-09-28T12:00:00Z', expires: '2026-09-28T20:00:00Z', ...extra } });
const section = (features: unknown[], at = T) => alertsSection({ features }, 'u', at);
const states = (s: ReturnType<typeof alertSummary>) => Object.fromEntries(s.entries.map((e) => [e.alert.id, e.state]));

describe('alert lifecycle', () => {
  it('a Cancel message marks the alert it references canceled, not active', () => {
    const s = alertSummary(section([alert('a'), alert('c', { messageType: 'Cancel', references: [{ identifier: 'a', '@id': 'https://api.weather.gov/alerts/a' }] })]), now);
    expect(states(s)).toEqual({ a: 'canceled', c: 'canceled' });
    expect(s.text).toContain('not an all-clear');
  });
  it('an alert past its expires clock shows as expired, not active', () => {
    const s = alertSummary(section([alert('a', { expires: '2026-09-28T14:00:00Z' })]), now);
    expect(states(s)).toEqual({ a: 'expired' });
  });
  it('an alert missing from the next response stays visible as "no longer returned" until its expiry', () => {
    const first = section([alert('a')]);
    const later = '2026-09-28T16:00:00.000Z';
    const next = carryDroppedAlerts(first, section([], later), later);
    const s = alertSummary(next, Date.parse(later));
    expect(s.kind).toBe('alerts');
    expect(states(s)).toEqual({ a: 'no longer returned' });
  });
  it('a dropped alert shows expired after its expiry, then leaves after the visibility window', () => {
    const first = section([alert('a')]);
    const at = (iso: string) => carryDroppedAlerts(first, section([], iso), iso);
    const afterExpiry = '2026-09-28T21:00:00.000Z';
    expect(states(alertSummary(at(afterExpiry), Date.parse(afterExpiry)))).toEqual({ a: 'expired' });
    const gone = new Date(Date.parse('2026-09-28T20:00:00Z') + ALERT_ENDED_VISIBLE_MS + 1).toISOString();
    expect(alertSummary(at(gone), Date.parse(gone)).kind).toBe('none returned');
  });
  it('a dropped alert with no expiry is carried only for the window after it was dropped', () => {
    const first = section([alert('a', { expires: null })]);
    const t1 = '2026-09-28T16:00:00.000Z';
    const dropped = carryDroppedAlerts(first, section([], t1), t1);
    const t2 = new Date(Date.parse(t1) + ALERT_ENDED_VISIBLE_MS + 1).toISOString();
    expect(alertSummary(carryDroppedAlerts(dropped, section([], t2), t2), Date.parse(t2)).kind).toBe('none returned');
    const t3 = new Date(Date.parse(t1) + 60_000).toISOString();
    expect(states(alertSummary(carryDroppedAlerts(dropped, section([], t3), t3), Date.parse(t3)))).toEqual({ a: 'no longer returned' });
  });
  it('a refresh (mergeSnapshot) carries a dropped alert instead of replacing it away', () => {
    const snap = (alerts: ReturnType<typeof section>, retrievedAt: string) => ({
      ...Object.fromEntries(SECTION_KEYS.map((k) => [k, { ok: false, reason: 'x', attemptedAt: retrievedAt, source: null }])), alerts, retrievedAt,
    }) as unknown as CoastalSnapshot;
    const later = '2026-09-28T16:00:00.000Z';
    const merged = mergeSnapshot(snap(section([alert('a')]), T), snap(section([], later), later));
    expect(states(alertSummary(merged.alerts, Date.parse(later)))).toEqual({ a: 'no longer returned' });
  });
  it('empty response is NO ALERTS RETURNED, never all-clear', () => {
    const s = alertSummary(section([]), now);
    expect(s.kind).toBe('none returned');
    expect(s.text).toMatch(/^NO ALERTS RETURNED/);
    expect(s.text).toContain('not an all-clear');
  });
  it('a stale response keeps its alerts visible with their states', () => {
    const s = alertSummary(section([alert('a')]), now + 31 * 60_000);
    expect(s.kind).toBe('stale');
    expect(states(s)).toEqual({ a: 'active' });
  });
  it('each alert carries provider, issue and expire clocks', () => {
    const [a] = parseActiveAlerts({ features: [alert('a')] });
    expect(a).toMatchObject({ provider: 'NWS', issuedAt: '2026-09-28T12:00:00.000Z', expiresAt: '2026-09-28T20:00:00.000Z' });
  });
});

describe('phone battery states', () => {
  it('OS -1 / NaN / out-of-range level is unknown, never 0', () => {
    for (const raw of [-1, NaN, 1.5, null]) {
      expect(batteryFraction(raw)).toBeNull();
      expect(levelText(batteryFraction(raw))).toBe('—');
    }
    expect(levelText(batteryFraction(0))).toBe('0%');
  });
  it('maps charge states and surfaces low-power mode', () => {
    expect(phonePower({ batteryLevel: 0.5, batteryState: 2, lowPowerMode: true })).toEqual({ level: 0.5, charge: 'charging', lowPower: true, thermal: 'unknown' });
    expect(phonePower({ batteryLevel: -1, batteryState: 0, lowPowerMode: false }).charge).toBe('unknown');
    expect(phonePower({ batteryLevel: 0.5, batteryState: 99, lowPowerMode: false }).charge).toBe('unknown');
  });
});

const MIN = 60_000;
const base = { charge: 'unplugged', thermal: 'unknown', workload: 'position off' } as const;
/** One sample a minute from `levels`, the last one at `now`. */
const run = (levels: readonly (number | null)[], patch: (i: number) => Partial<PowerSample> = () => ({})): PowerSample[] =>
  levels.map((level, i) => ({ ...base, atMs: now - (levels.length - 1 - i) * MIN, level, ...patch(i) }));
const linear = (from: number, to: number, n: number) => Array.from({ length: n }, (_, i) => Math.round((from + (to - from) * i / (n - 1)) * 100) / 100);

describe('status rail phone power', () => {
  const value = (batteryLevel: number | null, phone?: Parameters<typeof buildStatusItems>[1]['phone']) =>
    buildStatusItems(presentBuildMode('preview-live'), { batteryLevel, ...(phone === undefined ? {} : { phone }) }).find((i) => i.id === 'power')?.value;
  it('shows charging, power saver and reserve alongside the level; unknown level stays —', () => {
    expect(value(0.18, { charge: 'charging', lowPower: true, reserve: true })).toBe('18% CHG SAVER LOW');
    expect(value(-1, { charge: 'unplugged', lowPower: false, reserve: false })).toBe('—');
  });
});

describe('drain-window runtime range', () => {
  it('a measured drain gives a range bracketing the point estimate', () => {
    const r = runtimeRange(run(linear(0.8, 0.7, 61)), now);
    expect(r.kind).toBe('range');
    if (r.kind !== 'range') return;
    // 10% per hour at 70% → 7 h point; ±1% quantization → 70/11 h .. 70/9 h
    expect(r.lowMs).toBeCloseTo(0.7 / 0.11 * 3_600_000, -3);
    expect(r.highMs).toBeCloseTo(0.7 / 0.09 * 3_600_000, -3);
    expect(r.lowMs).toBeLessThan(r.highMs);
  });
  it('zero and near-zero drain gives no estimate (no infinity)', () => {
    expect(runtimeRange(run(linear(0.8, 0.8, 61)), now)).toMatchObject({ kind: 'unknown', reason: expect.stringContaining('too small') });
    expect(runtimeRange(run(linear(0.8, 0.79, 61)), now).kind).toBe('unknown');
  });
  it('an OS-unknown latest level gives no estimate', () => {
    expect(runtimeRange(run([...linear(0.8, 0.7, 60), null]), now).kind).toBe('unknown');
  });
  it('a window shorter than the minimum is still measuring', () => {
    expect(runtimeRange(run(linear(0.8, 0.7, 10)), now)).toMatchObject({ kind: 'unknown', reason: expect.stringContaining('measuring') });
  });
  it('charging gives no estimate, and a charge transition restarts the window', () => {
    expect(runtimeRange(run(linear(0.7, 0.8, 61), () => ({ charge: 'charging' })), now).kind).toBe('unknown');
    // plugged in but still draining under load: external power makes the drain unrepresentative
    expect(runtimeRange(run(linear(0.8, 0.7, 61), () => ({ charge: 'not charging' })), now)).toMatchObject({ kind: 'unknown', reason: expect.stringContaining('external power') });
    // drained for an hour, charged briefly, unplugged 5 minutes ago: the old hour no longer counts
    const s = run(linear(0.9, 0.7, 61), (i) => (i === 55 ? { charge: 'charging' } : {}));
    expect(runtimeRange(s, now)).toMatchObject({ kind: 'unknown', reason: expect.stringContaining('measuring') });
  });
  it('a level rise inside the window (unseen charge) restarts it', () => {
    const levels = linear(0.9, 0.7, 61);
    levels[55] = 0.95;
    expect(runtimeRange(run(levels), now).kind).toBe('unknown');
  });
  it('a thermal change restarts the window', () => {
    const s = run(linear(0.9, 0.7, 61), (i) => ({ thermal: i >= 55 ? 'serious' : 'nominal' }));
    expect(runtimeRange(s, now).kind).toBe('unknown');
  });
  it('a workload change restarts the window', () => {
    const s = run(linear(0.9, 0.7, 61), (i) => ({ workload: i >= 55 ? 'position on' : 'position off' }));
    expect(runtimeRange(s, now).kind).toBe('unknown');
  });
  it('a gap in sampling (app suspended) restarts the window', () => {
    const s = run(linear(0.9, 0.7, 61)).filter((_, i) => i < 30 || i > 50);
    expect(runtimeRange(s, now).kind).toBe('unknown');
  });
  it('stale samples give no estimate', () => {
    expect(runtimeRange(run(linear(0.8, 0.7, 61)), now + 11 * MIN)).toMatchObject({ kind: 'unknown', reason: expect.stringContaining('stale') });
  });
});

describe('reserve alert hysteresis', () => {
  it('turns on at the threshold and does not flap until clearly above it', () => {
    const levels = [0.21, 0.2, 0.21, 0.2, 0.22, 0.24, RESERVE_OFF, 0.24];
    let on = false;
    const trace = levels.map((l) => (on = reserveAlert(on, l)));
    expect(trace).toEqual([false, true, true, true, true, true, false, false]);
    expect(RESERVE_OFF).toBeGreaterThan(RESERVE_ON);
  });
  it('an unknown level neither raises nor clears the alert', () => {
    expect(reserveAlert(true, null)).toBe(true);
    expect(reserveAlert(false, null)).toBe(false);
  });
});

describe('boat banks stay honest', () => {
  it('trolling, house and start banks are unavailable and say what an install needs', () => {
    expect(BOAT_BANKS.map((b) => b.name)).toEqual(['Trolling battery', 'House battery', 'Start battery']);
    for (const b of BOAT_BANKS) {
      expect(b.state).toBe('unavailable');
      expect(b.needs.length).toBeGreaterThan(20);
      expect(Object.keys(b).sort()).toEqual(['name', 'needs', 'state']);
    }
  });
});

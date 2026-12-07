import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DROP_DEGRADATION_THRESHOLD, LIVE_SONAR_DISABLED_REASON, LIVE_SONAR_STATUS,
  emptyLiveRun, liveSonarAdapter, offerFrame, takeFrame,
} from '../src/sonar/live';
import { LIVE_SONAR_REASON, LIVE_SONAR_ROW_LABEL } from '../src/garmin/screenModel';
import { GARMIN_CAPABILITIES, isCapabilityStatus } from '../src/status/capability';

const root = join(__dirname, '..');
const limits = { maxIntervalMs: 20, maxQueueWaitMs: 5, queueCap: 2 };

describe('disabled live sonar boundary', () => {
  it('rejects open, close, frame subscription and backpressure signals with a reason', async () => {
    const delivered: unknown[] = [];
    for (const result of [
      await liveSonarAdapter.open(), await liveSonarAdapter.close(),
      liveSonarAdapter.onFrame(frame => delivered.push(frame)),
      liveSonarAdapter.signalBackpressure(2, 'drop-oldest'),
    ]) expect(result).toEqual({ kind: 'disabled', reason: LIVE_SONAR_DISABLED_REASON });
    expect(delivered).toEqual([]);
    expect(LIVE_SONAR_DISABLED_REASON).toMatch(/no real stream endpoint or decoded channel/i);
  });

  it('has no network primitive or host:port literal in the boundary module', () => {
    const source = readFileSync(join(root, 'src/sonar/live.ts'), 'utf8');
    expect(source).not.toMatch(/\b(?:fetch\s*\(|XMLHttpRequest\b|WebSocket\b|EventSource\b|net\s*\.|socket\b)/i);
    expect(source).not.toMatch(/(?:https?:\/\/|\b(?:\d{1,3}\.){3}\d{1,3}\b|\b[a-z][\w.-]*:\d{2,5}\b)/i);
  });

  it('keeps capability maturity separate from an idle or degraded run observation', () => {
    const row = GARMIN_CAPABILITIES.find(item => item.label === 'Live sonar / side-scan');
    expect(row?.status).toBe('NOT BUILT');
    expect(LIVE_SONAR_STATUS.capability).toBe(row?.status);
    expect(LIVE_SONAR_STATUS.observation).toBe('idle');
    expect(isCapabilityStatus(LIVE_SONAR_STATUS.observation)).toBe(false);
    let run = emptyLiveRun<string>(limits);
    for (let i = 0; i <= DROP_DEGRADATION_THRESHOLD; i++) run = offerFrame(run, 'bad', NaN).run;
    expect(run.observation).toBe('degraded');
    expect(isCapabilityStatus(run.observation)).toBe(false);
    expect(row?.status).toBe('NOT BUILT');
  });

  it('folds into the Garmin ledger (D5): no screen, no route, no idle figures; the row and its reason stay', () => {
    const garmin = readFileSync(join(root, 'app/boat/garmin.tsx'), 'utf8');
    const layout = readFileSync(join(root, 'app/_layout.tsx'), 'utf8');
    const boat = readFileSync(join(root, 'app/(tabs)/boat.tsx'), 'utf8');
    expect(existsSync(join(root, 'app/boat/sonar-live.tsx'))).toBe(false);
    expect(layout).not.toContain('boat/sonar-live');
    expect(boat).not.toContain('sonar-live');
    expect(garmin).toContain('GARMIN_CAPABILITIES.map');
    expect(garmin).toContain('LIVE_SONAR_REASON');
    expect(LIVE_SONAR_REASON).toBe(LIVE_SONAR_DISABLED_REASON);
    expect(LIVE_SONAR_ROW_LABEL).toBe('Live sonar / side-scan');
    expect(GARMIN_CAPABILITIES.map(r => r.label)).toContain(LIVE_SONAR_ROW_LABEL);
    for (const f of ['app/boat/garmin.tsx', 'src/garmin/screenModel.ts']) {
      expect(readFileSync(join(root, f), 'utf8')).not.toMatch(/0 \(idle\)|0 \(no stream\)|Queue depth|Observed drops/);
    }
  });
});

describe('pure live frame contracts', () => {
  it('stamps monotonic arrivals and rejects out-of-order and stale frames distinctly', () => {
    let run = emptyLiveRun<string>(limits);
    const first = offerFrame(run, 'first', 100); run = first.run;
    expect(first).toMatchObject({ accepted: true, intervalMs: null, queueDepth: 1, drops: [] });
    const second = offerFrame(run, 'second', 110); run = second.run;
    expect(second).toMatchObject({ accepted: true, intervalMs: 10, queueDepth: 2, drops: [] });
    const old = offerFrame(run, 'old', 109); run = old.run;
    expect(old).toMatchObject({ accepted: false, queueDepth: 2, drops: [{ reason: 'out-of-order', detail: 'Frame arrival time did not advance.' }] });
    expect(offerFrame(run, 'same', 110).drops[0]?.reason).toBe('out-of-order');
    expect(offerFrame(run, 'at-limit', 130).accepted).toBe(true);
    const stale = offerFrame(run, 'stale', 140); run = stale.run;
    expect(stale).toMatchObject({ accepted: false, queueDepth: 2, drops: [{ reason: 'stale', detail: 'Inter-frame interval exceeds the configured maximum.' }] });
    expect(run.lastArrivalMs).toBe(140);
    expect(offerFrame(run, 'recovered', 150).intervalMs).toBe(10);
    expect(run.dropsByReason).toEqual({ 'out-of-order': 1, stale: 1 });
  });

  it('drops the oldest at queue cap and exposes depth and policy', () => {
    let run = emptyLiveRun<string>(limits);
    run = offerFrame(run, 'first', 0).run;
    run = offerFrame(run, 'second', 1).run;
    const full = offerFrame(run, 'third', 2);
    expect(full).toMatchObject({ accepted: true, queueDepth: 2, policy: 'drop-oldest',
      drops: [{ reason: 'queue-overflow', detail: 'Queue full; dropped the oldest frame to keep the newest arrival.' }] });
    expect(full.run.dropped).toBe(1);
    expect(full.run.dropsByReason).toEqual({ 'queue-overflow': 1 });
    const taken = takeFrame(full.run, 2);
    expect(taken).toMatchObject({ frame: 'second', queueWaitMs: 1, queueDepth: 1, drops: [] });
  });

  it('drops every over-latency frame with a reason and never returns it', () => {
    let run = emptyLiveRun<string>(limits);
    run = offerFrame(run, 'first', 0).run;
    run = offerFrame(run, 'second', 1).run;
    const taken = takeFrame(run, 10);
    expect(taken.frame).toBeNull();
    expect(taken.queueDepth).toBe(0);
    expect(taken.drops).toEqual([
      { reason: 'latency-exceeded', detail: 'Queued frame exceeded the configured wait limit.' },
      { reason: 'latency-exceeded', detail: 'Queued frame exceeded the configured wait limit.' },
    ]);
    expect(taken.run.dropped).toBe(2);
    expect(taken.run.dropsByReason).toEqual({ 'latency-exceeded': 2 });
    expect(taken.reason).toMatch(/No frame/);
    const atLimit = takeFrame(offerFrame(emptyLiveRun<string>(limits), 'fresh', 0).run, 5);
    expect(atLimit).toMatchObject({ frame: 'fresh', queueWaitMs: 5, drops: [] });
  });

  it('degrades only after the fourth drop, one beyond the defined threshold', () => {
    expect(DROP_DEGRADATION_THRESHOLD).toBe(3);
    let run = offerFrame(emptyLiveRun<string>(limits), 'first', 0).run;
    expect(run.observation).toBe('receiving');
    for (let i = 0; i < 3; i++) {
      const result = offerFrame(run, 'bad', NaN);
      expect(result.drops).toEqual([{ reason: 'invalid-time', detail: 'Frame arrival time is not finite.' }]);
      run = result.run;
      expect(run.observation).toBe('receiving');
    }
    run = offerFrame(run, 'bad', NaN).run;
    expect(run.dropped).toBe(4);
    expect(run.dropsByReason).toEqual({ 'invalid-time': 4 });
    expect(run.observation).toBe('degraded');
  });

  it('rejects invalid limits and a consumer clock that precedes queued arrivals', () => {
    expect(() => emptyLiveRun({ ...limits, queueCap: 0 })).toThrow(RangeError);
    expect(() => emptyLiveRun({ ...limits, maxIntervalMs: Infinity })).toThrow(RangeError);
    const run = offerFrame(emptyLiveRun<string>(limits), 'future', 10).run;
    expect(() => takeFrame(run, 9)).toThrow(RangeError);
  });
});

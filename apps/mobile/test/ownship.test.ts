import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ownShipForm, spotFix } from '../src/chartControls';
import type { Fix } from '../src/db/library';

const now = Date.parse('2026-11-25T12:00:00Z');
const fixAged = (ageMs: number): Fix => ({ lat: 35.9, lon: -75.6, accuracyM: 5, observedAt: new Date(now - ageMs).toISOString() });

describe('own-ship form follows the rail thresholds (rule R5, gap G2)', () => {
  it('current up to 30 s, stale to 10 min, then nothing', () => {
    expect(ownShipForm(fixAged(0), now).form).toBe('current');
    expect(ownShipForm(fixAged(30_000), now).form).toBe('current');
    expect(ownShipForm(fixAged(30_001), now).form).toBe('stale');
    expect(ownShipForm(fixAged(600_000), now).form).toBe('stale');
    expect(ownShipForm(fixAged(600_001), now).form).toBe('none');
    expect(ownShipForm(null, now)).toEqual({ form: 'none', ageMs: null });
  });

  it('an unparseable timestamp is never drawn as current', () => {
    expect(ownShipForm({ ...fixAged(0), observedAt: 'garbage' }, now)).toEqual({ form: 'none', ageMs: null });
  });
});

describe('decision D2, option A: Mark spot needs a current fix', () => {
  it('saves a current fix unchanged', () => {
    const f = fixAged(5_000);
    expect(spotFix(f, now)).toEqual({ ok: true, fix: f });
  });

  it('refuses a stale fix and names its age', () => {
    expect(spotFix(fixAged(95_000), now)).toEqual({ ok: false, reason: 'Mark spot needs a current fix: the last one is STALE 1m.' });
  });

  it('refuses an expired fix and no fix, with a reason', () => {
    expect(spotFix(fixAged(3_600_000), now).ok).toBe(false);
    expect(spotFix(null, now)).toEqual({ ok: false, reason: 'Mark spot needs a position fix.' });
  });

  it('both Mark spot buttons use the policy at render and again at the tap', () => {
    for (const file of ['app/(tabs)/chart.tsx', 'app/(tabs)/trips.tsx']) {
      const source = readFileSync(join(__dirname, '..', file), 'utf8');
      expect(source, file).toMatch(/label="Mark spot"[^\n]*disabled=\{!spot\.ok\}/);
      expect(source, file).toContain('const at = spotFix(fix, Date.now());\n    if (!at.ok) return;');
      expect(source, file).toContain('position: at.fix,');
    }
  });

  it('the chart draws the stale ring only for a stale fix and nothing for an expired one', () => {
    const chart = readFileSync(join(__dirname, '../app/(tabs)/chart.tsx'), 'utf8');
    expect(chart).toContain("fix === null || shipForm === 'none'");
    expect(chart).toContain("filter={['==', ['get', 'form'], 'current']}");
    expect(chart).toContain("filter={['==', ['get', 'form'], 'stale']}");
  });
});

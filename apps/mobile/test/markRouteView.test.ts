import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Fix } from '../src/db/library';
import { fromOwnShipValue, showOnChartAt } from '../src/markView';
import { ownShipPoint, routeEyebrow, routeFooterLine, routePrimary } from '../src/routeView';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const NOW = Date.parse('2026-11-25T12:00:00.000Z');
const fixAged = (ageMs: number): Fix => ({ lat: 35.9, lon: -75.6, accuracyM: 6, observedAt: new Date(NOW - ageMs).toISOString() });
const mark = { lat: 35.95, lon: -75.55 };

describe('Mark: From own ship', () => {
  it('gives figures for a current fix, with no staleness word', () => {
    const v = fromOwnShipValue(fixAged(5000), mark, NOW, 'nm');
    expect(v).toMatch(/nm/);
    expect(v).not.toContain('STALE');
  });
  it('follows the figures with fix STALE <age> once the fix is older than 30 s', () => {
    expect(fromOwnShipValue(fixAged(90_000), mark, NOW, 'nm')).toMatch(/ · fix STALE 1m$/);
  });
  it('gives no figures for a missing or expired fix', () => {
    expect(fromOwnShipValue(null, mark, NOW, 'nm')).toBe('no position fix');
    expect(fromOwnShipValue(fixAged(11 * 60_000), mark, NOW, 'nm')).toBe('no position fix');
  });
  it('Show on chart passes lon,lat, the order Chart parses', () => {
    expect(showOnChartAt(mark)).toBe('-75.55,35.95');
    const src = read('../app/mark/[id].tsx');
    expect(src).toContain("router.dismissTo({ pathname: '/(tabs)/chart', params: { at: showOnChartAt(mark) } })");
    expect(src).not.toMatch(/router\.(navigate|push)\(\{ pathname: '\/\(tabs\)\/chart'/);
  });
});

describe('New mark', () => {
  const src = read('../app/mark/new.tsx');
  it('notes the plotting sheet when no pack is active and uses the Chart example position', () => {
    expect(src).toContain('No chart pack — plotting sheet only.');
    expect(src).toContain('35 54.000 N 075 36.000 W');
    expect(src).not.toContain('41 30.500 N');
  });
});

describe('Route editor state words', () => {
  it('eyebrow names the state', () => {
    expect(routeEyebrow(null, true)).toBe('NEW ROUTE · DRAFT');
    expect(routeEyebrow(3, false)).toBe('ROUTE · REVISION 3');
    expect(routeEyebrow(3, true)).toBe('ROUTE · REVISION 3 + DRAFT');
  });
  it('footer line', () => {
    expect(routeFooterLine(null, true)).toBe('Draft saved locally · not sent to the motor');
    expect(routeFooterLine(null, false)).toBe('No saved revision yet');
    expect(routeFooterLine(2, false)).toBe('Latest revision is saved locally');
  });
});

describe('Route editor primary (F-RTE-01): exactly one, or none when saved and unchanged', () => {
  it('under two points the add action leads, dirty or not', () => {
    for (const n of [0, 1]) for (const dirty of [true, false]) expect(routePrimary(n, dirty)).toBe('add-points');
  });
  it('from two points Save revision leads only while there are unsaved changes', () => {
    expect(routePrimary(2, true)).toBe('save');
    expect(routePrimary(2, false)).toBe(null);
    expect(routePrimary(100, true)).toBe('save');
  });
});

describe('Route editor own-ship point', () => {
  it('needs a current fix and says why otherwise', () => {
    expect(ownShipPoint(fixAged(2000), NOW).ok).toBe(true);
    expect(ownShipPoint(null, NOW)).toEqual({ ok: false, reason: 'Own-ship position is unavailable: position is off or has no fix.' });
    const stale = ownShipPoint(fixAged(120_000), NOW);
    expect(stale).toEqual({ ok: false, reason: 'The last fix is STALE 2m. A route point needs a current fix.' });
    expect(ownShipPoint(fixAged(11 * 60_000), NOW).ok).toBe(false);
  });
});

describe('Route editor wiring', () => {
  const src = read('../app/route/[id].tsx');
  it('Save revision lives in the Screen footer, not a hand-built view', () => {
    const start = src.indexOf('footer={');
    const footer = src.slice(start, src.indexOf('<BackRow', start));
    expect(footer).toContain('label="Save revision"');
    expect(src).not.toContain('useSafeAreaInsets');
  });
  it('has no hard-coded primary: both candidates are computed from routePrimary', () => {
    expect(src).not.toContain('tone="primary"');
    expect(src).toContain("tone={primary === 'save' ? 'primary' : 'default'}");
    expect(src).toContain("tone={primary === 'add-points' ? 'primary' : 'default'}");
  });
  it('shows ADVISORY ONLY before the add-points action and keeps the advisory sentence', () => {
    expect(src.indexOf('ADVISORY ONLY')).toBeGreaterThan(-1);
    expect(src.indexOf('ADVISORY ONLY')).toBeLessThan(src.indexOf('label="Add points on chart"'));
    expect(src).toContain('Advisory route only · no motor control');
  });
  it('Delete route is the last action before the footer', () => {
    expect(src.indexOf('label="Delete route"')).toBeGreaterThan(src.indexOf('label="Duplicate route"'));
    expect(src.indexOf('label="Delete route"')).toBeGreaterThan(src.indexOf('label="Discard draft changes"'));
  });
});

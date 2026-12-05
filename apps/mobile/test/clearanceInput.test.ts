import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLEARANCE_MAX_M,
  HULL_DRAFT_UNKNOWN_HINT,
  clearanceHint,
  clearanceLabel,
  clearancePrefill,
  clearanceUsed,
  parseClearance,
} from '../src/chart/clearanceInput';

const screen = readFileSync(join(__dirname, '../app/chart/clearance.tsx'), 'utf8');

describe('route clearance input (F-MAP-08, D10)', () => {
  it('prefills from the hull draft in the user unit, and leaves the field empty when it is unknown', () => {
    expect(clearancePrefill(0.9144, 'ft')).toBe('3');
    expect(clearancePrefill(0.9144, 'm')).toBe('0.91');
    expect(clearancePrefill(null, 'ft')).toBe('');
    expect(clearancePrefill(null, 'm')).toBe('');
  });

  it('feet typed are converted to the metres the screening runs in', () => {
    const r = parseClearance('3', 'ft');
    expect(r.ok && r.metres).toBeCloseTo(0.914, 3);
    expect(parseClearance('1,5', 'm')).toEqual({ ok: true, metres: 1.5 });
  });

  it('the prefill round-trips to the stored draft within rounding', () => {
    const r = parseClearance(clearancePrefill(1.2, 'ft'), 'ft');
    expect(r.ok && r.metres).toBeCloseTo(1.2, 1);
  });

  it('blank, zero, negative, junk and over-limit values are refused with a reason', () => {
    for (const t of ['', '  ', '0', '-1', 'abc', '1e3']) expect(parseClearance(t, 'm').ok, t).toBe(false);
    expect(parseClearance(String(CLEARANCE_MAX_M + 1), 'm').ok).toBe(false);
    expect(parseClearance('', 'ft')).toEqual({ ok: false, error: 'Enter a clearance above 0, or set the hull draft in Boat settings.' });
  });

  it('the label names the unit the field takes', () => {
    expect(clearanceLabel('ft')).toContain('(feet)');
    expect(clearanceLabel('m')).toContain('(metres)');
  });

  it('hint: unknown draft sentence, prefill provenance, and the metre equivalent while typing in feet', () => {
    expect(clearanceHint({ hullDraftM: null, text: '', unit: 'ft' })).toBe('Hull draft unknown — enter one, or set it in Boat settings.');
    expect(HULL_DRAFT_UNKNOWN_HINT).toBe('Hull draft unknown — enter one, or set it in Boat settings.');
    expect(clearanceHint({ hullDraftM: 0.9144, text: '3', unit: 'ft' })).toContain('Prefilled from your hull draft, 3 ft (0.91 m)');
    expect(clearanceHint({ hullDraftM: 0.9144, text: '4', unit: 'ft' })).toBe('Metre equivalent: 1.22 m.');
    expect(clearanceHint({ hullDraftM: 0.9144, text: '4', unit: 'm' })).toBe('');
  });

  it('the used number shows its unit, and the metre value when the unit is feet', () => {
    expect(clearanceUsed(0.9144, 'ft')).toBe('Clearance used: 3 ft (0.91 m) below the sounding datum.');
    expect(clearanceUsed(1.5, 'm')).toBe('Clearance used: 1.5 m below the sounding datum.');
  });
});

describe('route clearance screen wiring', () => {
  it('prefills from boatDimensions.hullDraftM and parses in the depth unit', () => {
    expect(screen).toContain('clearancePrefill(boatDimensions.hullDraftM, unit)');
    expect(screen).toContain('parseClearance(clearance, unit)');
    expect(screen).not.toContain("Number(clearance.replace(',', '.'))");
    expect(screen).toContain('clearanceUsed(result.usedM, unit)');
  });

  it('keeps the three fixed result phrases and never says safe', () => {
    for (const w of ['no charted shallow area crossed', 'crosses charted shallow water or land', 'unchecked — no verified chart basis']) expect(screen).toContain(w);
    const copy = [screen, readFileSync(join(__dirname, '../src/chart/clearanceInput.ts'), 'utf8')].join('\n');
    expect(copy.match(/\bsafe(ty|ly)?\b/gi) ?? []).toEqual([]);
  });
});

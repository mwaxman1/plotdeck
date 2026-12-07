import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { presentBuildMode } from '../src/buildmode';
import { captureCatch, undoCatch } from '../src/catchCapture';
import { openBetterSqlite } from '../src/db/betterSqlite';
import { createLibrary } from '../src/db/library';
import { migrate } from '../src/db/migrations';
import { DEFAULT_SETTINGS, parseSettings } from '../src/settings';
import { GARMIN_CAPABILITIES, GARMIN_DISCOVERY_TIERS, LINK_STATES, MOTOR_CAPABILITIES } from '../src/status/capability';
import { buildStatusItems, compactStatus, escalation } from '../src/status/statusModel';
import { DENSITY, DENSITY_MODES, densityFor } from '../src/ui/density';
import { INSTRUMENT_SOURCES } from '../src/instruments/sources';

const SIM = presentBuildMode('preview-sim');

describe('density modes (docs/ux 03 §9)', () => {
  it('PLANNING by default, FISHING during a trip unless switched off, UNDERWAY only by choice', () => {
    expect(densityFor({ tripActive: false, largeTargets: true, underway: false })).toBe('PLANNING');
    expect(densityFor({ tripActive: true, largeTargets: true, underway: false })).toBe('FISHING');
    expect(densityFor({ tripActive: true, largeTargets: false, underway: false })).toBe('PLANNING');
    expect(densityFor({ tripActive: false, largeTargets: false, underway: true })).toBe('UNDERWAY');
  });

  it('targets grow with each mode and never drop below the floors of rule R8', () => {
    expect(DENSITY.PLANNING.minTarget).toBe(48);
    expect(DENSITY.FISHING.minTarget).toBe(64);
    expect(DENSITY.UNDERWAY.minTarget).toBe(72);
    for (let i = 1; i < DENSITY_MODES.length; i++) {
      const a = DENSITY[DENSITY_MODES[i - 1]!];
      const b = DENSITY[DENSITY_MODES[i]!];
      expect(b.minTarget).toBeGreaterThan(a.minTarget);
      expect(b.primaryHeight).toBeGreaterThanOrEqual(a.primaryHeight);
      expect(b.data.fontSize).toBeGreaterThan(a.data.fontSize);
    }
  });

  it('large targets default on and survive a malformed settings row', () => {
    expect(DEFAULT_SETTINGS.largeTargets).toBe(true);
    expect(parseSettings({ largeTargets: false }).largeTargets).toBe(false);
    expect(parseSettings({ largeTargets: 'no' }).largeTargets).toBe(true);
  });
});

describe('capability ledger link state (decision D9, rule R12)', () => {
  const rows = [...GARMIN_CAPABILITIES, ...MOTOR_CAPABILITIES, ...GARMIN_DISCOVERY_TIERS, ...INSTRUMENT_SOURCES];

  it('is its own four-word vocabulary', () => {
    expect(LINK_STATES).toEqual(['available', 'not connected', 'unsupported', 'untested']);
  });

  it('every row carries one, and nothing in this build is linked', () => {
    for (const row of rows) {
      expect(LINK_STATES, row.label).toContain(row.link);
      expect(row.link, row.label).not.toBe('available');
    }
  });

  it('UNSUPPORTED maturity is unsupported link; everything else is not connected (state S09)', () => {
    for (const row of rows) expect(row.link, row.label).toBe(row.status === 'UNSUPPORTED' ? 'unsupported' : 'not connected');
  });
});

describe('status sheet rows and the escalation slot (docs/ux 03 §5, 07 §3)', () => {
  const nowMs = Date.parse('2026-11-25T12:00:00Z');

  it('rows follow the rail priority order and include the NEW rows', () => {
    expect(buildStatusItems(SIM, { batteryLevel: null, density: 'standard' }).map((i) => i.shortLabel)).toEqual([
      'BUILD', 'POS', 'MOTOR', 'PROP STATE', 'SHARING', 'MIC', 'PHONE', 'CHART', 'ALERTS', 'NET', 'BT', 'CONTROLS',
    ]);
  });

  it('prop state is UNKNOWN and rows that own a screen link to it', () => {
    const items = buildStatusItems(SIM, { batteryLevel: null });
    expect(items.find((i) => i.id === 'prop')?.value).toBe('UNKNOWN');
    expect(Object.fromEntries(items.filter((i) => i.home !== undefined).map((i) => [i.id, i.home]))).toEqual({
      motor: '/boat/motor', prop: '/boat/motor', sharing: '/crew', chart: '/chart/packs', alerts: '/weather',
    });
  });

  it('chart pack, microphone and alerts say only what is known', () => {
    const get = (inputs: Parameters<typeof buildStatusItems>[1], id: string) => buildStatusItems(SIM, inputs).find((i) => i.id === id)?.value;
    expect(get({ batteryLevel: null }, 'chart')).toBe('no pack');
    expect(get({ batteryLevel: null, chart: { kind: 'active', name: 'OBX', editions: '2026-10-01' } }, 'chart')).toBe('OBX · editions 2026-10-01');
    expect(get({ batteryLevel: null, chart: { kind: 'problem', text: 'missing files' } }, 'chart')).toBe('problem: missing files');
    expect(get({ batteryLevel: null }, 'microphone')).toBe('off');
    expect(get({ batteryLevel: null, listening: true }, 'microphone')).toBe('listening');
    expect(get({ batteryLevel: null, nowMs }, 'alerts')).toBe('no alert data cached');
    expect(get({ batteryLevel: null, nowMs, alerts: { active: 0, checkedAtMs: nowMs - 5 * 60_000 } }, 'alerts')).toBe('0 active · checked 5m ago');
    const text = buildStatusItems(SIM, { batteryLevel: null, nowMs, alerts: { active: 0, checkedAtMs: nowMs } }).map((i) => i.value).join(' ').toLowerCase();
    expect(text).not.toContain('all clear');
    expect(text).not.toContain('all-clear');
  });

  it('escalates in the specified order and never from a value with no source', () => {
    const phone = { charge: 'unplugged' as const, lowPower: false, reserve: true };
    expect(escalation({ batteryLevel: 0.5, chart: { kind: 'problem', text: 'x' } })).toBe('CHART PROBLEM');
    expect(escalation({ batteryLevel: 0.5, alerts: { active: 2, checkedAtMs: 0 } })).toBe('ALERT');
    expect(escalation({ batteryLevel: 0.5, alerts: { active: 0, checkedAtMs: 0 } })).toBeNull();
    expect(escalation({ batteryLevel: 0.1, phone, listening: true, chart: { kind: 'problem', text: 'x' } })).toBe('LISTENING +2');
    // Network and Bluetooth are literal `unknown` and must not escalate.
    expect(compactStatus(SIM, { batteryLevel: 0.5 }).escalation).toBeNull();
  });
});

describe('shared catch capture (F-FSH-02)', () => {
  const lib = () => {
    const db = openBetterSqlite(join(mkdtempSync(join(tmpdir(), 'pd-catch-')), 'app.db'));
    migrate(db);
    return createLibrary(db);
  };
  const now = Date.parse('2026-11-25T12:00:00Z');

  it('always saves, and says so when there is no position', () => {
    const l = lib();
    const c = captureCatch(l, null, null, false, now);
    expect(l.catches.get(c.id)?.position).toBeNull();
    expect(c.text).toMatch(/with no position \(position is off\)\.$/);
  });

  it('records an old fix with its age rather than refusing', () => {
    const l = lib();
    const fix = { lat: 35.9, lon: -75.6, accuracyM: 6, observedAt: new Date(now - 125_000).toISOString() };
    const c = captureCatch(l, null, fix, true, now);
    expect(l.catches.get(c.id)?.position).toMatchObject({ lat: 35.9, lon: -75.6 });
    expect(c.text).toMatch(/±6 m · fix 2m old\.$/);
  });

  it('undo moves the catch to Recently deleted, where it can be restored', () => {
    const l = lib();
    const c = captureCatch(l, null, null, false, now);
    expect(undoCatch(l, c.id)).toContain('Recently deleted');
    expect(l.catches.get(c.id)).toBeUndefined();
    expect(l.deleted().some((d) => d.kind === 'catch' && d.id === c.id)).toBe(true);
  });
});

describe('UNDERWAY is entered by hand from the status sheet (decision D7, option A)', () => {
  const read = (p: string) => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', p), 'utf8') as string;
  const region = read('src/ui/StatusRegion.tsx');

  it('the choice waits for the sheet to close; every close path applies it', () => {
    expect(region).toContain('if (wantUnderway !== null && wantUnderway !== underway) onUnderway?.(wantUnderway);');
    expect(region).toContain('onRequestClose={close}');
    expect(region).toContain('<Pressable style={styles.scrim} onPress={close}');
    expect(region).not.toMatch(/onPress=\{\(\) => setDetailsOpen\(false\)\}/);
  });

  it('the root layout wires it to the activity state, which is never persisted (rule R20)', () => {
    expect(read('app/_layout.tsx')).toContain('onUnderway={setUnderway}');
    expect(read('src/state/Activity.tsx')).not.toMatch(/settingsRepo|save/);
  });
});

describe('conserve behaviour while the reserve alert is on (F-PWR-02)', () => {
  const read = (p: string) => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', p), 'utf8') as string;

  it('the sheet names the mode only while conserving', async () => {
    const { CONSERVING } = await import('../src/status/statusModel');
    expect(buildStatusItems(SIM, { batteryLevel: 0.1, conserve: true }).find((i) => i.id === 'powerMode')?.value).toBe(CONSERVING);
    expect(buildStatusItems(SIM, { batteryLevel: 0.9 }).some((i) => i.id === 'powerMode')).toBe(false);
  });

  it('optional work goes first: motion is cut and the live marker uploads less often', async () => {
    expect(read('src/ui/motion.ts')).toContain('return reduced || conserve;');
    const { PUBLISH_EVERY_MS, PUBLISH_CONSERVE_MS } = await import('../src/crew/model');
    expect(PUBLISH_CONSERVE_MS).toBeGreaterThan(PUBLISH_EVERY_MS);
    expect(read('src/state/CrewSession.tsx')).toContain('setInterval(() => void publish(), publishEveryMs)');
  });

  it('one reserve alert, with hysteresis, drives both PHONE LOW and conserving', () => {
    const layout = read('app/_layout.tsx');
    expect(layout.match(/reserveAlert\(/g)?.length).toBe(1);
    expect(layout).toContain('reserve: conserve },');
  });
});

describe('UNDERWAY component rules (docs/ux 03 §9)', () => {
  const blocks = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/ui/Blocks.tsx'), 'utf8') as string;
  it('hides destructive actions and keeps body text to one line; list subtitles stay (they carry state facts)', () => {
    expect(blocks).toContain("if (tone === 'danger' && d.mode === 'UNDERWAY') return null;");
    expect(blocks).not.toContain("{d.mode === 'UNDERWAY' ? null : <Text style={[styles.listSubtitle");
    expect(blocks).toContain('numberOfLines={oneLine ? 1 : undefined}');
  });
  it('never hides or relabels a non-destructive action (rule R16)', () => {
    expect(blocks.match(/d\.mode === 'UNDERWAY'\) return null/g)?.length).toBe(1);
  });
});

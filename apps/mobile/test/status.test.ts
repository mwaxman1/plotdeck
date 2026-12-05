import { describe, expect, it } from 'vitest';
import { presentBuildMode } from '../src/buildmode';
import { buildStatusItems, compactStatus, escalation, POSITION_EXPIRED_MS, POSITION_STALE_MS } from '../src/status/statusModel';

const SIM = presentBuildMode('preview-sim');

describe('status region model', () => {
  it('keeps mode, position and disabled motor visible while full facts remain in the detail label', () => {
    const summary = compactStatus(SIM, { batteryLevel: 0.5, position: { kind: 'fix', ageMs: 31_000 } });
    expect(summary).toMatchObject({ build: 'SIMULATED', position: 'STALE 31s', motor: 'NO CONTROL' });
    expect(summary.spoken).toContain('PHONE POWER: 50%');
    expect(summary.spoken).toContain('NETWORK: unknown');
    expect(summary.spoken).toContain('MOTOR AUTHORITY: NONE/UNVERIFIED');
  });

  it('never labels a live-preview build as connected or motor-enabled', () => {
    const summary = compactStatus(presentBuildMode('preview-live'), { batteryLevel: null });
    expect(summary.build).toBe('LOCAL ONLY');
    expect(summary.motor).toBe('NO CONTROL');
    expect(summary.spoken).toContain('MOTOR DISABLED');
  });

  it('shows the build variant and unknown placeholders, never fabricated values', () => {
    const items = buildStatusItems(SIM, { batteryLevel: null });
    expect(items.map((i) => i.value)).toEqual([
      'PREVIEW-SIM',
      '—',
      'NONE/UNVERIFIED',
      'UNKNOWN',
      'not publishing',
      'off',
      '—',
      'no pack',
      'no alert data cached',
      'unknown',
      'unknown',
    ]);
  });

  it('uses the compact on-screen labels POS/MOTOR/PHONE/NET/BT', () => {
    expect(buildStatusItems(SIM, { batteryLevel: null }).map((i) => i.shortLabel)).toEqual([
      'BUILD',
      'POS',
      'MOTOR',
      'PROP STATE',
      'SHARING',
      'MIC',
      'PHONE',
      'CHART',
      'ALERTS',
      'NET',
      'BT',
    ]);
  });

  it('keeps the full original labels and values in the accessibility text', () => {
    const spoken = buildStatusItems(SIM, { batteryLevel: null }).map((i) => i.spoken);
    expect(spoken).toContain('BUILD: PREVIEW-SIM · SIMULATED · NO MOTOR CONTROL');
    expect(spoken).toContain('POSITION AGE: —');
    expect(spoken).toContain('MOTOR AUTHORITY: NONE/UNVERIFIED');
    expect(spoken).toContain('PHONE POWER: —');
    expect(spoken).toContain('NETWORK: unknown');
    expect(spoken).toContain('BLUETOOTH: unknown');
  });

  it('shows measured battery power only when the OS actually reports it', () => {
    expect(buildStatusItems(SIM, { batteryLevel: 0.873 }).find((i) => i.id === 'power')?.value).toBe('87%');
    expect(buildStatusItems(SIM, { batteryLevel: null }).find((i) => i.id === 'power')?.value).toBe('—');
    for (const unavailable of [-1, NaN, Infinity, 1.2]) {
      expect(buildStatusItems(SIM, { batteryLevel: unavailable }).find((i) => i.id === 'power')?.value).toBe('—');
    }
  });

  it('never invents GPS/network/Bluetooth facts in WP-01', () => {
    const text = buildStatusItems(SIM, { batteryLevel: 0.5 })
      .map((i) => `${i.spoken} ${i.value}`)
      .join(' ');
    for (const banned of ['3s', 'connected', 'verified', 'fixed', 'synced']) {
      expect(text).not.toContain(banned);
    }
  });

  it('motor authority stays NONE/UNVERIFIED and the build stays explicit in every variant', () => {
    const expected = {
      development: { value: 'DEV · LOCAL ONLY', spoken: 'BUILD: DEV · LOCAL ONLY · MOTOR DISABLED' },
      'preview-sim': { value: 'PREVIEW-SIM', spoken: 'BUILD: PREVIEW-SIM · SIMULATED · NO MOTOR CONTROL' },
      'preview-live': { value: 'LOCAL ONLY', spoken: 'BUILD: PREVIEW-LIVE · LOCAL ONLY · MOTOR DISABLED' },
    } as const;
    for (const variant of ['development', 'preview-sim', 'preview-live'] as const) {
      const items = buildStatusItems(presentBuildMode(variant), { batteryLevel: null });
      expect(items.find((i) => i.id === 'motor')?.value).toBe('NONE/UNVERIFIED');
      expect(items.find((i) => i.id === 'position')?.value).toBe('—');
      const build = items.find((i) => i.id === 'build');
      expect(build?.value).toBe(expected[variant].value);
      expect(build?.spoken).toBe(expected[variant].spoken);
    }
  });
});

describe('position chip shows only an observed fix age', () => {
  const pos = (position: Parameters<typeof buildStatusItems>[1]['position']) =>
    buildStatusItems(SIM, { batteryLevel: null, ...(position === undefined ? {} : { position }) }).find((i) => i.id === 'position');

  it('is a dash when off, and says denied/waiting rather than inventing a fix', () => {
    expect(pos(undefined)?.value).toBe('—');
    expect(pos({ kind: 'off' })?.value).toBe('—');
    expect(pos({ kind: 'denied' })?.value).toBe('denied');
    expect(pos({ kind: 'waiting' })?.value).toBe('waiting');
  });

  it('shows fix age, and flags STALE past the threshold', () => {
    expect(pos({ kind: 'fix', ageMs: 4_200 })).toMatchObject({ value: '4s', spoken: 'POSITION AGE: 4s' });
    expect(pos({ kind: 'fix', ageMs: POSITION_STALE_MS })?.value).toBe('30s');
    expect(pos({ kind: 'fix', ageMs: POSITION_STALE_MS + 1_000 })?.value).toBe('STALE 31s');
    expect(pos({ kind: 'fix', ageMs: 5 * 60_000 })?.value).toBe('STALE 5m');
    expect(pos({ kind: 'fix', ageMs: -2_000 })?.value).toBe('0s');
  });

  it('walks fresh -> STALE at the threshold -> unknown after expiry, never a number past expiry', () => {
    const at = (ageMs: number) => pos({ kind: 'fix', ageMs })?.value;
    expect(at(POSITION_STALE_MS)).toBe('30s');
    expect(at(POSITION_STALE_MS + 1)).toBe('STALE 30s');
    expect(at(POSITION_EXPIRED_MS)).toBe('STALE 10m');
    expect(at(POSITION_EXPIRED_MS + 1)).toBe('unknown');
    expect(pos({ kind: 'fix', ageMs: 26 * 3_600_000 })).toMatchObject({ value: 'unknown', spoken: 'POSITION AGE: unknown' });
    for (const bad of [NaN, Infinity]) expect(at(bad)).toBe('unknown');
  });

  it('names a location failure instead of disguising it as denied or waiting', () => {
    expect(pos({ kind: 'failed', failure: 'location service error' })?.value).toBe('FAILED: location service error');
  });
});

describe('unknown telemetry renders as a dash or unknown, never 0 or a guess', () => {
  it('battery, network and bluetooth with no source', () => {
    for (const batteryLevel of [null, -1, NaN]) {
      const values = Object.fromEntries(buildStatusItems(SIM, { batteryLevel }).map((i) => [i.id, i.value]));
      expect(values).toMatchObject({ power: '—', network: 'unknown', bluetooth: 'unknown' });
      expect(Object.values(values)).not.toContain('0%');
    }
  });

  it('a real 0 % battery reading is shown as measured, not hidden', () => {
    expect(buildStatusItems(SIM, { batteryLevel: 0 }).find((i) => i.id === 'power')?.value).toBe('0%');
  });
});

describe('escalation slot (docs/ux 03 §5): publishing is visible for as long as it lasts (rule R15)', () => {
  const sharing = { precision: 'approximate', untilMs: new Date(2026, 10, 25, 14, 5).getTime() };

  it('is empty when nothing is degraded', () => {
    expect(escalation({ batteryLevel: 0.5 })).toBeNull();
    expect(compactStatus(SIM, { batteryLevel: 0.5, sharing: null }).escalation).toBeNull();
  });

  it('shows SHARING while a position is published, and the sheet row says what and until when', () => {
    expect(compactStatus(SIM, { batteryLevel: 0.5, sharing }).escalation).toBe('SHARING');
    const row = buildStatusItems(SIM, { batteryLevel: 0.5, sharing }).find((i) => i.id === 'sharing');
    expect(row?.value).toBe('position · approximate · until 14:05');
    expect(compactStatus(SIM, { batteryLevel: 0.5, sharing }).spoken).toMatch(/^Status details\. SHARING\. /);
  });

  it('names the highest item and counts the rest', () => {
    const phone = { charge: 'unplugged' as const, lowPower: false, reserve: true };
    expect(escalation({ batteryLevel: 0.1, phone })).toBe('PHONE LOW');
    expect(escalation({ batteryLevel: 0.1, phone, sharing })).toBe('SHARING +1');
  });
});

describe('SHARING is wired from the only publisher to the rail', () => {
  const read = (p: string) => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', p), 'utf8') as string;

  it('the crew session sets sharing while the marker publishes and clears it when it stops', () => {
    const session = read('src/state/CrewSession.tsx');
    expect(session).toMatch(/setSharing\(liveOn && canPublish && [^\n]+: null\);\n\s*return \(\) => setSharing\(null\);/);
  });

  it('the root layout feeds it to the status rail, which draws the slot', () => {
    expect(read('app/_layout.tsx')).toMatch(/const \{ sharing, listening, underway, setUnderway \} = useActivity\(\);[\s\S]*\n\s*sharing,\n\s*listening,/);
    expect(read('src/ui/StatusRegion.tsx')).toContain('{summary.escalation}');
  });
});

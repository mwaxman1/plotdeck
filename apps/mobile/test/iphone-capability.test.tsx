import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  IPHONE_CHECKS,
  IPHONE_OUTCOMES,
  parseIphoneCapability,
  type IphoneCapability,
  type IphoneCheck,
  type IphoneOutcome,
} from '../src/motor/iphoneCapability';
import { PALETTES } from '../src/theme/palette';

// react-native cannot load under node; host components become plain tags the walker reads.
vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  StyleSheet: { create: <T,>(s: T) => s, hairlineWidth: 1 },
  Platform: { OS: 'ios', Version: '18.0' },
  PermissionsAndroid: {},
  useWindowDimensions: () => ({ width: 360, height: 780, scale: 3, fontScale: 1 }),
}));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('react', async (importOriginal) => (await import('./support/shallowReact')).shallowReact(importOriginal));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const nativeHolder = vi.hoisted(() => ({ module: null as null | { inspectCapability?: () => Promise<unknown> } }));
vi.mock('expo', () => ({ requireOptionalNativeModule: () => nativeHolder.module }));

const { IphoneCapabilityPanel } = await import('../src/ui/IphoneCapabilityPanel');

function texts(node: ReactNode, out: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((child) => texts(child as ReactNode, out));
  else if (typeof node === 'string' || typeof node === 'number') out.push(String(node));
  else if (isValidElement(node)) {
    const props = node.props as Record<string, unknown>;
    if (typeof node.type === 'function') return texts((node.type as (p: unknown) => ReactNode)(props), out);
    if (node.type === 'Text') out.push([props['children']].flat().join(''));
    else texts(props['children'] as ReactNode, out);
  }
  return out;
}

const AT = '2026-09-28T12:00:00Z';
const check = (outcome: IphoneOutcome, evidence = `fixture ${outcome}`): IphoneCheck => ({ outcome, at: AT, evidence });
const palette = PALETTES.day;
const DISCLAIMER = 'A framework being present does not make a motor connection possible';

/** One fixture per outcome per check; the other two checks hold the expected real-device result. */
const FIXTURES = IPHONE_CHECKS.flatMap(({ key, label }) =>
  IPHONE_OUTCOMES.map((outcome) => ({
    name: `${key}:${outcome}`,
    label,
    outcome,
    result: {
      coreBluetooth: check('not-determined'),
      externalAccessory: check('available'),
      classicSpp: check('unsupported'),
      [key]: check(outcome, `evidence for ${key} ${outcome}`),
    } as IphoneCapability,
  })),
);

describe('iPhone capability contract', () => {
  it('covers exactly the inspector outcomes', () => {
    expect([...IPHONE_OUTCOMES]).toEqual(['available', 'not-determined', 'permission-denied', 'unavailable', 'unsupported', 'unexpected']);
    expect(FIXTURES).toHaveLength(IPHONE_CHECKS.length * IPHONE_OUTCOMES.length);
  });

  it('keeps each well-formed native check, with its timestamp and evidence, independently', () => {
    const parsed = parseIphoneCapability({
      coreBluetooth: { outcome: 'permission-denied', at: AT, evidence: 'CBManager.authorization = denied' },
      externalAccessory: { outcome: 'available', at: AT, evidence: '0 connected accessories' },
      classicSpp: { outcome: 'unsupported', at: AT, evidence: 'IOBluetooth is not available on iOS' },
    });
    expect(parsed.coreBluetooth).toEqual({ outcome: 'permission-denied', at: AT, evidence: 'CBManager.authorization = denied' });
    expect(parsed.externalAccessory.outcome).toBe('available');
    expect(parsed.classicSpp.outcome).toBe('unsupported');
  });

  it('turns malformed, missing or untimed checks into unexpected, never a pass', () => {
    for (const bad of [undefined, null, {}, { outcome: 'connected', at: AT, evidence: '' }, { outcome: 'available', evidence: 'no time' }, { outcome: 'available', at: 'yesterday', evidence: '' }]) {
      expect(parseIphoneCapability({ coreBluetooth: bad }).coreBluetooth.outcome).toBe('unexpected');
    }
    expect(Object.values(parseIphoneCapability(null)).map((c) => c.outcome)).toEqual(['unexpected', 'unexpected', 'unexpected']);
  });

  it('never accepts classic SPP as available on iPhone', () => {
    const parsed = parseIphoneCapability({ classicSpp: { outcome: 'available', at: AT, evidence: 'x' } });
    expect(parsed.classicSpp.outcome).toBe('unexpected');
    expect(parsed.classicSpp.evidence).toContain('Native reported available');
  });
});

describe.each(FIXTURES)('panel renders $name honestly', ({ label, outcome, result }) => {
  it('shows the outcome, its time and evidence, and the no-motor disclaimer', () => {
    const out = texts(<IphoneCapabilityPanel result={result} palette={palette} />);
    const i = out.indexOf(label);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(out[i + 1]).toBe(outcome === 'unsupported' ? 'UNSUPPORTED' : outcome);
    // An UNSUPPORTED outcome is a two-column ledger row (D9): maturity, then link state.
    const evidence = outcome === 'unsupported' ? i + 3 : i + 2;
    if (outcome === 'unsupported') expect(out[i + 2]).toBe('unsupported');
    expect(out[evidence]).toContain(AT);
    expect(out[evidence]).toContain(result[IPHONE_CHECKS.find((c) => c.label === label)!.key].evidence);
    expect(out.join(' ')).toContain(DISCLAIMER);
    expect(out.join(' ')).not.toMatch(/DEVICE-TESTED|PHYSICALLY QUALIFIED|NATIVE BUILD PASSED|motor connected|control enabled/i);
  });
});

describe('iPhone wrapper outcomes', () => {
  async function inspect(module: typeof nativeHolder.module) {
    nativeHolder.module = module;
    vi.resetModules();
    const { inspectIphoneCapability } = await import('../modules/plotdeck-motor-diagnostics');
    return inspectIphoneCapability();
  }

  it('reports every check unavailable when no native inspector is installed', async () => {
    const result = await inspect(null);
    for (const { key } of IPHONE_CHECKS) expect(result[key]).toMatchObject({ outcome: 'unavailable', at: null });
  });

  it('reports every check unexpected when the native inspector throws', async () => {
    const result = await inspect({ inspectCapability: () => Promise.reject(new Error('boom')) });
    for (const { key } of IPHONE_CHECKS) {
      expect(result[key].outcome).toBe('unexpected');
      expect(result[key].evidence).toContain('boom');
    }
  });

  it('passes a native unsupported result through as UNSUPPORTED input', async () => {
    const result = await inspect({ inspectCapability: async () => ({ classicSpp: { outcome: 'unsupported', at: AT, evidence: 'no RFCOMM API' } }) });
    expect(result.classicSpp.outcome).toBe('unsupported');
  });
});

const mobile = join(__dirname, '..');
const iosDir = join(mobile, 'modules/plotdeck-motor-diagnostics/ios');
const swift = readdirSync(iosDir).filter((f) => f.endsWith('.swift')).map((f) => [f, readFileSync(join(iosDir, f), 'utf8')] as const);

/** Any iOS API that could open a session, connect, pair, prompt, or put bytes on a link. */
const IOS_SEND_SURFACE =
  /EASession|outputStream|OutputStream|\.write\s*\(|writeValue|CBCentralManager|CBPeripheralManager|scanForPeripherals|\bconnect\s*\(|openL2CAPChannel|showBluetoothAccessoryPicker|requestAccess|sendCommand|sendBytes/;

describe('iOS no-send guard', () => {
  it('scans every Swift file in the motor module', () => {
    expect(swift.map(([f]) => f)).toContain('PlotdeckMotorDiagnosticsModule.swift');
  });

  it('no iOS source can open a session, connect, pair or write', () => {
    for (const [file, source] of swift) expect(source, file).not.toMatch(IOS_SEND_SURFACE);
  });

  it('the guard pattern catches each send surface it names', () => {
    for (const planted of ['EASession(accessory: a, forProtocol: p)', 'session.outputStream', 'peripheral.writeValue(d, for: c, type: .withResponse)', 'CBCentralManager(delegate: self, queue: nil)', 'central.connect(p)', 'stream.write(buf, maxLength: 4)']) {
      expect(planted).toMatch(IOS_SEND_SURFACE);
    }
  });

  it('the iOS inspector reports classic SPP unsupported from a compile-time API check, not a constant claim', () => {
    const [, source] = swift.find(([f]) => f === 'PlotdeckMotorDiagnosticsModule.swift')!;
    expect(source).toContain('AsyncFunction("inspectCapability")');
    expect(source).toContain('#if canImport(IOBluetooth)');
    expect(source).toContain('CBManager.authorization');
    expect(source).toContain('EAAccessoryManager.shared().connectedAccessories');
    expect(source).not.toMatch(/"classicSpp":\s*\[/); // no literal result bypassing classicSpp()
  });
});

describe('the rest of the app does not depend on the iPhone result', () => {
  function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
    );
  }

  it('only the motor screen reads the iPhone inspector', () => {
    const users = [...sources(join(mobile, 'app')), ...sources(join(mobile, 'src'))]
      .filter((file) => /inspectIphoneCapability|IphoneCapabilityPanel|iphoneCapability'/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(mobile, file))
      .sort();
    expect(users).toEqual(['app/boat/motor.tsx', 'src/ui/IphoneCapabilityPanel.tsx']);
  });

  it('the motor screen never disables or hides other controls on the iPhone result', () => {
    const screen = readFileSync(join(mobile, 'app/boat/motor.tsx'), 'utf8');
    expect(screen).not.toMatch(/iphone\??\.\w+\.outcome/);
    expect(screen).toContain('<IphoneCapabilityPanel result={iphone}');
  });
});

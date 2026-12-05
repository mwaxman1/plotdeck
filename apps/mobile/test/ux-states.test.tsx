import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { presentBuildMode } from '../src/buildmode';
import { PALETTES } from '../src/theme/palette';
import { findRealCoordinates, UX_STATES } from './fixtures/ux-states';

// react-native cannot load under node; host components become plain tags the walker below reads.
vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Modal: 'Modal',
  TextInput: 'TextInput',
  StyleSheet: { create: <T,>(s: T) => s, hairlineWidth: 1 },
  AccessibilityInfo: { isReduceMotionEnabled: () => Promise.resolve(false), addEventListener: () => ({ remove: () => {} }) },
  useWindowDimensions: () => ({ width: 360, height: 780, scale: 3, fontScale: 1 }),
}));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
// Shallow render: state keeps its initial value (the StatusRegion sheet stays closed).
vi.mock('react', async (importOriginal) => (await import('./support/shallowReact')).shallowReact(importOriginal));
vi.mock('expo-router', () => ({ router: { push: () => {} } }));

const { Notice, Row } = await import('../src/ui/Blocks');
const { StatusRegion } = await import('../src/ui/StatusRegion');

interface Rendered {
  readonly texts: string[];
  readonly labels: string[];
  readonly colors: string[];
}

/** Expands function components and collects Text content, accessibility labels and text colors. */
function render(node: ReactNode, out: Rendered = { texts: [], labels: [], colors: [] }): Rendered {
  if (Array.isArray(node)) node.forEach((child) => render(child as ReactNode, out));
  else if (typeof node === 'string' || typeof node === 'number') out.texts.push(String(node));
  else if (isValidElement(node)) {
    const props = node.props as Record<string, unknown>;
    if (typeof node.type === 'function') return render((node.type as (p: unknown) => ReactNode)(props), out);
    if (typeof props['accessibilityLabel'] === 'string') out.labels.push(props['accessibilityLabel']);
    if (node.type === 'Text') {
      const color = [props['style']].flat(3).map((s) => (s as { color?: string } | null)?.color).filter(Boolean).at(-1);
      if (typeof color === 'string') out.colors.push(color);
      out.texts.push([props['children']].flat().join(''));
    } else render(props['children'] as ReactNode, out);
  }
  return out;
}

/** A bare numeric placeholder (0, 0.0, -1) standing in for an unknown value. */
const NUMERIC_PLACEHOLDER = /(^|[\s:(])(-1|0(\.0+)?)(?=$|[\s,%)])/;

const palette = PALETTES.day;
const KINDS = Object.keys(UX_STATES) as (keyof typeof UX_STATES)[];

const BLOCKS = {
  Row: (f: (typeof UX_STATES)[keyof typeof UX_STATES]) => render(<Row label="Value" value={f.state} palette={palette} />),
  Notice: (f: (typeof UX_STATES)[keyof typeof UX_STATES]) => render(<Notice text={f.state} palette={palette} />),
  StatusRegion: (f: (typeof UX_STATES)[keyof typeof UX_STATES]) =>
    render(<StatusRegion mode={presentBuildMode(f.status.variant)} inputs={f.status.inputs} palette={palette} />),
} as const;

describe('UX state fixture catalog', () => {
  it('covers exactly the five states', () => {
    expect(KINDS).toEqual(['loading', 'unavailable', 'stale', 'failed', 'simulated']);
    for (const kind of KINDS) expect(UX_STATES[kind].state.kind).toBe(kind);
  });

  it('carries no real-looking Outer Banks coordinate', () => {
    expect(findRealCoordinates(UX_STATES)).toEqual([]);
  });

  it('the coordinate guard catches a planted OBX position, as object or as text', () => {
    expect(findRealCoordinates({ a: [{ position: { lat: 35.25, lon: -75.53 } }] })).toHaveLength(1);
    expect(findRealCoordinates({ value: '35 15.0 N 075 32.0 W' })).toHaveLength(1);
    expect(findRealCoordinates({ position: { lat: 0.5, lon: 0.5 }, value: '0.5, 0.5' })).toEqual([]);
  });
});

describe.each(Object.keys(BLOCKS) as (keyof typeof BLOCKS)[])('%s renders every UX state honestly', (block) => {
  it.each(KINDS)('%s', (kind) => {
    const fixture = UX_STATES[kind];
    const out = BLOCKS[block](fixture);
    const text = out.texts.join(' | ');
    const expected = block === 'StatusRegion' ? fixture.status.expected : fixture.expected;
    expect(text).toContain(expected);
    expect(text).not.toMatch(NUMERIC_PLACEHOLDER);
    for (const t of out.texts) expect(t, `bare placeholder "${t}"`).not.toMatch(/^(-1|0|0\.0+)$/);
  });
});

describe('state-specific rendering', () => {
  it('stale shows the real age label with the cached value, in the warning color', () => {
    const out = render(<Row label="Wind" value={UX_STATES.stale.state} palette={palette} />);
    expect(out.texts).toContain('STALE 34m · SYNTHETIC-FIXTURE');
    expect(out.colors).toContain(palette.warning);
  });

  it('failed shows the failure class in the error color and a Retry control only when a retry exists', () => {
    const plain = render(<Notice text={UX_STATES.failed.state} palette={palette} />);
    expect(plain.texts).toContain('FAILED: offline');
    expect(plain.colors).toContain(palette.error);
    expect(plain.labels).not.toContain('Retry');
    const retry = render(<Notice text={{ kind: 'failed', failure: 'offline', retry: () => {} }} palette={palette} />);
    expect(retry.labels).toContain('Retry');
  });

  it('simulated is unmissable: uppercase SIMULATED word in the warning color, never a bare value', () => {
    for (const out of [
      render(<Row label="Position" value={UX_STATES.simulated.state} palette={palette} />),
      render(<Notice text={UX_STATES.simulated.state} palette={palette} />),
    ]) {
      expect(out.texts.join(' ')).toContain('SIMULATED · 0.5, 0.5');
      expect(out.colors).toContain(palette.warning);
    }
  });

  it('unavailable without a reason shows —, never 0', () => {
    const out = render(<Row label="Phone battery" value={{ kind: 'unavailable' }} palette={palette} />);
    expect(out.texts).toContain('—');
    expect(out.labels).toContain('Phone battery: —');
  });

  it('StatusRegion marks failed and expired positions as problems (warning color)', () => {
    for (const position of [
      { kind: 'failed', failure: 'location service error' },
      { kind: 'fix', ageMs: 60 * 60_000 },
    ] as const) {
      const out = render(<StatusRegion mode={presentBuildMode('preview-live')} inputs={{ batteryLevel: null, position }} palette={palette} />);
      expect(out.colors).toContain(palette.warning);
    }
  });

  it('plain string values still render unchanged', () => {
    expect(render(<Row label="Name" value="Test mark" palette={palette} />).texts).toContain('Test mark');
  });
});

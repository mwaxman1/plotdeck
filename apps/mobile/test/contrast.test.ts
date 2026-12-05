import { describe, expect, it } from 'vitest';
import { PALETTES, type Palette, type PaletteName } from '../src/theme/palette';

type Token = Exclude<keyof Palette, 'name'>;

/** WCAG 2.x relative luminance of a #RRGGBB color. */
function luminance(hex: string): number {
  const weights = [0.2126, 0.7152, 0.0722];
  let total = 0;
  for (let i = 0; i < 3; i++) {
    const c = Number.parseInt(hex.slice(i * 2 + 1, i * 2 + 3), 16) / 255;
    total += (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)) * weights[i]!;
  }
  return total;
}

/** WCAG 2.x contrast ratio, measured rather than assumed. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Text the UI renders on a background (WCAG 1.4.3, AA body text: 4.5:1). */
const TEXT_PAIRS: ReadonlyArray<[string, Token, Token]> = [
  ['body text on canvas', 'text', 'canvas'],
  ['body text on panel/card', 'text', 'panel'],
  ['secondary/label text on canvas', 'secondary', 'canvas'],
  ['secondary/label text on panel/card', 'secondary', 'panel'],
  ['accent text (route eyebrow) on canvas', 'accent', 'canvas'],
  ['accent text (active tab, DEVICE-TESTED badge) on panel', 'accent', 'panel'],
  ['warning text (STALE/SIMULATED, caution badge) on canvas', 'warning', 'canvas'],
  ['warning text (status-rail POS, caution badge) on panel', 'warning', 'panel'],
  ['error text (FAILED, UNSUPPORTED badge) on canvas', 'error', 'canvas'],
  ['error text (FAILED, UNSUPPORTED badge) on panel', 'error', 'panel'],
  ['primary button label on accent fill', 'accentText', 'accent'],
  ['simulated banner text on banner', 'bannerText', 'bannerBg'],
];

/** Status glyphs, control edges and chart marks (WCAG 1.4.11, non-text: 3:1). */
const GLYPH_PAIRS: ReadonlyArray<[string, Token, Token]> = [
  ['primary button fill vs canvas', 'accent', 'canvas'],
  ['primary button fill / selected option edge vs panel', 'accent', 'panel'],
  ['danger button edge / no-go mark vs panel', 'error', 'panel'],
  ['no-go mark vs chart sheet', 'error', 'canvas'],
  ['warning glyph / draft line vs chart sheet', 'warning', 'canvas'],
  ['warning glyph (status rail) vs panel', 'warning', 'panel'],
  ['input border / disabled edge / track line vs canvas', 'secondary', 'canvas'],
  ['input border / disabled edge / info glyph vs panel', 'secondary', 'panel'],
  ['own-ship ring / default mark vs chart sheet', 'text', 'canvas'],
  ['banner surface vs canvas', 'bannerBg', 'canvas'],
  ['banner glyph on banner', 'bannerText', 'bannerBg'],
];

const NAMES: readonly PaletteName[] = ['day', 'night'];
const cases = (pairs: ReadonlyArray<[string, Token, Token]>, min: number) =>
  NAMES.flatMap((p) => pairs.map(([name, fg, bg]) => [`${p}: ${name} (${fg} on ${bg})`, PALETTES[p][fg], PALETTES[p][bg], min] as const));

describe('measured WCAG contrast on both palettes', () => {
  it.each([...cases(TEXT_PAIRS, 4.5), ...cases(GLYPH_PAIRS, 3)])('%s', (name, fg, bg, min) => {
    const ratio = contrast(fg, bg);
    expect(ratio, `${name} measures ${ratio.toFixed(2)}:1, needs ${min}:1`).toBeGreaterThanOrEqual(min);
  });

  it('every palette color token is measured in at least one pair', () => {
    const measured = new Set([...TEXT_PAIRS, ...GLYPH_PAIRS].flatMap(([, fg, bg]) => [fg, bg]));
    const tokens = Object.keys(PALETTES.day).filter((k) => k !== 'name');
    expect(tokens.filter((t) => !measured.has(t as Token))).toEqual([]);
  });

  it('reproduces the spec-checked ratios for text on canvas', () => {
    expect(contrast(PALETTES.day.text, PALETTES.day.canvas)).toBeCloseTo(16.02, 2);
    expect(contrast(PALETTES.night.text, PALETTES.night.canvas)).toBeCloseTo(15.75, 2);
  });

  it('records the measured ratios for the report', () => {
    for (const [name, fg, bg] of [...TEXT_PAIRS, ...GLYPH_PAIRS]) {
      console.log(`${name} | ${contrast(PALETTES.day[fg], PALETTES.day[bg]).toFixed(2)} | ${contrast(PALETTES.night[fg], PALETTES.night[bg]).toFixed(2)}`);
    }
  });
});

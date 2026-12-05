import { describe, expect, it } from 'vitest';
import {
  PALETTES,
  STATUS_FONT_SIZE,
  TAB_LABEL_FONT_SIZE,
  TOUCH_TARGET,
} from '../src/theme/palette';

/** Measured WCAG ratios for every pair the UI uses live in contrast.test.ts. */
describe('palette constants match the spec', () => {
  it('day palette hex values are exactly as specified', () => {
    const day = PALETTES.day;
    expect(day.canvas).toBe('#F1F3F2');
    expect(day.panel).toBe('#FBFCFB');
    expect(day.text).toBe('#14181B');
    expect(day.secondary).toBe('#454C52');
    expect(day.accent).toBe('#0A5CA8');
    expect(day.warning).toBe('#8A5600');
    expect(day.error).toBe('#B3261E');
  });

  it('night palette hex values are exactly as specified', () => {
    const night = PALETTES.night;
    expect(night.canvas).toBe('#0F1315');
    expect(night.panel).toBe('#171D20');
    expect(night.text).toBe('#E9ECEF');
    expect(night.secondary).toBe('#A9B2B9');
    expect(night.accent).toBe('#6CB6FF');
    expect(night.warning).toBe('#E8A83E');
    expect(night.error).toBe('#FF7A6B');
  });
});

describe('spec minimums for readable type and touch targets', () => {
  it('status chip label/value and tab label font sizes are at least 12sp', () => {
    expect(STATUS_FONT_SIZE).toBeGreaterThanOrEqual(12);
    expect(TAB_LABEL_FONT_SIZE).toBeGreaterThanOrEqual(12);
  });

  it('the touch-target constant is at least 48dp', () => {
    expect(TOUCH_TARGET).toBeGreaterThanOrEqual(48);
  });
});

describe('bottom tabs at large font scale (S22 200%, 2026-11-26)', () => {
  it('keeps the framework height at 1x and grows by the extra label line above it, plus the inset', async () => {
    const { tabBarHeight, TAB_BAR_BASE_HEIGHT, TAB_LABEL_LINE_HEIGHT } = await import('../src/theme/palette');
    expect(tabBarHeight(1, 48)).toBeUndefined();
    expect(tabBarHeight(2, 0)).toBe(TAB_BAR_BASE_HEIGHT + TAB_LABEL_LINE_HEIGHT);
    expect(tabBarHeight(2, 48)).toBe(TAB_BAR_BASE_HEIGHT + TAB_LABEL_LINE_HEIGHT + 48);
    expect(tabBarHeight(1.4, 48)).toBe(Math.ceil(TAB_BAR_BASE_HEIGHT + TAB_LABEL_LINE_HEIGHT * 0.4 + 48));
  });

  it('shrinks a label to fit its tab instead of cutting it, and never caps font scaling', async () => {
    const { readFileSync } = await import('node:fs');
    const layout = readFileSync(new URL('../app/(tabs)/_layout.tsx', import.meta.url), 'utf8');
    expect(layout).toContain('adjustsFontSizeToFit');
    expect(layout).toContain('minimumFontScale={TAB_LABEL_MIN_FIT}');
    expect(layout).toContain('tabBarLabel: tabLabel,');
    expect(layout).toContain('const height = tabBarHeight(fontScale, insets.bottom);');
    expect(layout).not.toContain('maxFontSizeMultiplier');
    expect(layout).not.toContain('allowFontScaling={false}');
  });
});

describe('label-value rows at large font scale (S22 200%, 2026-11-27)', () => {
  it('stacks a long value always, and every row from 1.5x', async () => {
    const { rowStacks } = await import('../src/ui/rowLayout');
    expect(rowStacks('NONE', 1)).toBe(false);
    expect(rowStacks('NONE', 1.4)).toBe(false);
    expect(rowStacks('NONE', 1.5)).toBe(true);
    expect(rowStacks('NONE', 2)).toBe(true);
    expect(rowStacks('x'.repeat(28), 1)).toBe(false);
    expect(rowStacks('x'.repeat(29), 1)).toBe(true);
  });

  it('is what Row uses', async () => {
    const { readFileSync } = await import('node:fs');
    const blocks = readFileSync(new URL('../src/ui/Blocks.tsx', import.meta.url), 'utf8');
    expect(blocks).toContain('const stacked = rowStacks(value, fontScale);');
  });

  it('moves the NOT AVAILABLE chip under the action label from 1.5x', async () => {
    const { chipStacks } = await import('../src/ui/rowLayout');
    expect(chipStacks(1)).toBe(false);
    expect(chipStacks(1.4)).toBe(false);
    expect(chipStacks(1.5)).toBe(true);
    expect(chipStacks(2)).toBe(true);
    const { readFileSync } = await import('node:fs');
    const blocks = readFileSync(new URL('../src/ui/Blocks.tsx', import.meta.url), 'utf8');
    expect(blocks).toContain('const chipBelow = chipStacks(fontScale);');
    expect(blocks).toContain('{chipBelow ? null : chip}');
    expect(blocks).toContain('{chipBelow ? <View style={styles.chipBelow}>{chip}</View> : null}');
  });
});

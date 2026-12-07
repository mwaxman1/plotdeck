/** Two named palettes with contrast-checked colors (see test/theme.test.ts for measured WCAG ratios). */
export type PaletteName = 'day' | 'night';

export interface Palette {
  readonly name: PaletteName;
  readonly canvas: string;
  readonly panel: string;
  readonly text: string;
  readonly secondary: string;
  readonly accent: string;
  /** readable text/icon on the filled primary action */
  readonly accentText: string;
  readonly warning: string;
  readonly error: string;
  /** persistent banner (simulated mode) pair */
  readonly bannerBg: string;
  readonly bannerText: string;
}

export const PALETTES = {
  day: {
    name: 'day',
    canvas: '#F1F3F2',
    panel: '#FBFCFB',
    text: '#14181B',
    secondary: '#454C52',
    accent: '#0A5CA8',
    accentText: '#FFFFFF',
    warning: '#8A5600',
    error: '#B3261E',
    bannerBg: '#8A5600',
    bannerText: '#FFFFFF',
  },
  night: {
    name: 'night',
    canvas: '#0F1315',
    panel: '#171D20',
    text: '#E9ECEF',
    secondary: '#A9B2B9',
    accent: '#6CB6FF',
    accentText: '#0F1315',
    warning: '#E8A83E',
    error: '#FF7A6B',
    bannerBg: '#E8A83E',
    bannerText: '#0F1315',
  },
} as const satisfies Record<PaletteName, Palette>;

/** Spacing tokens: 4/8/12/16/20/24/32/40/48/64 */
export const SPACE = { s4: 4, s8: 8, s12: 12, s16: 16, s20: 20, s24: 24, s32: 32, s40: 40, s48: 48, s64: 64 } as const;
/** 16dp side gutters */
export const GUTTER = SPACE.s16;
/** 8dp gaps between related controls */
export const CONTROL_GAP = SPACE.s8;
/** 24dp gaps between content zones */
export const ZONE_GAP = SPACE.s24;
/** minimum touch target for every interactive control */
export const TOUCH_TARGET = SPACE.s48;

export const FONT = {
  label: 'Inter_400Regular',
  labelSemibold: 'Inter_600SemiBold',
  mono: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
} as const;

/** Status chip label/value size; the spec floor is 12sp and this IS the floor. */
export const STATUS_FONT_SIZE = 12;
export const STATUS_LINE_HEIGHT = 16;
/** Bottom tab label size; the spec floor is 12sp and this IS the floor. */
export const TAB_LABEL_FONT_SIZE = 12;
export const TAB_LABEL_LINE_HEIGHT = 16;
/** The framework's default bottom-tab height before the safe-area inset (react-navigation, UIKit layout). */
export const TAB_BAR_BASE_HEIGHT = 49;
/** Large type shrinks a tab label to fit its width, never below this share of its scaled size. */
export const TAB_LABEL_MIN_FIT = 0.6;

/**
 * Bottom-tab height for an OS font scale. At 1× the framework default stands (undefined). Above it
 * the bar grows by the label's extra line height, plus the bottom inset, so a scaled label is not
 * clipped by the bar or drawn under the system navigation bar (S22, 200%, 2026-11-26).
 */
export function tabBarHeight(fontScale: number, bottomInset: number): number | undefined {
  if (!(fontScale > 1)) return undefined;
  return Math.ceil(TAB_BAR_BASE_HEIGHT + TAB_LABEL_LINE_HEIGHT * (fontScale - 1) + bottomInset);
}

/**
 * Bottom-tab glyphs: the focused tab swaps to the FILLED Ionicon, so selection is
 * never color-only (marine/glare requirement). Both glyphs of every pair are
 * verified against the installed glyphmap in test/icons.test.ts.
 */
export const TAB_ICONS = {
  chart: { focused: 'map', inactive: 'map-outline' },
  trips: { focused: 'flag', inactive: 'flag-outline' },
  library: { focused: 'folder-open', inactive: 'folder-open-outline' },
  crew: { focused: 'people', inactive: 'people-outline' },
  boat: { focused: 'boat', inactive: 'boat-outline' },
} as const;

export function parsePaletteName(raw: unknown): PaletteName {
  return raw === 'night' ? 'night' : 'day';
}

/** Behind a sheet: black at 42% (docs/ux 00-CANON §3 `surface.scrim`). The one colour outside the palette. */
export const SCRIM = 'rgba(0, 0, 0, 0.42)';

/**
 * Recorded-sonar intensity ramp `sonar.0–3`: four relative-intensity buckets, darkest to
 * brightest. It encodes intensity only and no depth; its legend line says so.
 */
export const SONAR_RAMP = ['#152535', '#38769C', '#7AB9C4', '#F0D778'] as const;

/** Radii (docs/ux 00-CANON §3): chip 4 · control 12 · panel 18 · sheet 24. */
export const RADIUS = { chip: 4, control: 12, panel: 18, sheet: 24 } as const;

/** Motion tokens in ms: press, sheet, camera settle, camera follow. */
export const MOTION = { press: 120, sheet: 200, settle: 300, follow: 500 } as const;

/** Type roles (docs/ux 00-CANON §4), size / line height in sp. */
export const TYPE = {
  display: { fontSize: 30, lineHeight: 36, fontFamily: 'JetBrainsMono_500Medium' },
  title: { fontSize: 20, lineHeight: 26, fontFamily: 'Inter_600SemiBold' },
  section: { fontSize: 17, lineHeight: 24, fontFamily: 'Inter_600SemiBold' },
  body: { fontSize: 15, lineHeight: 22, fontFamily: 'Inter_400Regular' },
  data: { fontSize: 14, lineHeight: 20, fontFamily: 'JetBrainsMono_500Medium' },
  label: { fontSize: 13, lineHeight: 18, fontFamily: 'Inter_600SemiBold' },
  micro: { fontSize: 12, lineHeight: 16, fontFamily: 'Inter_600SemiBold' },
} as const;

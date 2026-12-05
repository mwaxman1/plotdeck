import { createContext, useContext } from 'react';

/**
 * Density modes (docs/ux 00-CANON §4, 03 §9). A mode changes size, spacing and how much is
 * shown. It never changes what a control does, its label, its position class or the meaning
 * of a colour (rule R16).
 */
export const DENSITY_MODES = ['PLANNING', 'FISHING', 'UNDERWAY'] as const;
export type DensityMode = (typeof DENSITY_MODES)[number];

export interface DensityTokens {
  readonly mode: DensityMode;
  /** minimum touch target, dp */
  readonly minTarget: number;
  /** the filled primary action's height, dp */
  readonly primaryHeight: number;
  /** list row minimum height, dp */
  readonly listRow: number;
  readonly body: { readonly fontSize: number; readonly lineHeight: number };
  readonly data: { readonly fontSize: number; readonly lineHeight: number };
  /** chart tool column size */
  readonly chartTools: 5 | 3 | 2;
  /** secondary explanations are shown inline (true) or behind `Details` */
  readonly explanations: boolean;
}

export const DENSITY: Readonly<Record<DensityMode, DensityTokens>> = {
  PLANNING: { mode: 'PLANNING', minTarget: 48, primaryHeight: 56, listRow: 64, body: { fontSize: 15, lineHeight: 22 }, data: { fontSize: 14, lineHeight: 20 }, chartTools: 5, explanations: true },
  FISHING: { mode: 'FISHING', minTarget: 64, primaryHeight: 64, listRow: 72, body: { fontSize: 17, lineHeight: 24 }, data: { fontSize: 18, lineHeight: 24 }, chartTools: 3, explanations: false },
  UNDERWAY: { mode: 'UNDERWAY', minTarget: 72, primaryHeight: 72, listRow: 72, body: { fontSize: 17, lineHeight: 24 }, data: { fontSize: 30, lineHeight: 36 }, chartTools: 2, explanations: false },
};

/** Status sheet `CONTROLS` row value for each mode (docs/ux 07 §3). */
export const DENSITY_LABEL: Readonly<Record<DensityMode, string>> = {
  PLANNING: 'standard',
  FISHING: 'large (trip active)',
  UNDERWAY: 'underway',
};

/**
 * How the mode is chosen (03 §9): `PLANNING` by default; `FISHING` while a trip is active
 * unless the user switched off large targets; `UNDERWAY` only when the user chose it.
 */
export function densityFor(input: { readonly tripActive: boolean; readonly largeTargets: boolean; readonly underway: boolean }): DensityMode {
  if (input.underway) return 'UNDERWAY';
  return input.tripActive && input.largeTargets ? 'FISHING' : 'PLANNING';
}

export const DensityContext = createContext<DensityTokens>(DENSITY.PLANNING);

export function useDensity(): DensityTokens {
  return useContext(DensityContext);
}

import { SONAR_RAMP } from '../theme/palette';

/** Eyebrow above the waterfall: the picture is an imported recording (docs/ux 05 Recorded sonar). */
export const RECORDED_EYEBROW = 'RECORDED · not live';
export const LEGEND_LINE = 'Shades are relative intensity. No depth is read from this picture.';

/** One entry per intensity bucket (waterfall.ts: value / 64, capped at 3). Words, not colour alone. */
export const LEGEND_STEPS = ['Lowest', 'Low', 'High', 'Highest'] as const;
export const LEGEND = LEGEND_STEPS.map((label, bucket) => ({ label, color: SONAR_RAMP[bucket]! }));

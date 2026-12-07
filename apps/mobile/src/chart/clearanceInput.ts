import { dimensionFieldText, formatDimension, parseDimensionInput } from '../boatProfile';
import type { DepthUnit } from '../settings';

/** Largest clearance the screen accepts, in metres: well past any recreational draft. */
export const CLEARANCE_MAX_M = 30;

export const HULL_DRAFT_UNKNOWN_HINT = 'Hull draft unknown — enter one, or set it in Boat settings.';

/** The field's first text: the boat's hull draft in the user's depth unit, or empty when it is unknown (D10). */
export const clearancePrefill = (hullDraftM: number | null, unit: DepthUnit): string => dimensionFieldText(hullDraftM, unit);

export const clearanceLabel = (unit: DepthUnit): string =>
  `Required clearance below the sounding datum (${unit === 'ft' ? 'feet' : 'metres'})`;

export type ClearanceInput = { readonly ok: true; readonly metres: number } | { readonly ok: false; readonly error: string };

/** The typed number is in the user's depth unit; the screening always runs in metres. */
export function parseClearance(text: string, unit: DepthUnit): ClearanceInput {
  const r = parseDimensionInput(text, unit, CLEARANCE_MAX_M);
  if (!r.ok) return r;
  return r.metres === null ? { ok: false, error: 'Enter a clearance above 0, or set the hull draft in Boat settings.' } : { ok: true, metres: r.metres };
}

/** Under the field: where a prefilled number came from, or the metre equivalent of what is typed. */
export function clearanceHint(input: { readonly hullDraftM: number | null; readonly text: string; readonly unit: DepthUnit }): string {
  const { hullDraftM, text, unit } = input;
  if (hullDraftM === null) return HULL_DRAFT_UNKNOWN_HINT;
  if (text === clearancePrefill(hullDraftM, unit)) return `Prefilled from your hull draft, ${formatDimension(hullDraftM, unit)}. Change it if you need a different margin.`;
  const r = parseClearance(text, unit);
  return r.ok && unit === 'ft' ? `Metre equivalent: ${formatDimension(r.metres, 'm')}.` : '';
}

/** The number a screening used, with its unit, shown beside the result. */
export const clearanceUsed = (metres: number, unit: DepthUnit): string =>
  `Clearance used: ${formatDimension(metres, unit)} below the sounding datum.`;

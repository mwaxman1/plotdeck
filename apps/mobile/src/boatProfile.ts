import type { DepthUnit } from './settings';

/** Hull and air draft, stored as metres (nullable: blank means unknown, decision D10). */
export const HULL_DRAFT_MAX_M = 5;
export const AIR_DRAFT_MAX_M = 30;
export const DIMENSION_LIMITS_M = { hull: HULL_DRAFT_MAX_M, air: AIR_DRAFT_MAX_M } as const;
export type DimensionKind = keyof typeof DIMENSION_LIMITS_M;

const M_PER_FT = 0.3048;
const toMetres = (value: number, unit: DepthUnit) => Math.round((unit === 'ft' ? value * M_PER_FT : value) * 1000) / 1000;
const fromMetres = (m: number, unit: DepthUnit) => (unit === 'ft' ? m / M_PER_FT : m);
const trimmed = (n: number) => n.toFixed(2).replace(/\.?0+$/, '');

/** Trust boundary for a stored value: a finite number above 0 and at most `max`, else unknown (null). */
export function validMetres(raw: unknown, max: number): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw <= max ? raw : null;
}

export type DimensionInput = { readonly ok: true; readonly metres: number | null } | { readonly ok: false; readonly error: string };

/** Text typed in the user's depth unit. Blank is unknown; anything else must be a plain positive number within the bound. */
export function parseDimensionInput(text: string, unit: DepthUnit, max: number): DimensionInput {
  const t = text.trim().replace(',', '.');
  if (t === '') return { ok: true, metres: null };
  const limit = `${trimmed(fromMetres(max, unit))} ${unit}`;
  const error = `Enter a number above 0 and up to ${limit}, or leave blank for unknown.`;
  if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error };
  const metres = validMetres(toMetres(Number(t), unit), max);
  return metres === null ? { ok: false, error } : { ok: true, metres };
}

/** Text for an edit field in the user's depth unit; blank when unknown. */
export const dimensionFieldText = (metres: number | null, unit: DepthUnit): string => (metres === null ? '' : trimmed(fromMetres(metres, unit)));

/** `unknown`, or the value in the user's unit with the metre value beside it. */
export function formatDimension(metres: number | null, unit: DepthUnit): string {
  if (metres === null) return 'unknown';
  return unit === 'm' ? `${trimmed(metres)} m` : `${trimmed(fromMetres(metres, unit))} ${unit} (${trimmed(metres)} m)`;
}

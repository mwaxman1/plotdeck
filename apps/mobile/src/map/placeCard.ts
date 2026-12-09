import type { PointProps } from '../chartData';
import type { BaseLayerId } from './baseLayers';
import type { SearchKind } from './mapSearch';

/**
 * Pure decisions behind the place card (the bar shown for a dropped pin, a search result or one
 * tapped mark or catch). No React, no storage, no network.
 */

export type PinKind = SearchKind | 'pin';

/**
 * One own mark or catch tapped with no chart object under it gets the place card. Anything else
 * (an overlap, a route point, a crew boat, chart objects under the tap) stays the chooser list,
 * so a tap never silently picks one of several things.
 */
export function soleOwnPick(picked: readonly PointProps[], chartHits: number): (PointProps & { kind: 'mark' | 'catch' }) | null {
  const only = picked.length === 1 && chartHits === 0 ? picked[0]! : null;
  return only !== null && (only.kind === 'mark' || only.kind === 'catch') ? (only as PointProps & { kind: 'mark' | 'catch' }) : null;
}

export type PinTarget =
  | { readonly pathname: '/mark/[id]'; readonly params: { readonly id: string } }
  | { readonly pathname: '/catch/[id]'; readonly params: { readonly id: string } }
  | { readonly pathname: '/route/[id]'; readonly params: { readonly id: string } }
  | { readonly pathname: '/chart/feature/[fid]'; readonly params: { readonly fid: string } };

/** The detail screen a pin opens: only a pin that stands on a saved item or chart object has one. */
export function pinTarget(kind: PinKind, ref: string | undefined): PinTarget | null {
  if (ref === undefined || ref === '') return null;
  if (kind === 'mark') return { pathname: '/mark/[id]', params: { id: ref } };
  if (kind === 'catch') return { pathname: '/catch/[id]', params: { id: ref } };
  if (kind === 'route') return { pathname: '/route/[id]', params: { id: ref } };
  if (kind === 'chart') return { pathname: '/chart/feature/[fid]', params: { fid: ref } };
  return null;
}

/**
 * The blank plotting sheet is the default and fetches nothing, so a first run shows an empty
 * page. Point at the map types only then: nothing plotted, no chart pack, still on the sheet.
 */
export function firstRunMapHint(input: { readonly hasData: boolean; readonly pack: boolean; readonly base: BaseLayerId }): boolean {
  return !input.hasData && !input.pack && input.base === 'sheet';
}

/** Rows of two for the bar's button grids; an odd last item gets its own row. */
export function pairs<T>(items: readonly T[]): readonly (readonly T[])[] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return rows;
}

export const LIBRARY_TABS = ['Routes', 'Marks', 'Catches', 'Trips', 'Deleted'] as const;
export type LibraryTab = (typeof LIBRARY_TABS)[number];

/** Date range and tag filters apply to marks and catches only. */
export function isFilterable(tab: LibraryTab): boolean {
  return tab === 'Marks' || tab === 'Catches';
}

/**
 * The one primary action of a segment (F-FSH-05): `New route` on Routes, `New mark by
 * coordinates` on Marks, none elsewhere. Import and Export GPX are always present and are
 * not segment actions.
 */
export type SegmentAction = 'new-route' | 'new-mark';
export function segmentAction(tab: LibraryTab): SegmentAction | null {
  if (tab === 'Routes') return 'new-route';
  if (tab === 'Marks') return 'new-mark';
  return null;
}

export const SEGMENT_ACTION_LABEL: Readonly<Record<SegmentAction, string>> = {
  'new-route': 'New route',
  'new-mark': 'New mark by coordinates',
};

/**
 * Empty-state heading. A library that is simply empty says `No <segment> yet`; one that
 * the search or filters emptied says so, so the user clears the narrowing rather than
 * concluding nothing was saved.
 */
export function emptyHeading(tab: LibraryTab, query: string, filtered: boolean): string {
  const name = tab.toLowerCase();
  const q = query.trim();
  if (q === '' && !filtered) return `No ${name} yet`;
  return `No ${name} match${q === '' ? '' : ` “${q}”`}${filtered ? ' with these filters' : ''}`;
}

/** True when the list is empty because nothing was ever saved, not because of search or filters. */
export function trulyEmpty(query: string, filtered: boolean): boolean {
  return query.trim() === '' && !filtered;
}

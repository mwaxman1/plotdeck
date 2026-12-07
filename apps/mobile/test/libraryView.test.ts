import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { emptyHeading, isFilterable, LIBRARY_TABS, segmentAction, trulyEmpty } from '../src/libraryView';

describe('library segments', () => {
  it('has the five spec segments in order', () => {
    expect([...LIBRARY_TABS]).toEqual(['Routes', 'Marks', 'Catches', 'Trips', 'Deleted']);
  });
  it('gives one primary action to Routes and Marks only', () => {
    expect(segmentAction('Routes')).toBe('new-route');
    expect(segmentAction('Marks')).toBe('new-mark');
    for (const t of ['Catches', 'Trips', 'Deleted'] as const) expect(segmentAction(t)).toBeNull();
  });
  it('filters apply to Marks and Catches', () => {
    expect(LIBRARY_TABS.filter(isFilterable)).toEqual(['Marks', 'Catches']);
  });
  it('tells an empty library from a narrowed one', () => {
    expect(emptyHeading('Routes', '', false)).toBe('No routes yet');
    expect(emptyHeading('Marks', ' ledge ', false)).toBe('No marks match “ledge”');
    expect(emptyHeading('Catches', '', true)).toBe('No catches match with these filters');
    expect(trulyEmpty('', false)).toBe(true);
    expect(trulyEmpty('x', false)).toBe(false);
    expect(trulyEmpty('', true)).toBe(false);
  });
});

describe('Library screen layout (F-FSH-05, gap G17)', () => {
  const src = readFileSync(fileURLToPath(new URL('../app/(tabs)/library.tsx', import.meta.url)), 'utf8');
  const body = src.slice(src.indexOf('<Heading palette={palette}>Library'));
  const list = body.indexOf('{rows.map(');
  it('puts every action above the result list', () => {
    for (const label of ['label="Import GPX"', 'label="Export GPX"', 'label="Filters"', 'SEGMENT_ACTION_LABEL[action]']) {
      expect(body.indexOf(label), label).toBeGreaterThan(-1);
      expect(body.indexOf(label), label).toBeLessThan(list);
    }
  });
  it('keeps nothing but the footnote after the list', () => {
    expect(body.slice(list)).not.toContain('<AppButton');
  });
  it('collapses the filter fields until Filters is opened', () => {
    expect(src).toContain('useState(false)');
    expect(src).toMatch(/filtersOpen \? \(\s*<View style=\{styles\.tabs\}>\s*<View style=\{styles\.tab\}>\s*<Field label="From day"/);
  });
  it('the segment action is the one primary and appears once', () => {
    expect(src.match(/tone="primary"/g)).toHaveLength(1);
    expect(src).toContain('emptyOffersAction');
  });
  it('keeps the offline and sharing copy', () => {
    expect(src).toContain('Nothing leaves the phone unless you export or share it.');
    expect(src).toContain('Everything is stored on this phone and searchable offline.');
  });
});

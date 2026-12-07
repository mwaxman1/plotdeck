import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backLabel } from '../src/ui/backTarget';

const APP = join(__dirname, '../app');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []));

/** Stack screens: every route file outside the tab group, minus layouts and the two boot routes (no back by design). */
const stackScreens = files(APP)
  .map((f) => relative(APP, f))
  .filter((f) => !f.startsWith('(tabs)') && !f.endsWith('_layout.tsx') && f !== 'index.tsx' && f !== 'review.tsx');

describe('gap G7: every stack screen draws a back row', () => {
  it('finds the stack screens (guard against an empty scan)', () => {
    expect(stackScreens.length).toBeGreaterThanOrEqual(21);
  });

  it.each(stackScreens)('%s renders <BackRow> as the first child of every <Screen>', (file) => {
    const source = readFileSync(join(APP, file), 'utf8');
    const screens = [...source.matchAll(/<Screen(?: [^>]*)?>\n(.*)/g)];
    expect(screens.length).toBeGreaterThan(0);
    for (const [, next] of screens) expect(next).toMatch(/^\s*<BackRow to="[^"]+" palette=\{palette\} \/>$/);
  });
});

describe('the back row names where it really returns', () => {
  const tabs = (focused: string) => ({ name: '(tabs)', state: { index: 0, routes: [{ name: focused }] } });

  it('a screen opened from a tab names that tab', () => {
    expect(backLabel({ index: 1, routes: [tabs('library'), { name: 'catch/[id]' }] }, 'Trips')).toBe('Library');
    expect(backLabel({ index: 1, routes: [tabs('chart'), { name: 'catch/[id]' }] }, 'Trips')).toBe('Chart');
  });

  it('a screen opened from another stack screen names that screen', () => {
    expect(backLabel({ index: 2, routes: [tabs('boat'), { name: 'boat/motor' }, { name: 'boat/motor-diagnostics' }] }, 'Boat')).toBe('Motor panel');
  });

  it('no history, or an unknown previous route, falls back to the canonical parent', () => {
    expect(backLabel(undefined, 'Boat')).toBe('Boat');
    expect(backLabel({ index: 0, routes: [{ name: 'weather' }] }, 'Boat')).toBe('Boat');
    expect(backLabel({ index: 1, routes: [{ name: 'something-new' }, { name: 'weather' }] }, 'Boat')).toBe('Boat');
  });
});

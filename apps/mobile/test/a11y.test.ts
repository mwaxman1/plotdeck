import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SPACE, TOUCH_TARGET } from '../src/theme/palette';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? tsxFiles(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : [],
  );
}

type Tag = { file: string; line: number; name: string; props: string };

/** Opening JSX tags of `names`, props text included; `>` inside `{…}` or quotes does not end the tag. */
function openingTags(file: string, source: string, names: readonly string[]): Tag[] {
  const tags: Tag[] = [];
  const re = new RegExp(`<(${names.join('|')})(?=[\\s/>])`, 'g');
  for (let m = re.exec(source); m !== null; m = re.exec(source)) {
    let depth = 0;
    let quote: string | null = null;
    let i = m.index + m[0].length;
    for (; i < source.length; i++) {
      const ch = source[i]!;
      if (quote !== null) {
        if (ch === quote) quote = null;
      } else if (ch === '{') depth++;
      else if (ch === '}') depth--;
      else if (depth === 0 && (ch === '"' || ch === "'")) quote = ch;
      else if (depth === 0 && ch === '>') break;
    }
    tags.push({ file, line: source.slice(0, m.index).split('\n').length, name: m[1]!, props: source.slice(m.index + m[0].length, i) });
  }
  return tags;
}

/** The prop that becomes the screen-reader label: raw touchables need it directly; shared blocks forward theirs. */
const LABEL_PROP: Record<string, RegExp> = {
  Pressable: /\baccessibilityLabel=/,
  TouchableOpacity: /\baccessibilityLabel=/,
  TouchableHighlight: /\baccessibilityLabel=/,
  TouchableWithoutFeedback: /\baccessibilityLabel=/,
  TextInput: /\baccessibilityLabel=/,
  AppButton: /\blabel=/,
  ToolButton: /\blabel=/,
  OptionButton: /\blabel=/,
  ListRow: /\btitle=/,
};

const sources = [...tsxFiles(join(ROOT, 'app')), ...tsxFiles(join(ROOT, 'src/ui'))].map((f) => ({
  file: relative(ROOT, f),
  source: readFileSync(f, 'utf8'),
}));

function unlabelled(files: ReadonlyArray<{ file: string; source: string }>): string[] {
  return files.flatMap(({ file, source }) =>
    openingTags(file, source, Object.keys(LABEL_PROP))
      .filter((t) => !LABEL_PROP[t.name]!.test(t.props))
      .map((t) => `${t.file}:${t.line} <${t.name}> has no ${LABEL_PROP[t.name]!.source.replace(/\\b|=/g, '')}`),
  );
}

describe('every touchable carries a screen-reader label', () => {
  it('scans real controls (guard against a parser that finds nothing)', () => {
    const all = sources.flatMap(({ file, source }) => openingTags(file, source, Object.keys(LABEL_PROP)));
    expect(all.filter((t) => t.name === 'Pressable').length).toBeGreaterThanOrEqual(7);
    expect(all.filter((t) => t.name === 'AppButton').length).toBeGreaterThanOrEqual(30);
  });

  it('no Pressable/Touchable/TextInput/AppButton/ToolButton/OptionButton/ListRow lacks its label', () => {
    expect(unlabelled(sources)).toEqual([]);
  });

  it('shared blocks forward their label prop to accessibilityLabel', () => {
    const blocks = readFileSync(join(ROOT, 'src/ui/Blocks.tsx'), 'utf8');
    expect(blocks.match(/accessibilityLabel=\{label\}/g)?.length).toBe(4); // AppButton, ToolButton, OptionButton, Field's TextInput
    expect(blocks).toContain('accessibilityLabel={`${title}. ${stale === undefined ? \'\' : `${stale}. `}${subtitle}`}'); // ListRow
  });

  it('names file and line of an unlabelled control', () => {
    const src = 'const a = 1;\n<Pressable onPress={() => x > 1} style={s}>\n</Pressable>';
    expect(unlabelled([{ file: 'app/x.tsx', source: src }])).toEqual(['app/x.tsx:2 <Pressable> has no accessibilityLabel']);
  });
});

/** Resolve a style value written as a number or a palette size token. */
function size(expr: string): number {
  const tokens: Record<string, number> = { TOUCH_TARGET, ...Object.fromEntries(Object.entries(SPACE).map(([k, v]) => [`SPACE.${k}`, v])) };
  const n = tokens[expr] ?? Number(expr);
  if (Number.isNaN(n)) throw new Error(`unresolvable size ${expr}`);
  return n;
}

/** `key: { … }` bodies from a StyleSheet.create block (one level of nesting). */
function styleBodies(source: string): Map<string, string> {
  const sheet = source.slice(source.indexOf('StyleSheet.create('));
  return new Map([...sheet.matchAll(/^\s{2}(\w+): \{([^{}]*)\}/gm)].map((m) => [m[1]!, m[2]!]));
}

describe('48 dp minimum touch target on every shared touchable', () => {
  for (const file of ['src/ui/Blocks.tsx', 'src/ui/StatusRegion.tsx']) {
    it(`${file}: each Pressable style reaches ${TOUCH_TARGET} dp (or fills the screen)`, () => {
      const source = readFileSync(join(ROOT, file), 'utf8');
      const bodies = styleBodies(source);
      const tags = openingTags(file, source, ['Pressable']);
      expect(tags.length).toBeGreaterThan(0);
      const small = tags.filter((t) => {
        const keys = [...t.props.matchAll(/styles\.(\w+)/g)].map((m) => m[1]!);
        return !keys.some((k) => {
          const body = bodies.get(k) ?? '';
          if (/\bflex: 1\b/.test(body)) return true;
          const h = /\b(?:minHeight|height): ([\w.]+)/.exec(body);
          return h !== null && size(h[1]!) >= TOUCH_TARGET;
        });
      });
      expect(small.map((t) => `${t.file}:${t.line}`)).toEqual([]);
    });
  }
});

describe('200% text: Blocks text containers never have a fixed height', () => {
  it('no height constant below 56 dp in Blocks.tsx styles (minHeight only)', () => {
    const source = readFileSync(join(ROOT, 'src/ui/Blocks.tsx'), 'utf8');
    const fixed = [...source.matchAll(/(?<![A-Za-z])height: ([\w.]+)/g)]
      .filter((m) => size(m[1]!) < 56)
      .map((m) => `Blocks.tsx:${source.slice(0, m.index).split('\n').length} height: ${m[1]}`);
    expect(fixed).toEqual([]);
  });
});

describe('12sp floor (docs/ux 00-CANON §4): nothing renders below micro', () => {
  const all = [...tsxFiles(join(ROOT, 'app')), ...tsxFiles(join(ROOT, 'src'))];
  it('every literal fontSize in app/ and src/ is at least 12', () => {
    const small = all.flatMap((f) => {
      const source = readFileSync(f, 'utf8');
      return [...source.matchAll(/fontSize: (\d+(?:\.\d+)?)/g)]
        .filter((m) => Number(m[1]) < 12)
        .map((m) => `${relative(ROOT, f)}:${source.slice(0, m.index).split('\n').length} fontSize ${m[1]}`);
    });
    expect(small).toEqual([]);
  });
});

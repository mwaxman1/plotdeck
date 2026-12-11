import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Gate 1 of the design-system roadmap: app code takes every colour from the design system's PlotDeck
// brand theme (src/theme/design/, a pinned copy checked by tools/design_sync.mjs), never a raw hex value.
const ROOT = join(__dirname, '..');
const COPY = join(ROOT, 'src/theme/design');
const HEX = /['"`]#[0-9A-Fa-f]{3,8}\b/; // a colour string, not an issue number in a comment

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (path === COPY) return [];
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('no raw hex colours in app code', () => {
  it('src/, app/ and app.config.ts take colours from the design system copy', () => {
    const hits = [...files(join(ROOT, 'src')), ...files(join(ROOT, 'app')), join(ROOT, 'app.config.ts')].flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        .flatMap((line, i) => (HEX.test(line) ? [`${relative(ROOT, path)}:${i + 1}: ${line.trim()}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});

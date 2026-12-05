import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decideBootFlow, reviewPositionValue, rootDestination } from '../src/bootflow';
import type { LastSession } from '../src/db/repositories';

/** A prior session row with `open` still set — what a force-stop leaves behind. */
const uncleanSession: LastSession = {
  open: true,
  bootCount: 1,
  startedAt: '2026-09-23T00:00:00.000Z',
};

describe('root route registration', () => {
  it('registers a route for the bare root URL (cold start resolves to /)', () => {
    // Regression for the release-bundle failure: Expo Router has no implicit root, and
    // with no app/index.tsx the cold start rendered "Unmatched Route / Page could
    // not be found" instead of PlotDeck.
    const indexPath = fileURLToPath(new URL('../app/index.tsx', import.meta.url));
    expect(existsSync(indexPath)).toBe(true);
  });
});

const nothingOpen = { tripOpen: false } as const;

describe('root destination by boot flow', () => {
  it('first run goes straight to the Chart tab', () => {
    expect(rootDestination(decideBootFlow(undefined, nothingOpen))).toBe('/(tabs)/chart');
  });

  it('a relaunch with an open trip lands on the restart review, not the tabs', () => {
    expect(rootDestination(decideBootFlow(uncleanSession, { tripOpen: true }))).toBe('/review');
  });

  it('a relaunch with nothing open skips the review (decision D6, option B)', () => {
    expect(rootDestination(decideBootFlow(uncleanSession, nothingOpen))).toBe('/(tabs)/chart');
  });

  it('a future motor session forces the review even with no trip open', () => {
    // Stage 4 sets this flag from the motor link; there is none in this build, so the
    // rule is pinned here rather than through the app.
    expect(rootDestination(decideBootFlow(uncleanSession, { tripOpen: false, motorSessionOpen: true }))).toBe('/review');
    expect(rootDestination(decideBootFlow(uncleanSession, { tripOpen: true, motorSessionOpen: true }))).toBe('/review');
  });

  it('first run never shows the review, whatever the open flags say', () => {
    expect(rootDestination(decideBootFlow(undefined, { tripOpen: true, motorSessionOpen: true }))).toBe('/(tabs)/chart');
  });

  it('the app asks the library for the open trip when it decides the flow', () => {
    const src = readFileSync(fileURLToPath(new URL('../src/state/AppState.tsx', import.meta.url)), 'utf8');
    expect(src).toMatch(/decideBootFlow\(sessions\.getLast\(\), \{ tripOpen: lib\.trips\.active\(\) !== undefined \}\)/);
  });
});

describe('restart review screen', () => {
  const src = readFileSync(fileURLToPath(new URL('../app/review.tsx', import.meta.url)), 'utf8');

  it('pins one filled primary, Continue locally, in the footer (F-FND-02)', () => {
    const footer = src.slice(src.indexOf('footer={'), src.indexOf('>\n        <Heading'));
    expect(footer).toContain('label="Continue locally"');
    expect(footer).toContain('tone="primary"');
    expect(src.match(/tone="primary"/g)).toHaveLength(1);
  });

  it('keeps the no-resume copy and the canonical PROP STATE label', () => {
    expect(src).toContain('Guidance, crew publishing and listening do not resume after a restart.');
    expect(src).toContain('It never auto-resumes any control state.');
    expect(src).toContain('label="PROP STATE"');
  });

  it('the position row names a withdrawn permission', () => {
    expect(reviewPositionValue(false, true)).toBe('off');
    expect(reviewPositionValue(true, false)).toBe('on');
    expect(reviewPositionValue(true, true)).toBe('on — permission no longer granted');
  });
});

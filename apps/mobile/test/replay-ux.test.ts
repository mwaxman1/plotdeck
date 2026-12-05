import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const screen = readFileSync(join(__dirname, '../app/replay/[id].tsx'), 'utf8');

describe('Trip replay never looks like the present (F-FSH-06)', () => {
  it('carries the REPLAY eyebrow with the recording date above the map', () => {
    expect(screen).toContain('`REPLAY · recorded ${new Date(trip.startedAt).toLocaleDateString()}');
    expect(screen.indexOf('REPLAY · recorded')).toBeLessThan(screen.indexOf('<Map '));
  });

  it('the replayed fix is filled in the recorded-track colour, not the own-ship ring', () => {
    const fixLayer = screen.slice(screen.indexOf('id="replay-fix"'), screen.indexOf('id="replay-fix"') + 400);
    expect(fixLayer).toContain("'circle-color': palette.secondary");
    expect(fixLayer).not.toContain("'circle-stroke-color': palette.text");
  });
});

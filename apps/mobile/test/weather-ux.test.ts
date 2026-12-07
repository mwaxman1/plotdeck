import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const screen = readFileSync(join(__dirname, '../app/weather.tsx'), 'utf8');
const at = (s: string) => {
  const i = screen.indexOf(s);
  expect(i, s).toBeGreaterThan(0);
  return i;
};

describe('Coastal conditions panel order (docs/ux 05, F-WEA-01/02)', () => {
  it('data age, alerts, zone forecast, tides, currents, grid, stations', () => {
    const order = [
      '>Data age</SectionHeading>',
      '>NWS active alert response</SectionHeading>',
      '>Marine zone forecast',
      '>Tide predictions',
      '>Current predictions',
      '>Forecast grid',
      '>Stations</SectionHeading>',
    ].map(at);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('the station picker is collapsed until opened, and reachable with no cached data', () => {
    expect(at('label="Change stations"')).toBeLessThan(at('label="Find nearby CO-OPS stations"'));
    expect(screen).toContain('{!picker ? (');
    // Stations sit after the no-cache branch closes, so S01 can still choose them.
    expect(at('>Stations</SectionHeading>')).toBeGreaterThan(at('No cached conditions yet.'));
    expect(screen).toContain('          </>\n        )}\n        <Panel palette={palette}>\n          <SectionHeading palette={palette}>Stations</SectionHeading>');
  });

  it('names the last fix with its age when measuring nearby stations (S04)', () => {
    expect(screen).toContain('your last position fix (${formatAge(');
  });
});

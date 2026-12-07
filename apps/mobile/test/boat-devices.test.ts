import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { developerGroup } from '../src/boatAreas';
import { initialDiscovery, reduceDiscovery } from '../src/garmin/discovery';
import { DISCOVERY_RUNNING_LINE, garminPrimary, observedText } from '../src/garmin/screenModel';
import { FIXTURE_LABEL } from '../src/instruments/sources';
import { LEGEND, LEGEND_STEPS, RECORDED_EYEBROW } from '../src/sonar/legend';
import { GARMIN_DISCOVERY_TIERS } from '../src/status/capability';
import { SONAR_RAMP } from '../src/theme/palette';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('Garmin: one filled action, observation apart from maturity', () => {
  const base = { scanning: false, ticked: 0, total: 3, acknowledged: false };
  it('Start discovery is the filled action while idle; backup takes over once every item is ticked', () => {
    expect(garminPrimary(base)).toBe('discovery');
    expect(garminPrimary({ ...base, scanning: true })).toBe('none');
    expect(garminPrimary({ ...base, ticked: 2 })).toBe('discovery');
    expect(garminPrimary({ ...base, ticked: 3 })).toBe('backup');
    expect(garminPrimary({ ...base, ticked: 3, scanning: true })).toBe('backup');
    expect(garminPrimary({ ...base, ticked: 3, acknowledged: true })).toBe('discovery');
  });

  it('every tier starts Unknown and an unobserved tier never reads Yes; maturity words stay on the tier', () => {
    for (const tier of GARMIN_DISCOVERY_TIERS) expect(observedText(initialDiscovery[tier.key])).toBe('Unknown');
    const after = reduceDiscovery(initialDiscovery, { kind: 'association', connected: true, at: '2026-11-25T10:00:00Z', evidence: 'joined' });
    expect(observedText(after.association)).toBe('Yes');
    expect(observedText(after.data)).toBe('Unknown');
    expect(GARMIN_DISCOVERY_TIERS.slice(2).map(t => t.status)).toEqual(['NOT BUILT', 'NOT BUILT']);
  });

  it('screen wiring: running line while scanning, filled tones come from garminPrimary, no invented endpoint', () => {
    const s = read('app/boat/garmin.tsx');
    expect(DISCOVERY_RUNNING_LINE).toBe('Listening for advertised services…');
    expect(s).toContain('{scanning ? <SecondaryText palette={palette}>{DISCOVERY_RUNNING_LINE}</SecondaryText> : null}');
    expect(s).toContain("tone={primary === 'discovery' ? 'primary' : 'default'}");
    expect(s).toContain("tone={primary === 'backup' ? 'primary' : 'default'}");
    expect(s).not.toContain('tone="primary"');
    expect(s).toContain('observedText(observation)');
    expect(s).toContain('GPX transfers do not steer the trolling motor.');
    expect(s).toContain('Wi-Fi pairing alone does not establish access to waypoints, instruments or live sonar.');
  });
});

describe('Boat developer group and Instrument sources (F-DEV-04)', () => {
  it('is collapsed by default and holds Instrument sources only when expanded', () => {
    expect(developerGroup(false).rows).toEqual([]);
    expect(developerGroup(false).subtitle).toMatch(/^Collapsed/);
    const open = developerGroup(true);
    expect(open.rows.map(r => r.key)).toEqual(['instruments']);
    expect(open.rows[0]!.subtitle).toMatch(/^FIXTURE/);
    const boat = read('app/(tabs)/boat.tsx');
    expect(boat).toContain('useState(false)');
    expect(boat).toContain('developerGroup(devOpen)');
  });

  it('the screen carries FIXTURE, keeps the paste area behind a toggle, and labels each parsed observation', () => {
    const s = read('app/boat/instruments.tsx');
    expect(FIXTURE_LABEL).toBe('FIXTURE · not from the boat');
    expect(s).toContain('useState(false)');
    expect(s).toContain('{!devOpen ? null : <Panel');
    expect((s.match(/\{FIXTURE_LABEL\}/g) ?? []).length).toBe(2);
  });
});

describe('Recorded sonar (F-DEV-05)', () => {
  it('has the RECORDED eyebrow and a four-step legend built from SONAR_RAMP, with words', () => {
    expect(RECORDED_EYEBROW).toBe('RECORDED · not live');
    expect(LEGEND).toHaveLength(4);
    expect(LEGEND.map(l => l.color)).toEqual([...SONAR_RAMP]);
    expect(new Set(LEGEND_STEPS).size).toBe(4);
    const s = read('app/boat/sonar.tsx');
    expect(s).toContain('{RECORDED_EYEBROW}');
    expect(s).toContain('LEGEND.map');
  });
});

import { describe, expect, it } from 'vitest';
import { currentCommandFix, parseLocalIntent } from '../src/voice/localIntent';

describe('offline local command grammar', () => {
  it.each([
    ['Mark a catch', 'catch'], ['log catch!', 'catch'], ['caught a fish', 'catch'],
    ['Mark this spot', 'spot'], ['save spot', 'spot'], ['Read me the status', 'status'],
  ])('recognizes %s as %s', (text, kind) => {
    expect(parseLocalIntent(text).kind).toBe(kind);
  });
  it.each(['Do not mark a catch', "Don't mark spot", 'Cancel mark catch', 'Mark catch not now'])('refuses negated text: %s', (text) => {
    expect(parseLocalIntent(text).kind).toBe('unavailable');
  });
  it.each(['Stop motor', 'go to Reef Three', 'steer left', 'mark catch and start prop'])('never interprets motion text as a local data action: %s', (text) => {
    expect(parseLocalIntent(text).kind).toBe('unavailable');
  });
  it.each([
    ['stop', /Motor and navigation/], ['emergency stop', /Motor and navigation/],
    ['mark catch then navigate to the dock', /Motor and navigation/],
    ['mark catch and arm route', /Motor and navigation/],
    ['autopilot to the inlet', /Motor and navigation/],
    ['head to waypoint one', /Motor and navigation/],
    ["don't log catch", /Negated/], ['do not save spot', /Negated/],
    ['no, mark catch', /Negated/], ['mark catch, no, mark spot', /Negated/],
    ['actually mark spot', /not recognized/], ['"mark catch"', /not recognized/],
    ['he said “mark catch”', /not recognized/], ['mark catch [wind noise]', /not recognized/],
    ['mark catch or mark spot', /not recognized/], ['log catch maybe', /not recognized/],
  ])('rejects unsafe or ambiguous corpus phrase %s with a reason', (text, reason) => {
    const parsed = parseLocalIntent(text);
    expect(parsed.kind).toBe('unavailable');
    if (parsed.kind === 'unavailable') expect(parsed.reason).toMatch(reason);
  });
  it('rejects quoted or extra instructions instead of matching a substring', () => {
    expect(parseLocalIntent('My friend said mark a catch').kind).toBe('unavailable');
    expect(parseLocalIntent('mark a catch and share it').kind).toBe('unavailable');
  });
});

describe('data-command position freshness', () => {
  const now = Date.parse('2026-09-25T12:00:30.000Z');
  it('keeps a recent measured fix but rejects stale, future and malformed timestamps', () => {
    const recent = { observedAt: '2026-09-25T12:00:15.000Z', lat: 1, lon: 2 };
    expect(currentCommandFix(recent, now)).toBe(recent);
    expect(currentCommandFix({ ...recent, observedAt: '2026-09-25T11:59:00.000Z' }, now)).toBeNull();
    expect(currentCommandFix({ ...recent, observedAt: '2026-09-25T12:00:31.000Z' }, now)).toBeNull();
    expect(currentCommandFix({ ...recent, observedAt: 'bad' }, now)).toBeNull();
    expect(currentCommandFix(null, now)).toBeNull();
  });
});

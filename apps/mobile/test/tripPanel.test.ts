import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Fix } from '../src/db/library';
import { catchFixAge, END_TRIP_BODY, END_TRIP_TITLE, tripPositionLine, tripPrimary, TRIPS_FOOTER } from '../src/tripPanel';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const NOW = Date.parse('2026-11-25T12:00:00.000Z');
const fixAged = (ageMs: number, accuracyM: number | null = 8): Fix => ({ lat: 35.9, lon: -75.6, accuracyM, observedAt: new Date(NOW - ageMs).toISOString() });

describe('active-trip position line', () => {
  it('says off when position is off, whatever fix is held', () => {
    expect(tripPositionLine(false, fixAged(1000), NOW)).toBe('Position: off');
  });
  it('states the fix age and accuracy for a current fix', () => {
    expect(tripPositionLine(true, fixAged(4000), NOW)).toBe('Position: fix 4s old · ±8 m');
  });
  it('omits accuracy it does not have rather than inventing one', () => {
    expect(tripPositionLine(true, fixAged(4000, null), NOW)).toBe('Position: fix 4s old');
  });
  it('marks a fix older than 30 s as STALE', () => {
    expect(tripPositionLine(true, fixAged(45_000), NOW)).toBe('Position: fix STALE 45s old · ±8 m');
  });
  it('treats an expired or missing fix as no current fix', () => {
    expect(tripPositionLine(true, fixAged(11 * 60_000), NOW)).toBe('Position: on, no current fix');
    expect(tripPositionLine(true, null, NOW)).toBe('Position: on, no current fix');
  });
});

describe('end-trip wording and footer', () => {
  it('says what stops, what stays and that it cannot be undone', () => {
    expect(END_TRIP_TITLE).toBe('End this trip?');
    expect(END_TRIP_BODY).toBe('Effort timing and track recording stop now. Catches and the track stay in the Library. An ended trip cannot be restarted.');
  });
  it('promises nothing about sharing', () => {
    expect(TRIPS_FOOTER).toBe('Trips are stored on this phone.');
    expect(TRIPS_FOOTER).not.toMatch(/shared/i);
  });
});

describe('Trip screen primary', () => {
  it('Save trip while a field changed, else Replay when a track exists, else none', () => {
    expect(tripPrimary(true, true)).toBe('save');
    expect(tripPrimary(false, true)).toBe('replay');
    expect(tripPrimary(false, false)).toBe(null);
  });
});

describe('Catch fix age at capture', () => {
  const at = '2026-11-25T12:00:00.000Z';
  it('shows the real age and adds STALE over 30 s', () => {
    expect(catchFixAge(at, '2026-11-25T11:59:50.000Z')).toBe('10s');
    expect(catchFixAge(at, '2026-11-25T11:59:30.000Z')).toBe('30s');
    expect(catchFixAge(at, '2026-11-25T11:59:29.000Z')).toBe('STALE 31s');
  });
  it('an unparseable time is unknown, not 0s', () => {
    expect(catchFixAge(at, 'nope')).toBe('unknown');
  });
});

describe('Trips screen wiring (F-FSH-01, F-FSH-02)', () => {
  const src = read('../app/(tabs)/trips.tsx');
  it('captures and undoes through the shared module, with no inline catch logic', () => {
    expect(src).toContain('captureCatch(lib, trip.id, fix');
    expect(src).toContain('undoCatch(lib, last.id)');
    expect(src).not.toContain('lib.catches.record');
    expect(src).not.toContain('lib.catches.remove');
  });
  it('announces both the capture and the undo', () => {
    expect(src.match(/announce\(/g)?.length).toBeGreaterThanOrEqual(2);
  });
  it('the feedback strip offers Add catch details and Undo', () => {
    expect(src).toContain('label="Add catch details"');
    expect(src).toContain('label="Undo"');
  });
  it('Mark catch is the one filled primary and is large', () => {
    expect(src.match(/tone="primary"/g)).toHaveLength(2); // Start trip, Mark catch: never on screen together
    expect(src).toMatch(/label="Mark catch"[^\n]*\blarge\b[^\n]*tone="primary"/);
  });
  it('keeps the track-point figure so FISHING density still shows it (F-RTE-04)', () => {
    expect(src).toContain('label="TRACK POINTS"');
    expect(src).not.toMatch(/density\.explanations[^\n]*TRACK POINTS/);
  });
  it('End trip is the last control of the active panel, separated from its neighbours', () => {
    const active = src.slice(src.indexOf('function ActiveTrip'));
    expect(active.indexOf('label="Trip details"')).toBeLessThan(active.indexOf('label="End trip"'));
    expect(active.indexOf('label="End trip"')).toBeGreaterThan(active.indexOf('label="Mark spot"'));
    expect(src).toContain('endTrip: { marginTop: SPACE.s8 }');
  });
  it('Local commands uses the microphone glyph and the footer no longer says Nothing is shared', () => {
    expect(src).toContain('icon="mic-outline"');
    expect(src).not.toContain('chatbubble');
    expect(src).not.toContain('Nothing is shared');
  });
  it('Mark spot keeps decision D2', () => {
    expect(src).toContain('spotFix(fix, Date.now())');
  });
});

describe('Trip and Catch screen wiring', () => {
  it('Catch stays share-free (decision D18)', () => {
    expect(read('../app/catch/[id].tsx')).not.toMatch(/expo-sharing|Sharing\./);
  });
  it('Catch reads the fix age through catchFixAge', () => {
    expect(read('../app/catch/[id].tsx')).toContain('catchFixAge(c.capturedAt, c.position.observedAt)');
  });
  it('Trip puts Delete trip last', () => {
    const src = read('../app/trip/[id].tsx');
    expect(src.indexOf('label="Delete trip"')).toBeGreaterThan(src.indexOf('label="Export saved track GPX for Garmin"'));
    expect(src.indexOf('label="Delete trip"')).toBeGreaterThan(src.indexOf('<Body palette={palette}>Catches</Body>'));
  });
});

import { PRECISIONS, SHARE_CATEGORIES, validPosition, validShare } from '@plotdeck/sync-contract';
import { describe, expect, it } from 'vitest';
import { preparePosition, prepareShare, type Consent } from '../src/sync/crew';

// The phone and the sync service share one validator; these prove every payload the
// phone can build is one the service accepts, for each category and precision.
const now = Date.UTC(2026, 10, 25, 12);
const consent = (precision: Consent['precision']): Consent => ({
  joined: true,
  publisher: true,
  flags: { position: true, marks: true, catches: true, 'route-revisions': true, 'check-ins': true, rendezvous: true },
  precision,
  expiresAt: now + 3_600_000,
  revokedAt: null,
});
// Delayed precision holds a fix at least 15 minutes; a current position is at most 5 minutes old.
const ageFor = (precision: Consent['precision']) => (precision === 'delayed' ? 1000 : 60);
const fixFor = (precision: Consent['precision']) => ({ lat: 35.912345, lon: -75.598765, observedAt: Math.floor(now / 1000) - ageFor(precision) });

describe('phone payloads meet the sync service contract', () => {
  for (const precision of PRECISIONS) {
    it(`position at ${precision}`, () => {
      const payload = preparePosition(consent(precision), fixFor(precision), now);
      expect(validPosition(payload, precision, Math.floor(now / 1000))).toBe(true);
    });
    for (const category of SHARE_CATEGORIES) {
      it(`${category} at ${precision}`, () => {
        const fix = fixFor(precision);
        const input = { label: 'Ledge', fix, revision: 2, points: [fix, { lat: 35.91, lon: -75.61 }] };
        const payload = prepareShare(consent(precision), category, input, now);
        expect(validShare(category, payload, precision, Math.floor(now / 1000))).toBe(true);
      });
    }
  }

  it('the service refuses an unrounded approximate point the phone would never send', () => {
    expect(validShare('marks', { label: 'Ledge', lat: 35.912345, lon: -75.598765, observed_at: Math.floor(now / 1000) - 60 }, 'approximate', Math.floor(now / 1000))).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { createCrewSender, preparePosition, prepareShare, type Consent } from '../src/sync/crew';

const now = 1_800_000_000_000;
const allowed: Consent = {
  joined: true, publisher: true, precision: 'approximate', expiresAt: now + 60_000, revokedAt: null,
  flags: { position: true, marks: true, catches: true, 'route-revisions': true, 'check-ins': true, rendezvous: true },
};
const fix = { lat: 41.123456, lon: -70.987654, observedAt: now / 1000 - 100 };

describe('crew upload boundary', () => {
  it('joining, grants, flags, precision, expiry and revocation are separate gates', () => {
    const changes: Partial<Consent>[] = [
      { joined: false }, { publisher: false }, { precision: null }, { expiresAt: now }, { revokedAt: now },
      { flags: { ...allowed.flags, position: false } },
    ];
    for (const change of changes) expect(() => preparePosition({ ...allowed, ...change }, fix, now)).toThrow();
  });
  it('rounds every nested point before transport, delays without leaking and rejects metadata', async () => {
    expect(preparePosition(allowed, fix, now)).toEqual({ lat: 41.12, lon: -70.99, observed_at: fix.observedAt });
    expect(prepareShare(allowed, 'route-revisions', { label: 'Route', revision: 2, fix, points: [fix] }, now)).toEqual({ label: 'Route', revision: 2, points: [{ lat: 41.12, lon: -70.99 }], observed_at: fix.observedAt });
    expect(prepareShare(allowed, 'catches', { label: 'Catch', fix: { ...fix, EXIF: { GPS: fix } } as never }, now)).toEqual({ label: 'Catch', lat: 41.12, lon: -70.99, observed_at: fix.observedAt });
    const delayed = { ...allowed, precision: 'delayed' as const };
    expect(() => preparePosition(delayed, { ...fix, observedAt: now / 1000 - 899 }, now)).toThrow(/pending/);
    expect(preparePosition(delayed, { ...fix, observedAt: now / 1000 - 1000 }, now)).toEqual({ lat: 41.12, lon: -70.99, observed_at: now / 1000 - 1000 });
    const send = vi.fn(async (_url: string, init: RequestInit) => {
      expect(init.body).toBe(JSON.stringify({ lat: 41.12, lon: -70.99, observed_at: fix.observedAt }));
      return { ok: true, json: async () => ({ state: 'pending' }) } as Response;
    });
    const sender = createCrewSender('https://example.test', 'dev-token', send as typeof fetch);
    await sender.position('00000000-0000-0000-0000-000000000001', allowed, { ...fix, exif: { GPS: fix } } as never, now);
    expect(send).toHaveBeenCalledTimes(1);
    expect(() => sender.position('../../motor', allowed, fix, now)).toThrow(/invalid crew ID/);
    expect(send).toHaveBeenCalledTimes(1);
    expect(() => createCrewSender('http://example.test', 'token')).toThrow(/HTTPS/);
  });
});

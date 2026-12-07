import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { audienceLine, crewStateLine, isAcceptedServer, publishCandidate, sameConsent, visibleBoats, type ServerConsent } from '../src/crew/model';
import { sentPoint } from '../src/sync/crew';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const now = Date.parse('2026-11-25T12:00:00Z');
const flags = (on: string[]) =>
  Object.fromEntries(['position', 'marks', 'catches', 'route-revisions', 'check-ins', 'rendezvous'].map((c) => [c, on.includes(c)])) as ServerConsent['flags'];
const consent = (over: Partial<ServerConsent> = {}): ServerConsent => ({
  publisher: true,
  flags: flags(['position']),
  precision: 'approximate',
  expires_at: now / 1000 + 3600,
  revoked: false,
  ...over,
});
const line = (c: ServerConsent | null, liveOn = false, fixAgeMs: number | null = 1_000, configured = true) =>
  crewStateLine({ configured, consent: c, liveOn, fixAgeMs, nowMs: now });

describe('Crew state line (docs/ux 05 Crew, 07 §3)', () => {
  it('names the service, the session and receive-only before anything else', () => {
    expect(line(null, false, null, false)).toBe('NOT CONNECTED TO A CREW SERVICE');
    expect(line(null)).toBe('NOT IN A CREW SESSION');
    expect(line(consent({ revoked: true }))).toBe('NOT IN A CREW SESSION');
    expect(line(consent({ expires_at: now / 1000 - 1 }))).toBe('NOT IN A CREW SESSION');
    expect(line(consent())).toBe('RECEIVE-ONLY · NOT PUBLISHING');
    expect(line(consent({ publisher: false, flags: flags(['marks']) }))).toBe('RECEIVE-ONLY · NOT PUBLISHING');
  });

  it('says what is published and how precisely', () => {
    expect(line(consent(), true)).toBe('PUBLISHING position · approximate');
    expect(line(consent({ flags: flags(['marks', 'catches']) }))).toBe('PUBLISHING marks, catches · approximate');
  });

  it('pauses on a stale fix instead of claiming to publish (state S04)', () => {
    expect(line(consent(), true, 45_000)).toBe('PUBLISHING PAUSED · fix is STALE 45s');
    expect(line(consent(), true, null)).toBe('PUBLISHING PAUSED · no position fix');
  });

  it('the audience line never names people the fixture cannot name', () => {
    expect(audienceLine(null)).toBe('Seen by: every member of this session — names unavailable from the development fixture');
    expect(audienceLine(['Sam', 'Ana'])).toBe('Seen by: Sam, Ana');
  });
});

describe('live marker never sends a stale fix as current', () => {
  const fix = (ageS: number) => ({ lat: 35.9, lon: -75.6, observedAt: now / 1000 - ageS });
  it('exact and approximate send only a fix up to 30 s old', () => {
    expect(publishCandidate([fix(10)], 'exact', now).ok).toBe(true);
    const stale = publishCandidate([fix(31)], 'approximate', now);
    expect(stale.ok).toBe(false);
    expect(!stale.ok && stale.reason).toContain('STALE 31s');
    expect(publishCandidate([], 'exact', now).ok).toBe(false);
  });
  it('delayed sends only a fix 15 to 20 minutes old', () => {
    expect(publishCandidate([fix(60)], 'delayed', now).ok).toBe(false);
    expect(publishCandidate([fix(16 * 60), fix(60)], 'delayed', now)).toMatchObject({ ok: true, fix: { observedAt: now / 1000 - 16 * 60 } });
    expect(publishCandidate([fix(21 * 60)], 'delayed', now).ok).toBe(false);
  });
});

describe('incoming boats', () => {
  it('ages from the reported age plus time since receipt, and drop after 5 minutes', () => {
    const boats = { a: { lat: 1, lon: 2, ageS: 10, receivedMs: now - 20_000 }, b: { lat: 1, lon: 2, ageS: 0, receivedMs: now - 301_000 } };
    expect(visibleBoats(boats, now)).toEqual([{ id: 'a', sample: boats.a, ageMs: 30_000 }]);
  });
});

describe('server address and precision preview', () => {
  it('accepts only https, or http on loopback, with no path', () => {
    expect(isAcceptedServer('https://crew.example/')).toBe(true);
    expect(isAcceptedServer('http://127.0.0.1:8080/')).toBe(true);
    expect(isAcceptedServer('http://crew.example/')).toBe(false);
    expect(isAcceptedServer('https://crew.example/api')).toBe(false);
  });
  it('the preview shows the same rounded point the sender uploads', () => {
    expect(sentPoint({ lat: 35.91234, lon: -75.61789 }, 'approximate')).toEqual({ lat: 35.91, lon: -75.62 });
    expect(sentPoint({ lat: 35.91234, lon: -75.61789 }, 'exact')).toEqual({ lat: 35.91234, lon: -75.61789 });
  });
});

describe('screen boundaries (decisions D4, D17; rules R14, R15)', () => {
  const tab = read('app/(tabs)/crew.tsx');
  const connection = read('app/crew/connection.tsx');
  const session = read('src/state/CrewSession.tsx');

  it('developer fields live on Crew connection, not on the tab', () => {
    for (const f of ['Server address', 'Development token', 'Crew owner ID', 'Invitation ID']) {
      expect(connection, f).toContain(`label="${f}"`);
      expect(tab, f).not.toContain(`label="${f}"`);
    }
    expect(tab).toContain("router.push('/crew/connection')");
    expect(read('app/_layout.tsx')).toContain('<Stack.Screen name="crew/connection" />');
  });

  it('no typed latitude or longitude on the tab; check-ins come from own-ship or a mark', () => {
    expect(tab).not.toMatch(/label="(Latitude|Longitude)"/);
    expect(tab).toContain("from === 'ownship'");
  });

  it('every item share goes through the share preview first', () => {
    expect(tab.match(/crew\.share\(/g)?.length).toBe(1);
    expect(tab.indexOf('crew.share(')).toBeGreaterThan(tab.indexOf('<SharePreview'));
  });

  it('publishing stops when the app leaves the foreground, when consent lapses, and is never persisted', () => {
    expect(session).toContain("if (state !== 'active') setLive(false);");
    expect(session).toContain('if (liveOn && !canPublish) setLive(false);');
    expect(session).not.toMatch(/settingsRepo|AsyncStorage|SecureStore/);
  });

  it('the publish loop sends only what publishCandidate allows', () => {
    expect(session).toMatch(/const candidate = publishCandidate\(recent\.current, precision, now\);\n\s*if \(!candidate\.ok\) \{\n\s*setPause\(candidate\.reason\);\n\s*return;/);
  });
});

describe('review fixes: the crew session never overstates what it knows or sends', () => {
  it('drops an incoming position with no valid reported age instead of drawing it as fresh', async () => {
    const { parseLiveMessage } = await import('../src/crew/model');
    const pos = (extra: object) => JSON.stringify({ kind: 'position', publisher_id: 'p1', data: { lat: 35.9, lon: -75.6 }, ...extra });
    expect(parseLiveMessage(pos({ age_seconds: 12 }))).toEqual({ kind: 'position', publisherId: 'p1', sample: { lat: 35.9, lon: -75.6, ageS: 12 } });
    expect(parseLiveMessage(pos({}))).toBeNull();
    expect(parseLiveMessage(pos({ age_seconds: -1 }))).toBeNull();
    expect(parseLiveMessage(pos({ age_seconds: 'x' }))).toBeNull();
    expect(parseLiveMessage(JSON.stringify({ kind: 'position', publisher_id: 'p1', data: { lat: 95, lon: 0 }, age_seconds: 1 }))).toBeNull();
    expect(parseLiveMessage('not json')).toBeNull();
    expect(parseLiveMessage(JSON.stringify({ kind: 'share', id: 's1', category: 'marks', data: { label: 'Ledge' } }))).toMatchObject({ kind: 'share', share: { state: 'delivered' } });
    expect(parseLiveMessage(JSON.stringify({ kind: 'share', id: 's1', category: 'motor', data: {} }))).toBeNull();
  });

  it('delayed mode says it is paused until a 15-minute-old fix exists', () => {
    const c = consent({ precision: 'delayed' });
    expect(crewStateLine({ configured: true, consent: c, liveOn: true, fixAgeMs: 1000, nowMs: now, pause: 'pending' })).toBe('PUBLISHING PAUSED · delayed position not yet 15 minutes old');
    expect(crewStateLine({ configured: true, consent: c, liveOn: true, fixAgeMs: 1000, nowMs: now, pause: null })).toBe('PUBLISHING position · delayed');
  });

  it('turning position off, leaving the foreground or an owner revoke stops publishing; a dead socket says so', () => {
    const s = read('src/state/CrewSession.tsx');
    expect(s).toContain("consent.precision !== null && positionState.kind === 'on';");
    expect(s).toContain('setInterval(() => {\n      load().catch(');
    expect(s).toContain('const item = parseLiveMessage(String(event.data));');
    expect(s).toContain("if (!closing) setMessage('Incoming updates stopped");
    expect(s).toContain('if (!active || !foreground) return;');
    expect(s).toContain('signal: abort.signal,');
  });
});

describe('a consent re-read that changes nothing keeps the publish cadence (F-PWR-02)', () => {
  it('treats a re-read with the same fields as the same consent, and any changed field as new', () => {
    expect(sameConsent(consent(), consent())).toBe(true);
    expect(sameConsent(null, null)).toBe(true);
    expect(sameConsent(null, consent())).toBe(false);
    expect(sameConsent(consent(), consent({ revoked: true }))).toBe(false);
    expect(sameConsent(consent(), consent({ precision: 'exact' }))).toBe(false);
    expect(sameConsent(consent(), consent({ publisher: false }))).toBe(false);
    expect(sameConsent(consent(), consent({ expires_at: now / 1000 + 60 }))).toBe(false);
    expect(sameConsent(consent(), consent({ flags: flags([]) }))).toBe(false);
  });

  it('the session keeps the held consent object on an unchanged re-read, so the timer is not restarted', () => {
    const src = read('src/state/CrewSession.tsx');
    expect(src).toContain('setConsent((held) => (sameConsent(held, next) ? held : next));');
    // The publish effect restarts on a new consent object; the refresh must not hand it one.
    expect(src).not.toMatch(/setConsent\(\(await request/);
  });
});

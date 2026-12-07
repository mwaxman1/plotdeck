/**
 * Runs against a real, disposable PostGIS database (DATABASE_URL). Tests share
 * it and run in file order; the migration test drops and rebuilds the schema.
 */
import { randomUUID as uuid } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { KINDS, createApp, deleteExpiredPositions, migrateDown, migrateUp } from '../src/app.ts';
import { type AppState, createState, devToken, nowSecs } from '../src/state.ts';

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL must point to a disposable PostGIS database');
const pool = new pg.Pool({ connectionString: url, max: 4 });
let state: AppState;
let server: ReturnType<typeof createApp>;
let port = 0;

beforeAll(async () => {
  await migrateDown(pool);
  await migrateUp(pool);
  state = createState(pool, 'development', 'dev-only-placeholder-secret-32-bytes');
  server = createApp(state);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

async function request(user: string, method: string, path: string, body = ''): Promise<{ status: number; text: string }> {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { authorization: `Bearer ${devToken(state, user)}`, 'content-type': 'application/json' },
    ...(body && method !== 'GET' ? { body } : {}),
  });
  return { status: res.status, text: await res.text() };
}
const status = async (user: string, method: string, path: string, body = '') => (await request(user, method, path, body)).status;
const json = (text: string) => JSON.parse(text) as Record<string, unknown>;
const scalar = async <T>(sql: string, params: unknown[]) => Object.values((await pool.query(sql, params)).rows[0] as object)[0] as T;

async function createInvite(owner: string, invitee: string, seconds: number): Promise<string> {
  const created = await request(owner, 'POST', '/v1/crew/invites', JSON.stringify({ invitee_id: invitee, expires_in_seconds: seconds }));
  expect(created.status).toBe(201);
  return json(created.text)['id'] as string;
}
async function join(user: string, inviteId: string) {
  expect(await status(user, 'POST', `/v1/crew/invites/${inviteId}/join`, '{}')).toBe(200);
}
async function ok(user: string, method: 'PUT' | 'POST', path: string, body: string) {
  expect(await status(user, method, path, body), `${method} ${path} ${body}`).toBe(200);
}
/** Crew owner `a` and member `b`, joined; every publishing gate still off. */
async function twoClients() {
  const a = uuid();
  const b = uuid();
  await join(b, await createInvite(a, b, 3600));
  return { a, b, root: `/v1/crew/${a}` };
}
/** Open every gate `a` needs to publish approximate marks and positions. */
async function openGates(a: string, root: string) {
  await ok(a, 'PUT', `${root}/publishers/${a}`, '{"enabled":true}');
  await ok(a, 'PUT', `${root}/flags/marks`, '{"enabled":true}');
  await ok(a, 'PUT', `${root}/flags/position`, '{"enabled":true}');
  await ok(a, 'PUT', `${root}/precision`, '{"precision":"approximate"}');
}
/** A mark rounded to two decimals, as the phone uploads for approximate precision. */
const coarseMark = () => ({ label: 'Selected ledge', lat: Math.round(41.123456 * 100) / 100, lon: Math.round(-70.987654 * 100) / 100, observed_at: nowSecs() });

type Live = { ws: WebSocket; frames: string[] };
function live(root: string, user: string): Promise<Live> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${root}/live`, { headers: { authorization: `Bearer ${devToken(state, user)}` } });
    const frames: string[] = [];
    ws.on('message', (data) => frames.push(String(data)));
    ws.once('open', () => resolve({ ws, frames }));
    ws.once('error', reject);
  });
}
async function nextText(socket: Live): Promise<string> {
  for (let waited = 0; socket.frames.length === 0; waited += 10) {
    if (waited >= 1000) throw new Error('no frame within 1 s');
    await sleep(10);
  }
  return socket.frames.shift() as string;
}
async function silentFor(socket: Live, ms = 100): Promise<boolean> {
  await sleep(ms);
  return socket.frames.length === 0;
}
const close = (socket: Live) => new Promise((resolve) => (socket.ws.once('close', resolve), socket.ws.close()));

describe('sync service', () => {
  it('migrations round-trip the schema', async () => {
    const tables = () => scalar<number>("SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name='share_grants'", []);
    await migrateDown(pool);
    await migrateUp(pool);
    expect(await tables()).toBe(1);
    await migrateDown(pool);
    expect(await tables()).toBe(0);
    await migrateUp(pool);
  });

  it('health is open and a forged token is refused', async () => {
    expect(await status(uuid(), 'GET', '/v1/health')).toBe(200);
    const res = await fetch(`http://127.0.0.1:${port}/v1/accounts/${uuid()}`, { headers: { authorization: 'Bearer forged' } });
    expect(res.status).toBe(401);
  });

  it('sync kinds are idempotent, owner-scoped and tombstoned', async () => {
    const a = uuid();
    const b = uuid();
    for (const kind of KINDS) {
      const path = `/v1/${kind}/${uuid()}`;
      const op = uuid();
      const payload = JSON.stringify({ client_op_id: op, data: { label: 'first' } });
      const changed = JSON.stringify({ client_op_id: op, data: { label: 'second' } });
      expect(await status(a, 'PUT', path, payload), kind).toBe(200);
      expect((await request(a, 'PUT', path, changed)).text, `${kind} replay`).toContain('first');
      expect(await status(a, 'PUT', `/v1/${kind}/${uuid()}`, payload), `${kind} duplicate operation`).toBe(409);
      expect(await status(b, 'GET', path), `${kind} read`).toBe(404);
      expect(await status(b, 'PUT', path, changed), `${kind} write`).toBe(404);
      expect(await status(b, 'DELETE', path), `${kind} delete`).toBe(404);
      const read = await request(a, 'GET', path);
      expect(read.status, kind).toBe(200);
      expect(read.text, kind).toContain('first');
      expect(await status(a, 'DELETE', path), `${kind} tombstone`).toBe(204);
      expect(await status(a, 'GET', path), `${kind} tombstone read`).toBe(404);
    }
  });

  it('PostGIS geometries round-trip', async () => {
    const a = uuid();
    const mark = uuid();
    await pool.query("INSERT INTO mark_shares(id,owner_id,client_op_id,data,geom) VALUES($1,$2,$3,'{}',ST_GeomFromText('POINT(0 0)',4326))", [mark, a, uuid()]);
    expect(await scalar('SELECT ST_AsText(geom) FROM mark_shares WHERE id=$1', [mark])).toBe('POINT(0 0)');
    const route = uuid();
    await pool.query("INSERT INTO route_revision_shares(id,owner_id,client_op_id,data,geom) VALUES($1,$2,$3,'{}',ST_GeomFromText('LINESTRING(0 0,1 1)',4326))", [route, a, uuid()]);
    expect(await scalar('SELECT ST_AsText(geom) FROM route_revision_shares WHERE id=$1', [route])).toBe('LINESTRING(0 0,1 1)');
  });

  it('an expired live position is hidden and swept', async () => {
    const a = uuid();
    const expired = uuid();
    await pool.query("INSERT INTO live_positions(id,owner_id,client_op_id,data,expires_at) VALUES($1,$2,$3,'{}',now()-interval '1 second')", [expired, a, uuid()]);
    expect(await status(a, 'GET', `/v1/live-positions/${expired}`)).toBe(404);
    expect(await deleteExpiredPositions(pool)).toBeGreaterThan(0);
  });

  it('crew invites refuse strangers, expired and revoked invites', async () => {
    const a = uuid();
    const b = uuid();
    const stranger = uuid();
    const invite = await createInvite(a, b, 3600);
    expect(await status(stranger, 'DELETE', `/v1/crew/invites/${invite}`)).toBe(404);
    expect(await status(stranger, 'POST', `/v1/crew/invites/${invite}/join`, '{}')).toBe(404);
    const expired = await createInvite(a, stranger, 1);
    await pool.query("UPDATE crew_invites SET expires_at=now()-interval '1 second' WHERE id=$1", [expired]);
    expect(await status(stranger, 'POST', `/v1/crew/invites/${expired}/join`, '{}')).toBe(404);
    const revoked = await createInvite(a, stranger, 3600);
    expect(await status(a, 'DELETE', `/v1/crew/invites/${revoked}`)).toBe(204);
    expect(await status(stranger, 'POST', `/v1/crew/invites/${revoked}/join`, '{}')).toBe(404);
  });

  it('generic sync routes do not bypass crew consent', async () => {
    const a = uuid();
    for (const kind of ['memberships', 'invitations', 'share-grants', 'mark-shares', 'catch-shares', 'route-revision-shares', 'live-positions']) {
      const path = `/v1/${kind}/${uuid()}`;
      for (const method of ['GET', 'PUT', 'DELETE']) {
        expect(await status(a, method, path, JSON.stringify({ client_op_id: uuid(), data: {} })), `generic crew bypass: ${method} ${kind}`).toBe(404);
      }
    }
  });

  it('joining publishes nothing and consent gates are independent', async () => {
    const a = uuid();
    const b = uuid();
    const root = `/v1/crew/${a}`;
    const mark = uuid();
    const coarse = JSON.stringify(coarseMark());
    const invite = await createInvite(a, b, 3600);
    // Invitation creation and membership do not publish; all other gates remain false.
    expect(await status(a, 'POST', `${root}/shares/marks/${mark}`, coarse)).toBe(403);
    expect(await status(b, 'POST', `/v1/crew/invites/${invite}/join`, '{}')).toBe(200);
    expect(json((await request(b, 'GET', `${root}/consent`)).text)['publisher']).toBe(false);
    expect((await request(b, 'GET', `${root}/inbox`)).text).toBe('{"shares":[]}');
    expect(await status(b, 'PUT', `${root}/flags/marks`, '{"enabled":true}')).toBe(200);
    expect(await status(b, 'PUT', `${root}/precision`, '{"precision":"approximate"}')).toBe(200);
    expect(await status(b, 'POST', `${root}/shares/marks/${mark}`, coarse)).toBe(403);
    expect(await status(a, 'PUT', `${root}/publishers/${a}`, '{"enabled":true}')).toBe(200);
    expect(await status(a, 'POST', `${root}/shares/marks/${mark}`, coarse), 'category consent is independent of publisher grant').toBe(403);
    expect(await status(a, 'PUT', `${root}/flags/marks`, '{"enabled":true}')).toBe(200);
    expect(await status(a, 'POST', `${root}/shares/marks/${mark}`, coarse), 'precision must be chosen separately').toBe(403);
    expect(await status(a, 'PUT', `${root}/flags/position`, '{"enabled":true}')).toBe(200);
    expect(await status(a, 'PUT', `${root}/precision`, '{"precision":"approximate"}')).toBe(200);
    // With every gate chosen, the same share now goes through.
    expect(await status(a, 'POST', `${root}/shares/marks/${mark}`, coarse)).toBe(200);
  });

  it('only the crew owner grants publishing, to an active member', async () => {
    const { a, b, root } = await twoClients();
    expect(await status(b, 'PUT', `${root}/publishers/${b}`, '{"enabled":true}'), 'a member granted itself publisher').toBe(404);
    expect(await status(a, 'PUT', `${root}/publishers/${uuid()}`, '{"enabled":true}'), 'grant to a non-member').toBe(404);
    expect(json((await request(b, 'GET', `${root}/consent`)).text)['publisher']).toBe(false);
    expect(await status(a, 'PUT', `${root}/publishers/${b}`, '{"enabled":true}')).toBe(200);
    expect(json((await request(b, 'GET', `${root}/consent`)).text)['publisher']).toBe(true);
    expect(await status(a, 'PUT', `${root}/publishers/${b}`, '{"enabled":false}')).toBe(200);
    expect(await status(a, 'DELETE', `${root}/membership`)).toBe(204);
    expect(await status(a, 'PUT', `${root}/publishers/${b}`, '{"enabled":true}'), 'an owner who left still granted').toBe(404);
  });

  it('approximate precision refuses unrounded points', async () => {
    const { a, root } = await twoClients();
    await openGates(a, root);
    const mark = uuid();
    const at = nowSecs();
    const coarse = coarseMark();
    const precise = { label: 'Leak', lat: 41.123456, lon: -70.987654, observed_at: at };
    expect(await status(a, 'POST', `${root}/shares/marks/${mark}`, JSON.stringify(precise))).toBe(400);
    expect(await status(a, 'POST', `${root}/shares/marks/${mark}`, JSON.stringify({ label: 'Leak', lat: 41.12, lon: -70.99, observed_at: at, exif: { GPS: precise } }))).toBe(400);
    expect(await status(a, 'POST', `${root}/shares/marks/${mark}`, JSON.stringify(coarse))).toBe(200);
    const stored = await scalar('SELECT data FROM crew_shares WHERE id=$1', [mark]);
    expect(stored, "the server must store only the upload's coarse point").toEqual(coarse);
  });

  it('selected shares start off and are immutable', async () => {
    const { a, root } = await twoClients();
    await openGates(a, root);
    const at = nowSecs();
    for (const category of ['catches', 'route-revisions', 'check-ins', 'rendezvous']) {
      const path = `${root}/shares/${category}/${uuid()}`;
      const route = category === 'route-revisions';
      const data = route ? { label: 'Immutable route', revision: 1, points: [{ lat: 41.12, lon: -70.99 }], observed_at: at } : coarseMark();
      expect(await status(a, 'POST', path, JSON.stringify(data)), `${category} starts off`).toBe(403);
      expect(await status(a, 'PUT', `${root}/flags/${category}`, '{"enabled":true}')).toBe(200);
      expect(await status(a, 'POST', path, JSON.stringify(data)), `${category} selected share`).toBe(200);
      const changed = route ? { ...data, label: 'Changed' } : { label: 'Changed', lat: 41.12, lon: -70.99, observed_at: at };
      expect(await status(a, 'POST', path, JSON.stringify(changed)), `${category} share is immutable`).toBe(409);
    }
  });

  it('a later member sees no history', async () => {
    const { a, root } = await twoClients();
    await openGates(a, root);
    await ok(a, 'POST', `${root}/shares/marks/${uuid()}`, JSON.stringify(coarseMark()));
    const newcomer = uuid();
    await join(newcomer, await createInvite(a, newcomer, 3600));
    expect((await request(newcomer, 'GET', `${root}/inbox`)).text).toBe('{"shares":[]}');
  });

  it('every crew route refuses a third party', async () => {
    const { a, b, root } = await twoClients();
    await openGates(a, root);
    const stranger = uuid();
    const mark = uuid();
    await ok(a, 'POST', `${root}/shares/marks/${mark}`, JSON.stringify(coarseMark()));
    // Every crew route refuses a third party, including guessed share IDs.
    const idor: [string, string, string][] = [
      ['GET', `${root}/consent`, ''],
      ['GET', `${root}/inbox`, ''],
      ['PUT', `${root}/publishers/${b}`, '{"enabled":true}'],
      ['PUT', `${root}/flags/marks`, '{"enabled":true}'],
      ['PUT', `${root}/precision`, '{"precision":"exact"}'],
      ['PUT', `${root}/session`, '{"expires_in_seconds":60}'],
      ['DELETE', `${root}/membership`, ''],
      ['POST', `${root}/shares/marks/${uuid()}`, '{}'],
      ['POST', `${root}/shares/catches/${uuid()}`, '{}'],
      ['POST', `${root}/shares/route-revisions/${uuid()}`, '{}'],
      ['POST', `${root}/shares/check-ins/${uuid()}`, '{}'],
      ['POST', `${root}/shares/rendezvous/${uuid()}`, '{}'],
      ['POST', `${root}/positions`, '{}'],
      ['POST', `${root}/shares/${mark}/ack`, '{}'],
    ];
    for (const [method, path, body] of idor) {
      expect([403, 404], `IDOR ${method} ${path}`).toContain(await status(stranger, method, path, body));
    }
  });

  it('a live share reaches the socket once and ack is per recipient', async () => {
    const { a, b, root } = await twoClients();
    await openGates(a, root);
    const newcomer = uuid();
    await join(newcomer, await createInvite(a, newcomer, 3600));
    const coarse = JSON.stringify(coarseMark());
    const socket = await live(root, b);
    await expect(live(root, uuid()), 'outsider opened a crew socket').rejects.toThrow();
    await sleep(20);
    const fresh = uuid();
    expect(await status(a, 'POST', `${root}/shares/marks/${fresh}`, coarse)).toBe(200);
    expect(await nextText(socket)).toContain(fresh);
    expect(await status(a, 'POST', `${root}/shares/marks/${fresh}`, coarse)).toBe(200);
    expect(await silentFor(socket), 'idempotent replay emitted a duplicate').toBe(true);
    expect(await status(b, 'POST', `${root}/shares/${fresh}/ack`, '{}')).toBe(200);
    expect(await scalar('SELECT state FROM crew_deliveries WHERE share_id=$1 AND recipient_id=$2', [fresh, b])).toBe('acknowledged');
    const newcomerInbox = json((await request(newcomer, 'GET', `${root}/inbox`)).text) as { shares: { state: string }[] };
    expect(newcomerInbox.shares[0]?.state, 'acknowledgement belongs to one recipient').toBe('delivered');
    await close(socket);
  });

  it('category revocation hides shares and re-enabling does not resurrect them', async () => {
    const { a, b, root } = await twoClients();
    await openGates(a, root);
    const coarse = JSON.stringify(coarseMark());
    const fresh = uuid();
    await ok(a, 'POST', `${root}/shares/marks/${fresh}`, coarse);
    expect(await status(a, 'PUT', `${root}/flags/marks`, '{"enabled":false}')).toBe(200);
    expect(await status(a, 'POST', `${root}/shares/marks/${uuid()}`, coarse)).toBe(403);
    expect((await request(b, 'GET', `${root}/inbox`)).text, 'category revocation hides future delivery').not.toContain(fresh);
    expect(await status(a, 'PUT', `${root}/flags/marks`, '{"enabled":true}')).toBe(200);
    expect((await request(b, 'GET', `${root}/inbox`)).text, 're-enabling does not resurrect old shares').not.toContain(fresh);
  });

  it('a live position reaches the socket and reconnecting replays no trail', async () => {
    const { a, b, root } = await twoClients();
    await openGates(a, root);
    let socket = await live(root, b);
    await sleep(20);
    expect(await status(a, 'POST', `${root}/positions`, JSON.stringify({ lat: 41.12, lon: -70.99, observed_at: nowSecs() }))).toBe(200);
    expect(await nextText(socket)).toContain('age_seconds');
    // Reconnecting never replays the current position as a trail.
    await close(socket);
    socket = await live(root, b);
    expect(await silentFor(socket)).toBe(true);
    await close(socket);
    const offline = uuid();
    expect(await status(a, 'POST', `${root}/shares/marks/${offline}`, JSON.stringify(coarseMark()))).toBe(200);
    expect((await request(b, 'GET', `${root}/inbox`)).text, 'durable selected shares are available after an offline pause').toContain(offline);
    socket = await live(root, b);
    expect(await silentFor(socket), 'socket must not replay earlier positions or shares').toBe(true);
    await close(socket);
  });

  it('membership revocation stops delivery on an open socket', async () => {
    const { a, b, root } = await twoClients();
    await openGates(a, root);
    const socket = await live(root, b);
    await sleep(20);
    expect(await status(b, 'DELETE', `${root}/membership`)).toBe(204);
    expect(await status(a, 'POST', `${root}/shares/marks/${uuid()}`, JSON.stringify(coarseMark()))).toBe(200);
    expect(await silentFor(socket), 'revoked socket received a later share').toBe(true);
    expect(await status(a, 'POST', `${root}/positions`, JSON.stringify({ lat: 41.12, lon: -70.99, observed_at: nowSecs() }))).toBe(200);
    expect(await silentFor(socket), 'revoked socket received a later position').toBe(true);
    expect(await status(b, 'GET', `${root}/inbox`)).toBe(404);
    await close(socket);
  });

  it('crew positions expire by TTL', async () => {
    const { a, root } = await twoClients();
    await openGates(a, root);
    await ok(a, 'POST', `${root}/positions`, JSON.stringify({ lat: 41.12, lon: -70.99, observed_at: nowSecs() }));
    await pool.query("UPDATE crew_positions SET expires_at=now()-interval '1 second' WHERE crew_id=$1", [a]);
    expect(await deleteExpiredPositions(pool)).toBeGreaterThan(0);
    expect(await scalar('SELECT count(*) FROM crew_positions WHERE crew_id=$1', [a])).toBe(0);
  });

  it('delayed precision holds fresh fixes and refuses exact points', async () => {
    const { a, root } = await twoClients();
    await openGates(a, root);
    expect(await status(a, 'PUT', `${root}/precision`, '{"precision":"delayed"}')).toBe(200);
    expect(await status(a, 'POST', `${root}/positions`, JSON.stringify({ lat: 41.12, lon: -70.99, observed_at: nowSecs() })), 'delay must hold fresh fixes').toBe(400);
    const delayed = { lat: 41.12, lon: -70.99, observed_at: nowSecs() - 1000 };
    expect(await status(a, 'POST', `${root}/positions`, JSON.stringify(delayed))).toBe(200);
    expect(await scalar('SELECT data FROM crew_positions WHERE crew_id=$1 AND publisher_id=$1', [a])).toEqual(delayed);
    expect(await status(a, 'POST', `${root}/positions`, JSON.stringify({ lat: 41.123456, lon: -70.987654, observed_at: nowSecs() - 1000 }))).toBe(400);
  });

  it('an expired session blocks upload', async () => {
    const { a, root } = await twoClients();
    await openGates(a, root);
    await ok(a, 'PUT', `${root}/precision`, '{"precision":"delayed"}');
    await pool.query("UPDATE crew_members SET expires_at=now()-interval '1 second' WHERE crew_id=$1 AND member_id=$1", [a]);
    expect(await status(a, 'POST', `${root}/positions`, JSON.stringify({ lat: 41.12, lon: -70.99, observed_at: nowSecs() - 1000 })), 'expired session blocks upload').toBe(403);
  });

  it('malformed requests are refused before any handler runs', async () => {
    const a = uuid();
    expect(await status(a, 'GET', '/v1/crew/not-a-uuid/inbox')).toBe(400);
    expect(await status(a, 'GET', '/v1/crew/invites')).toBe(405);
    expect(await status(a, 'POST', '/v1/crew/invites', '{"invitee_id":"x","expires_in_seconds":60}')).toBe(422);
    expect(await status(a, 'POST', '/v1/crew/invites', `{"invitee_id":"${uuid()}","expires_in_seconds":60,"publish":true}`)).toBe(422);
    expect(await status(a, 'POST', '/v1/crew/invites', '{not json')).toBe(400);
    expect(await status(a, 'GET', '/v1/nowhere')).toBe(404);
  });
});

/**
 * PlotDeck private sync service: a versioned `/v1` HTTP + WebSocket surface over
 * PostgreSQL/PostGIS. It stores and shares only the user's own library data
 * (accounts, devices, outbox receipts, crew consent and shares) plus ephemeral
 * current positions. See `state.ts` for the safety boundary.
 */
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type pg from 'pg';
import { WebSocketServer } from 'ws';
import { hasExactKeys, isUuid } from '@plotdeck/sync-contract';
import * as crew from './crew.ts';
import { type AppState, type Ctx, type Reply, devUser, reply } from './state.ts';

/** The durable entity kinds exposed under `/v1/<kind>/{id}`; every kind is owner-scoped. */
export const KINDS = ['accounts', 'devices', 'outbox-receipts'] as const;
const TABLES: Readonly<Record<string, string>> = { accounts: 'accounts', devices: 'devices', 'outbox-receipts': 'outbox_receipts' };
// Allowlisted, so a table name is never interpolated from user input.
const tableFor = (kind: string): string | undefined => (Object.hasOwn(TABLES, kind) ? TABLES[kind] : undefined);

const notFound = reply(404, { error: 'not found' });

async function health(): Promise<Reply> {
  return reply(200, { status: 'ok', version: 'v1' });
}

/** A row owned by another user is indistinguishable from a missing row (404), so ids cannot be probed. */
async function getEntity(ctx: Ctx): Promise<Reply> {
  const table = tableFor(ctx.params['kind'] ?? '');
  if (!table) return notFound;
  const user = devUser(ctx.state, ctx.authorization);
  if (!user) return reply(401, { error: 'dev identity required' });
  const result = await ctx.state.pool
    .query<{ data: unknown }>(`SELECT data FROM ${table} WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`, [ctx.params['id'], user])
    .catch(() => null);
  if (result === null) return reply(500, { error: 'storage error' });
  const row = result.rows[0];
  return row ? reply(200, { id: ctx.params['id'], data: row.data }) : notFound;
}

/** Idempotent owner-scoped write: a replay of an existing id returns the stored row unchanged. */
async function putEntity(ctx: Ctx): Promise<Reply> {
  const table = tableFor(ctx.params['kind'] ?? '');
  if (!table) return notFound;
  const user = devUser(ctx.state, ctx.authorization);
  if (!user) return reply(401, { error: 'dev identity required' });
  const body = ctx.body;
  const op = typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>)['client_op_id'] : undefined;
  if (!isUuid(op)) return reply(400, { error: 'client_op_id required' });
  const data = (body as Record<string, unknown>)['data'] ?? {};
  const result = await ctx.state.pool
    .query<{ data: unknown }>(
      `INSERT INTO ${table} (id, owner_id, client_op_id, data) VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT (id) DO UPDATE SET data=${table}.data WHERE ${table}.owner_id=EXCLUDED.owner_id AND ${table}.client_op_id=EXCLUDED.client_op_id RETURNING data`,
      [ctx.params['id'], user, op, JSON.stringify(data)],
    )
    .catch(() => null);
  // A reused client op id on another entity violates the (owner, op) key.
  if (result === null) return reply(409, { error: 'operation conflict' });
  const row = result.rows[0];
  return row ? reply(200, { id: ctx.params['id'], data: row.data }) : notFound;
}

async function deleteEntity(ctx: Ctx): Promise<Reply> {
  const table = tableFor(ctx.params['kind'] ?? '');
  if (!table) return reply(404);
  const user = devUser(ctx.state, ctx.authorization);
  if (!user) return reply(401);
  const result = await ctx.state.pool
    .query(`UPDATE ${table} SET deleted_at=now() WHERE id=$1 AND owner_id=$2 AND deleted_at IS NULL`, [ctx.params['id'], user])
    .catch(() => null);
  return reply(result === null ? 500 : result.rowCount ? 204 : 404);
}

/** Crew handlers need an identity; without one they answer 401 before touching storage. */
const authed =
  (handler: (ctx: Ctx, user: string) => Promise<Reply>) =>
  async (ctx: Ctx): Promise<Reply> => {
    const user = devUser(ctx.state, ctx.authorization);
    return user ? handler(ctx, user) : reply(401, { error: '401' });
  };

/** Typed request bodies: exact keys and types, anything else is 422. */
const isInt = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v);
const BODIES = {
  json: (_: unknown) => true,
  invite: (b: unknown) => hasExactKeys(b, ['invitee_id', 'expires_in_seconds']) && isUuid(b['invitee_id']) && isInt(b['expires_in_seconds']),
  enabled: (b: unknown) => hasExactKeys(b, ['enabled']) && typeof b['enabled'] === 'boolean',
  precision: (b: unknown) => hasExactKeys(b, ['precision']) && typeof b['precision'] === 'string',
  session: (b: unknown) => hasExactKeys(b, ['expires_in_seconds']) && isInt(b['expires_in_seconds']),
} as const;

type Route = { method: string; path: string; name: string; run: (ctx: Ctx) => Promise<Reply>; body?: keyof typeof BODIES };
/** Every registered route. The guard test enumerates this table, not a hand-written copy. */
const ROUTES: readonly Route[] = [
  { method: 'GET', path: '/v1/health', name: 'health', run: health },
  { method: 'GET', path: '/v1/{kind}/{id}', name: 'get_entity', run: getEntity },
  { method: 'PUT', path: '/v1/{kind}/{id}', name: 'put_entity', run: putEntity, body: 'json' },
  { method: 'DELETE', path: '/v1/{kind}/{id}', name: 'delete_entity', run: deleteEntity },
  { method: 'POST', path: '/v1/crew/invites', name: 'create_invite', run: authed(crew.createInvite), body: 'invite' },
  { method: 'POST', path: '/v1/crew/invites/{id}/join', name: 'join_invite', run: authed(crew.joinInvite) },
  { method: 'DELETE', path: '/v1/crew/invites/{id}', name: 'revoke_invite', run: authed(crew.revokeInvite) },
  { method: 'GET', path: '/v1/crew/{crew}/consent', name: 'consent', run: authed(crew.consent) },
  { method: 'PUT', path: '/v1/crew/{crew}/publishers/{member}', name: 'set_publisher', run: authed(crew.setPublisher), body: 'enabled' },
  { method: 'PUT', path: '/v1/crew/{crew}/flags/{category}', name: 'set_flag', run: authed(crew.setFlag), body: 'enabled' },
  { method: 'PUT', path: '/v1/crew/{crew}/precision', name: 'set_precision', run: authed(crew.setPrecision), body: 'precision' },
  { method: 'PUT', path: '/v1/crew/{crew}/session', name: 'set_session', run: authed(crew.setSession), body: 'session' },
  { method: 'DELETE', path: '/v1/crew/{crew}/membership', name: 'revoke', run: authed(crew.revoke) },
  { method: 'POST', path: '/v1/crew/{crew}/shares/{category}/{id}', name: 'share', run: authed(crew.share), body: 'json' },
  { method: 'POST', path: '/v1/crew/{crew}/positions', name: 'position', run: authed(crew.position), body: 'json' },
  { method: 'GET', path: '/v1/crew/{crew}/inbox', name: 'inbox', run: authed(crew.inbox) },
  { method: 'POST', path: '/v1/crew/{crew}/shares/{id}/ack', name: 'ack', run: authed(crew.ack) },
  // Served by the upgrade handler; a plain GET without an upgrade is refused.
  { method: 'GET', path: '/v1/crew/{crew}/live', name: 'live', run: async () => reply(400) },
];

export const routeSpecs = (): [string, string, string][] => ROUTES.map((r) => [r.method, r.path, r.name]);

/** Only these parameters are free text; every other path parameter must be a UUID. */
const TEXT_PARAMS = new Set(['kind', 'category']);
const segments = (path: string) => path.split('/').slice(1);
const COMPILED = ROUTES.map((route) => ({ route, segs: segments(route.path) }));

type Match = { route: Route; params: Record<string, string> } | { status: number };
/**
 * Most specific path wins (a static segment beats a parameter at the first place
 * they differ), then the method picks the handler: 404 for no path, 405 for no
 * method, 400 for a malformed UUID parameter.
 */
function match(method: string, path: string): Match {
  const parts = segments(path);
  const fits = COMPILED.filter(({ segs }) => segs.length === parts.length && segs.every((s, i) => s.startsWith('{') || s === parts[i]));
  if (fits.length === 0) return { status: 404 };
  const rank = (segs: string[]) => segs.map((s) => (s.startsWith('{') ? '1' : '0')).join('');
  const best = fits.reduce((a, b) => (rank(b.segs) < rank(a.segs) ? b : a));
  const chosen = fits.find((f) => f.route.path === best.route.path && f.route.method === method);
  if (!chosen) return { status: 405 };
  const params: Record<string, string> = {};
  for (const [i, s] of chosen.segs.entries()) {
    if (!s.startsWith('{')) continue;
    const name = s.slice(1, -1);
    const value = decodeURIComponent(parts[i] ?? '');
    if (!TEXT_PARAMS.has(name) && !isUuid(value)) return { status: 400 };
    params[name] = TEXT_PARAMS.has(name) ? value : value.toLowerCase();
  }
  return { route: chosen.route, params };
}

const BODY_LIMIT = 2 * 1024 * 1024;
async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > BODY_LIMIT) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Parse the body a route declares: 415 without a JSON content type, 400 for bad JSON, 422 for the wrong shape. */
async function bodyFor(route: Route, req: IncomingMessage): Promise<{ body: unknown } | { status: number }> {
  if (!route.body) return { body: undefined };
  const raw = await readBody(req);
  if (raw === null) return { status: 413 };
  const type = (req.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (type !== 'application/json' && !type.endsWith('+json')) return { status: 415 };
  let body: unknown;
  try {
    body = JSON.parse(raw.toString('utf8'));
  } catch {
    return { status: 400 };
  }
  return BODIES[route.body](body) ? { body } : { status: 422 };
}

/** The HTTP server with the `/live` WebSocket upgrade attached. Call `listen` on it. */
export function createApp(state: AppState): Server {
  const server = createServer(async (req, res) => {
    const send = ({ status, body }: Reply) => {
      if (body === undefined) res.writeHead(status).end();
      else res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    };
    const url = new URL(req.url ?? '/', 'http://localhost');
    const found = match(req.method ?? 'GET', url.pathname);
    if ('status' in found) return send(reply(found.status));
    const parsed = await bodyFor(found.route, req);
    if ('status' in parsed) return send(reply(parsed.status));
    try {
      send(await found.route.run({ state, params: found.params, authorization: req.headers.authorization, body: parsed.body }));
    } catch {
      send(reply(500, { error: '500' }));
    }
  });

  const sockets = new WebSocketServer({ noServer: true });
  server.on('upgrade', async (req, socket, head) => {
    const refuse = (status: number) => socket.end(`HTTP/1.1 ${status} ${status === 401 ? 'Unauthorized' : 'Not Found'}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    const found = match(req.method ?? 'GET', new URL(req.url ?? '/', 'http://localhost').pathname);
    if ('status' in found || found.route.name !== 'live') return refuse(404);
    const crewId = found.params['crew'] ?? '';
    const user = await crew.authorizeLive(state, crewId, req.headers.authorization);
    if (typeof user === 'number') return refuse(user);
    sockets.handleUpgrade(req, socket, head, (ws) => crew.liveLoop(state, crewId, user, ws));
  });
  return server;
}

const migration = (name: string) => readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8');

/** Apply all migrations. Idempotent (`IF NOT EXISTS` throughout). */
export async function migrateUp(pool: pg.Pool): Promise<void> {
  await pool.query(migration('0001_init.up'));
  await pool.query(migration('0002_crew.up'));
}

/** Roll the schema back. Safe to call when the schema is already absent. */
export async function migrateDown(pool: pg.Pool): Promise<void> {
  await pool.query(migration('0002_crew.down'));
  await pool.query(migration('0001_init.down'));
}

/** Delete ephemeral positions whose TTL has passed; returns rows removed. Expiry is how a trail never forms. */
export async function deleteExpiredPositions(pool: pg.Pool): Promise<number> {
  const live = await pool.query('DELETE FROM live_positions WHERE expires_at < now()');
  const crewPositions = await pool.query('DELETE FROM crew_positions WHERE expires_at <= now()');
  return (live.rowCount ?? 0) + (crewPositions.rowCount ?? 0);
}

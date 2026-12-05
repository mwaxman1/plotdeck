/**
 * Crew consent and private sharing. Every consent decision is separate and
 * explicit: joining never publishes; publisher grant, category flag and
 * precision are each required; recipient authorization is rechecked on every
 * delivery (inbox, socket frame and acknowledgement).
 */
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type pg from 'pg';
import type { WebSocket } from 'ws';
import {
  INVITE_MAX_SECONDS,
  SESSION_MAX_SECONDS,
  isPrecision,
  validPosition,
  validShare,
  type ConsentResponse,
  type EnabledBody,
  type InviteBody,
  type LiveFrame,
  type Precision,
  type PositionPayload,
  type PrecisionBody,
  type SessionBody,
  type ShareCategory,
  type SharePayload,
} from '@plotdeck/sync-contract';
import { type AppState, type Ctx, type CrewEvent, type Reply, devUser, error, inTx, nowSecs, reply } from './state.ts';

const COLUMNS: Readonly<Record<string, string>> = {
  position: 'position',
  marks: 'marks',
  catches: 'catches',
  'route-revisions': 'route_revisions',
  'check-ins': 'check_ins',
  rendezvous: 'rendezvous',
};
// Allowlisted lookup: a column name is never taken from user input.
const column = (category: string): string | undefined => (Object.hasOwn(COLUMNS, category) ? COLUMNS[category] : undefined);

const LIVE_MEMBER = 'revoked_at IS NULL AND expires_at > now()';
/** The recipient and sender halves of the delivery check, shared by inbox, socket and ack. */
const DELIVERABLE = `s.publisher_id<>$3 AND s.revoked_at IS NULL AND s.created_at>=recipient.joined_at AND recipient.revoked_at IS NULL AND recipient.expires_at>now() AND sender.revoked_at IS NULL AND sender.expires_at>now() AND sender.publisher`;
const CATEGORY_ON = `CASE s.category WHEN 'marks' THEN sender.marks WHEN 'catches' THEN sender.catches WHEN 'route-revisions' THEN sender.route_revisions WHEN 'check-ins' THEN sender.check_ins WHEN 'rendezvous' THEN sender.rendezvous ELSE false END`;

const one = async <T>(state: AppState, sql: string, params: unknown[]): Promise<T | undefined> =>
  (await state.pool.query(sql, params).catch(() => ({ rows: [] }))).rows[0] as T | undefined;

const active = async (state: AppState, crew: string, member: string) =>
  (await one(state, `SELECT true FROM crew_members WHERE crew_id=$1 AND member_id=$2 AND ${LIVE_MEMBER}`, [crew, member])) !== undefined;

const canPublish = async (state: AppState, crew: string, user: string, col: string) =>
  (await one(state, `SELECT true FROM crew_members WHERE crew_id=$1 AND member_id=$2 AND publisher AND ${col} AND precision IS NOT NULL AND ${LIVE_MEMBER}`, [crew, user])) !== undefined;

const memberPrecision = async (state: AppState, crew: string, user: string) =>
  (await one<{ precision: Precision | null }>(state, `SELECT precision::text AS precision FROM crew_members WHERE crew_id=$1 AND member_id=$2 AND ${LIVE_MEMBER}`, [crew, user]))?.precision ?? null;

/** Revoking a consent also withdraws that publisher's undelivered shares; re-enabling never resurrects them. */
const withdrawShares = (q: pg.PoolClient, crew: string, publisher: string, category?: string) =>
  q.query(`UPDATE crew_shares SET revoked_at=now() WHERE crew_id=$1 AND publisher_id=$2 AND revoked_at IS NULL${category ? ' AND category=$3' : ''}`, category ? [crew, publisher, category] : [crew, publisher]);

const p = (ctx: Ctx, name: string): string => ctx.params[name] ?? '';

export async function createInvite(ctx: Ctx, user: string): Promise<Reply> {
  const body = ctx.body as InviteBody;
  const invitee = body.invitee_id.toLowerCase();
  if (invitee === user || body.expires_in_seconds < 1 || body.expires_in_seconds > INVITE_MAX_SECONDS) return error(400);
  const blocked = await one(ctx.state, 'SELECT true FROM crew_members WHERE crew_id=$1 AND member_id=$1 AND (revoked_at IS NOT NULL OR expires_at <= now())', [user]);
  if (blocked) return error(403);
  const id = randomUUID();
  return inTx(ctx.state, async (q) => {
    await q.query("INSERT INTO crew_invites(id,owner_id,invitee_id,expires_at) VALUES($1,$2,$3,now()+$4::float8*interval '1 second')", [id, user, invitee, body.expires_in_seconds]);
    await q.query("INSERT INTO crew_members(crew_id,member_id,expires_at) VALUES($1,$1,now()+interval '24 hours') ON CONFLICT DO NOTHING", [user]);
    return reply(201, { id, expires_in_seconds: body.expires_in_seconds });
  });
}

export async function joinInvite(ctx: Ctx, user: string): Promise<Reply> {
  return inTx(ctx.state, async (q) => {
    const accepted = await q
      .query<{ owner_id: string }>(
        'UPDATE crew_invites i SET accepted_at=now() WHERE i.id=$1 AND i.invitee_id=$2 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now() AND EXISTS (SELECT 1 FROM crew_members m WHERE m.crew_id=i.owner_id AND m.member_id=i.owner_id AND m.revoked_at IS NULL AND m.expires_at>now()) RETURNING i.owner_id',
        [p(ctx, 'id'), user],
      )
      .catch(() => ({ rows: [] }));
    const crew = accepted.rows[0]?.owner_id;
    if (!crew) return error(404);
    await q.query("INSERT INTO crew_members(crew_id,member_id,expires_at) VALUES($1,$2,now()+interval '24 hours') ON CONFLICT DO NOTHING", [crew, user]);
    return reply(200, { crew_id: crew, publisher: false });
  });
}

export async function revokeInvite(ctx: Ctx, user: string): Promise<Reply> {
  const result = await ctx.state.pool
    .query('UPDATE crew_invites SET revoked_at=now() WHERE id=$1 AND owner_id=$2 AND accepted_at IS NULL AND revoked_at IS NULL', [p(ctx, 'id'), user])
    .catch(() => null);
  return reply(result === null ? 500 : result.rowCount ? 204 : 404);
}

type MemberRow = {
  publisher: boolean;
  position: boolean;
  marks: boolean;
  catches: boolean;
  route_revisions: boolean;
  check_ins: boolean;
  rendezvous: boolean;
  precision: Precision | null;
  expires_at: number;
  revoked: boolean;
};
export async function consent(ctx: Ctx, user: string): Promise<Reply> {
  const result = await ctx.state.pool
    .query<MemberRow>(
      'SELECT publisher,position,marks,catches,route_revisions,check_ins,rendezvous,precision::text AS precision,extract(epoch from expires_at)::bigint AS expires_at,revoked_at IS NOT NULL AS revoked FROM crew_members WHERE crew_id=$1 AND member_id=$2',
      [p(ctx, 'crew'), user],
    )
    .catch(() => null);
  if (result === null) return error(500);
  const row = result.rows[0];
  if (!row) return error(404);
  const body: ConsentResponse = {
    joined: true,
    publisher: row.publisher,
    flags: { position: row.position, marks: row.marks, catches: row.catches, 'route-revisions': row.route_revisions, 'check-ins': row.check_ins, rendezvous: row.rendezvous },
    precision: row.precision,
    expires_at: row.expires_at,
    revoked: row.revoked || row.expires_at <= nowSecs(),
  };
  return reply(200, body);
}

export async function setPublisher(ctx: Ctx, user: string): Promise<Reply> {
  const crew = p(ctx, 'crew');
  const member = p(ctx, 'member');
  const { enabled } = ctx.body as EnabledBody;
  // Only an active crew owner grants; the UPDATE below refuses an inactive or absent member.
  if (user !== crew || !(await active(ctx.state, crew, user))) return error(404);
  return inTx(ctx.state, async (q) => {
    const result = await q.query(
      `UPDATE crew_members SET publisher=$3,publisher_granted_at=CASE WHEN $3 THEN now() ELSE NULL END WHERE crew_id=$1 AND member_id=$2 AND ${LIVE_MEMBER}`,
      [crew, member, enabled],
    );
    if (!result.rowCount) return error(404);
    await withdrawShares(q, crew, member);
    return reply(200, { publisher: enabled });
  });
}

export async function setFlag(ctx: Ctx, user: string): Promise<Reply> {
  const crew = p(ctx, 'crew');
  const category = p(ctx, 'category');
  const col = column(category);
  if (!col) return error(404);
  const { enabled } = ctx.body as EnabledBody;
  return inTx(ctx.state, async (q) => {
    const result = await q.query(`UPDATE crew_members SET ${col}=$3 WHERE crew_id=$1 AND member_id=$2 AND ${LIVE_MEMBER}`, [crew, user, enabled]);
    if (!result.rowCount) return error(404);
    await withdrawShares(q, crew, user, category);
    return reply(200, { category, enabled });
  });
}

export async function setPrecision(ctx: Ctx, user: string): Promise<Reply> {
  const crew = p(ctx, 'crew');
  const { precision } = ctx.body as PrecisionBody;
  if (!isPrecision(precision)) return error(400);
  return inTx(ctx.state, async (q) => {
    const result = await q.query(
      `UPDATE crew_members SET precision=$3::location_precision,precision_chosen_at=now() WHERE crew_id=$1 AND member_id=$2 AND ${LIVE_MEMBER}`,
      [crew, user, precision],
    );
    if (!result.rowCount) return error(404);
    await withdrawShares(q, crew, user);
    return reply(200, { precision });
  });
}

export async function setSession(ctx: Ctx, user: string): Promise<Reply> {
  const seconds = (ctx.body as SessionBody).expires_in_seconds;
  if (seconds < 1 || seconds > SESSION_MAX_SECONDS) return error(400);
  const result = await ctx.state.pool
    .query(`UPDATE crew_members SET expires_at=now()+$3::float8*interval '1 second' WHERE crew_id=$1 AND member_id=$2 AND ${LIVE_MEMBER}`, [p(ctx, 'crew'), user, seconds])
    .catch(() => null);
  if (result === null) return error(500);
  return result.rowCount ? reply(200, { expires_in_seconds: seconds }) : error(404);
}

export async function revoke(ctx: Ctx, user: string): Promise<Reply> {
  const crew = p(ctx, 'crew');
  const result = await inTx(ctx.state, async (q) => {
    const updated = await q.query('UPDATE crew_members SET revoked_at=now() WHERE crew_id=$1 AND member_id=$2 AND revoked_at IS NULL', [crew, user]);
    if (!updated.rowCount) return reply(404);
    await withdrawShares(q, crew, user);
    return reply(204);
  });
  return reply(result.status);
}

export async function share(ctx: Ctx, user: string): Promise<Reply> {
  const { state } = ctx;
  const crew = p(ctx, 'crew');
  const id = p(ctx, 'id');
  const category = p(ctx, 'category');
  const col = column(category);
  if (category === 'position' || !col) return error(404);
  if (!(await canPublish(state, crew, user, col))) return error(403);
  const precision = await memberPrecision(state, crew, user);
  if (precision === null) return error(403);
  if (!validShare(category as ShareCategory, ctx.body, precision, nowSecs())) return error(400);
  const data = JSON.stringify(ctx.body);
  const inserted = await state.pool
    .query<{ data: unknown }>('INSERT INTO crew_shares(id,crew_id,publisher_id,category,data) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT (id) DO NOTHING RETURNING data', [id, crew, user, category, data])
    .catch(() => null);
  if (inserted === null) return error(500);
  const stored = inserted.rows[0];
  if (stored) {
    if (!isDeepStrictEqual(stored.data, ctx.body)) return error(409);
    state.events.emit('crew', { kind: 'share', crew, id });
    return reply(200, { id, state: 'pending' });
  }
  // An existing id: an identical replay is idempotent and emits nothing; a changed body is a conflict.
  const prior = await one<{ data: unknown }>(state, 'SELECT data FROM crew_shares WHERE id=$1 AND crew_id=$2 AND publisher_id=$3 AND category=$4 AND revoked_at IS NULL', [id, crew, user, category]);
  if (!prior) return error(404);
  return isDeepStrictEqual(prior.data, ctx.body) ? reply(200, { id, state: 'pending' }) : error(409);
}

export async function position(ctx: Ctx, user: string): Promise<Reply> {
  const { state } = ctx;
  const crew = p(ctx, 'crew');
  if (!(await canPublish(state, crew, user, 'position'))) return error(403);
  const precision = await memberPrecision(state, crew, user);
  if (precision === null) return error(403);
  if (!validPosition(ctx.body, precision, nowSecs())) return error(400);
  const result = await state.pool
    .query(
      "INSERT INTO crew_positions(crew_id,publisher_id,data,expires_at) VALUES($1,$2,$3::jsonb,now()+interval '5 minutes') ON CONFLICT(crew_id,publisher_id) DO UPDATE SET data=$3::jsonb,updated_at=now(),expires_at=now()+interval '5 minutes'",
      [crew, user, JSON.stringify(ctx.body)],
    )
    .catch(() => null);
  if (result === null) return error(500);
  state.events.emit('crew', { kind: 'position', crew, publisher: user });
  return reply(200, { state: 'pending' });
}

export async function inbox(ctx: Ctx, user: string): Promise<Reply> {
  const { state } = ctx;
  const crew = p(ctx, 'crew');
  if (!(await active(state, crew, user))) return error(404);
  const result = await state.pool
    .query<{ id: string; category: ShareCategory; data: SharePayload; state: string }>(
      `SELECT s.id,s.category,s.data,COALESCE(d.state,'pending') AS state FROM crew_shares s JOIN crew_members recipient ON recipient.crew_id=s.crew_id AND recipient.member_id=$2 JOIN crew_members sender ON sender.crew_id=s.crew_id AND sender.member_id=s.publisher_id LEFT JOIN crew_deliveries d ON d.share_id=s.id AND d.recipient_id=$2 WHERE s.crew_id=$1 AND ${DELIVERABLE.replaceAll('$3', '$2')} AND ${CATEGORY_ON} ORDER BY s.created_at LIMIT 100`,
      [crew, user],
    )
    .catch(() => null);
  if (result === null) return error(500);
  await state.pool
    .query("INSERT INTO crew_deliveries(share_id,recipient_id,state) SELECT unnest($1::uuid[]),$2,'delivered' ON CONFLICT DO NOTHING", [result.rows.map((r) => r.id), user])
    .catch(() => undefined);
  return reply(200, { shares: result.rows.map((r) => ({ id: r.id, category: r.category, data: r.data, state: r.state === 'pending' ? 'delivered' : r.state })) });
}

export async function ack(ctx: Ctx, user: string): Promise<Reply> {
  const result = await ctx.state.pool
    .query(
      `UPDATE crew_deliveries d SET state='acknowledged',acknowledged_at=now() FROM crew_shares s, crew_members recipient, crew_members sender WHERE d.share_id=$1 AND d.recipient_id=$3 AND d.state='delivered' AND s.id=d.share_id AND s.crew_id=$2 AND recipient.crew_id=$2 AND recipient.member_id=$3 AND sender.crew_id=$2 AND sender.member_id=s.publisher_id AND ${DELIVERABLE}`,
      [p(ctx, 'id'), p(ctx, 'crew'), user],
    )
    .catch(() => null);
  if (result === null) return error(500);
  return result.rowCount ? reply(200, { state: 'acknowledged' }) : error(404);
}

/** Authorize a live socket before the upgrade. Returns the user, or the refusal status. */
export async function authorizeLive(state: AppState, crew: string, authorization: string | undefined): Promise<string | number> {
  const user = devUser(state, authorization);
  if (!user) return 401;
  return (await active(state, crew, user)) ? user : 404;
}

/** One frame for one recipient, rechecking consent at delivery time; null when nothing may be sent. */
async function frameFor(state: AppState, crew: string, user: string, event: CrewEvent): Promise<LiveFrame | null> {
  if (event.crew !== crew) return null;
  if (event.kind === 'share') {
    const row = await one<{ category: ShareCategory; data: SharePayload }>(
      state,
      `SELECT s.category,s.data FROM crew_shares s JOIN crew_members recipient ON recipient.crew_id=s.crew_id AND recipient.member_id=$3 JOIN crew_members sender ON sender.crew_id=s.crew_id AND sender.member_id=s.publisher_id WHERE s.id=$1 AND s.crew_id=$2 AND ${DELIVERABLE} AND ${CATEGORY_ON}`,
      [event.id, crew, user],
    );
    if (!row) return null;
    await state.pool.query("INSERT INTO crew_deliveries(share_id,recipient_id,state) VALUES($1,$2,'delivered') ON CONFLICT DO NOTHING", [event.id, user]).catch(() => undefined);
    return { kind: 'share', id: event.id, category: row.category, data: row.data, state: 'delivered' };
  }
  if (event.publisher === user) return null;
  const row = await one<{ data: PositionPayload; age_seconds: number }>(
    state,
    "SELECT p.data, GREATEST(0,extract(epoch from now())::bigint-(p.data->>'observed_at')::bigint) AS age_seconds FROM crew_positions p JOIN crew_members recipient ON recipient.crew_id=p.crew_id AND recipient.member_id=$3 JOIN crew_members sender ON sender.crew_id=p.crew_id AND sender.member_id=p.publisher_id WHERE p.crew_id=$1 AND p.publisher_id=$2 AND p.expires_at>now() AND recipient.revoked_at IS NULL AND recipient.expires_at>now() AND sender.revoked_at IS NULL AND sender.expires_at>now() AND sender.publisher AND sender.position",
    [crew, event.publisher, user],
  );
  return row ? { kind: 'position', publisher_id: event.publisher, data: row.data, age_seconds: row.age_seconds } : null;
}

/** Forward crew events to one socket, in order. Nothing earlier is replayed on connect. */
export function liveLoop(state: AppState, crew: string, user: string, socket: WebSocket): void {
  let queue = Promise.resolve();
  const onEvent = (event: CrewEvent) => {
    queue = queue.then(async () => {
      const frame = await frameFor(state, crew, user, event);
      if (frame && socket.readyState === socket.OPEN) socket.send(JSON.stringify(frame));
    });
  };
  state.events.on('crew', onEvent);
  socket.on('close', () => state.events.off('crew', onEvent));
  socket.on('error', () => socket.terminate());
}

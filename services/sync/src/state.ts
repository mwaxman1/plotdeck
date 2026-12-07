/**
 * Shared server state and the dev-only identity fixture.
 *
 * Safety boundary: this service has no device-control surface of any kind.
 * It stores and shares only the user's own library data and ephemeral current
 * positions; `test/guard.test.ts` fails if a forbidden route or import appears.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { EventEmitter } from 'node:events';
import pg from 'pg';
import { isUuid } from '@plotdeck/sync-contract';

// bigint columns (counts, epoch seconds) arrive as numbers, not strings.
pg.types.setTypeParser(20, Number);

export type CrewEvent = { kind: 'share'; crew: string; id: string } | { kind: 'position'; crew: string; publisher: string };

export type AppState = {
  readonly pool: pg.Pool;
  readonly devSecret: Buffer;
  readonly events: EventEmitter<{ crew: [CrewEvent] }>;
};

export class DevAuthDisabled extends Error {
  constructor(appEnv: string) {
    super(`dev identity path is development-only; APP_ENV=${JSON.stringify(appEnv)}`);
  }
}

/** True only for the exact `development` value. Production, preview and empty keep it off. */
export const devAllowed = (appEnv: string): boolean => appEnv === 'development';

/** Requires explicit development mode and a local secret of at least 16 bytes. */
export function createState(pool: pg.Pool, appEnv: string, secret: string): AppState {
  const devSecret = Buffer.from(secret);
  if (!devAllowed(appEnv) || devSecret.length < 16) throw new DevAuthDisabled(appEnv);
  const events = new EventEmitter<{ crew: [CrewEvent] }>();
  events.setMaxListeners(0);
  return { pool, devSecret, events };
}

export const nowSecs = (): number => Math.floor(Date.now() / 1000);

const sign = (state: AppState, message: string) => createHmac('sha256', state.devSecret).update(message).digest();

/** Mint a one-hour token for an in-process test client. There is no HTTP issuer. */
export function devToken(state: AppState, user: string): string {
  const message = `${user}.${nowSecs() + 3600}`;
  return `${message}.${sign(state, message).toString('hex')}`;
}

/** The authenticated user, or null for a missing, expired or forged token. */
export function devUser(state: AppState, authorization: string | undefined): string | null {
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
  const cut = token?.lastIndexOf('.') ?? -1;
  if (!token || cut < 0) return null;
  const message = token.slice(0, cut);
  const signature = token.slice(cut + 1);
  const [user, expires, extra] = message.split('.');
  if (extra !== undefined || !isUuid(user) || !/^\d+$/.test(expires ?? '') || Number(expires) <= nowSecs()) return null;
  if (!/^[0-9a-f]{64}$/i.test(signature)) return null;
  return timingSafeEqual(Buffer.from(signature, 'hex'), sign(state, message)) ? user.toLowerCase() : null;
}

/** One request as a handler sees it: path parameters are already validated and lowercased. */
export type Ctx = {
  readonly state: AppState;
  readonly params: Readonly<Record<string, string>>;
  readonly authorization: string | undefined;
  readonly body: unknown;
};

export type Reply = { status: number; body?: unknown };
export const reply = (status: number, body?: unknown): Reply => ({ status, body });
/** Crew routes answer errors with the bare status code, as `{"error":"404"}`. */
export const error = (status: number): Reply => reply(status, { error: String(status) });

/** Run `fn` in one transaction. It commits only when the reply is a success. */
export async function inTx(state: AppState, fn: (q: pg.PoolClient) => Promise<Reply>): Promise<Reply> {
  const client = await state.pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query(result.status < 400 ? 'COMMIT' : 'ROLLBACK');
    return result;
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    return error(500);
  } finally {
    client.release();
  }
}

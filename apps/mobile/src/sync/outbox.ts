/** Persistent data-only operations. Transport and consent handling belong to slice 16. */
import type { Catch, Mark, RouteRevision, Trip } from '../db/library';
import type { Row, SqlDb } from '../db/driver';
import { isValidLatLon } from '../geo';
import { validateRoute } from '../routeDraft';

export const OUTBOX_ENTITY_TYPES = ['mark', 'catch', 'trip', 'route-revision', 'check-in'] as const;
export type OutboxEntity = (typeof OUTBOX_ENTITY_TYPES)[number] | 'route';
type PutEntity = (typeof OUTBOX_ENTITY_TYPES)[number];
type DeleteEntity = 'mark' | 'catch' | 'trip' | 'route';
type CheckIn = { readonly message: string; readonly at: string; readonly lat: number | null; readonly lon: number | null; readonly accuracyM: number | null };
type Payloads = { mark: Mark; catch: Catch; trip: Trip; 'route-revision': RouteRevision; 'check-in': CheckIn };
type PutOperation = { [K in PutEntity]: { readonly id: string; readonly action: 'put'; readonly entityType: K; readonly entityId: string; readonly payload: Payloads[K] } }[PutEntity];
type DeleteOperation = { readonly id: string; readonly action: 'delete'; readonly entityType: DeleteEntity; readonly entityId: string };
export type NewOperation = PutOperation | DeleteOperation;
export type OutboxState = 'pending' | 'sent' | 'failed';
export interface OutboxOperation {
  readonly id: string;
  readonly action: 'put' | 'delete';
  readonly entityType: OutboxEntity;
  readonly entityId: string;
  readonly payload: Payloads[PutEntity] | null;
  readonly attempts: number;
  readonly nextAttemptAt: number;
  readonly state: OutboxState;
  readonly reason: string | null;
}

export const MAX_ATTEMPTS = 8;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function retryDelayMs(attempt: number): number {
  if (!Number.isSafeInteger(attempt) || attempt < 1) throw new Error('invalid attempt');
  return Math.min(3_600_000, 30_000 * 2 ** Math.min(attempt - 1, 7));
}

type Rule = 'string' | 'number' | 'nullable-string' | 'nullable-number' | 'nullable-boolean' | 'points' | 'fix';
const SHAPES: Record<PutEntity, Readonly<Record<string, Rule>>> = {
  mark: { id: 'string', name: 'string', kind: 'string', lat: 'number', lon: 'number', accuracyM: 'nullable-number', observedAt: 'nullable-string', source: 'string', tags: 'string', notes: 'string', createdAt: 'string' },
  catch: { id: 'string', tripId: 'nullable-string', capturedAt: 'string', position: 'fix', species: 'string', count: 'number', length: 'nullable-number', lengthUnit: 'nullable-string', kept: 'nullable-boolean', bait: 'string', technique: 'string', notes: 'string', tags: 'string' },
  trip: { id: 'string', name: 'string', targetSpecies: 'string', method: 'string', notes: 'string', startedAt: 'string', endedAt: 'nullable-string' },
  'route-revision': { id: 'string', routeId: 'string', revision: 'number', name: 'string', points: 'points', createdAt: 'string' },
  'check-in': { message: 'string', at: 'string', lat: 'nullable-number', lon: 'nullable-number', accuracyM: 'nullable-number' },
};
const POINT_SHAPE = { id: 'string', name: 'string', lat: 'number', lon: 'number' } as const;
const FIX_SHAPE = { lat: 'number', lon: 'number', accuracyM: 'nullable-number', observedAt: 'string' } as const;
const TABLES: Record<DeleteEntity, string> = { mark: 'marks', catch: 'catches', trip: 'trips', route: 'routes' };

function shape(value: unknown, rules: Readonly<Record<string, Rule | 'points' | 'fix'>>): void {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('invalid outbox payload');
  const record = value as Record<string, unknown>;
  if (Object.keys(record).sort().join() !== Object.keys(rules).sort().join()) throw new Error('invalid outbox payload fields');
  for (const [key, rule] of Object.entries(rules)) {
    const v = record[key];
    if (rule === 'points') {
      if (!Array.isArray(v)) throw new Error('invalid outbox payload points');
      for (const point of v) shape(point, POINT_SHAPE);
    } else if (rule === 'fix') {
      if (v !== null) shape(v, FIX_SHAPE);
    } else {
      const optional = rule.startsWith('nullable-');
      const type = optional ? rule.slice(9) : rule;
      if (v !== null || !optional) {
        if (typeof v !== type || (type === 'number' && !Number.isFinite(v))) throw new Error(`invalid outbox payload ${key}`);
      }
    }
  }
}

const string = (r: Row, key: string) => String(r[key]);
const decode = (r: Row): OutboxOperation => ({
  id: string(r, 'id'), action: string(r, 'action') as OutboxOperation['action'], entityType: string(r, 'entity_type') as OutboxEntity,
  entityId: string(r, 'entity_id'), payload: r['payload_json'] === null ? null : JSON.parse(string(r, 'payload_json')) as OutboxOperation['payload'],
  attempts: Number(r['attempts']), nextAttemptAt: Number(r['next_attempt_at']), state: string(r, 'state') as OutboxState,
  reason: r['reason'] === null ? null : string(r, 'reason'),
});

export function createOutbox(db: SqlDb, now: () => number = Date.now) {
  const get = (id: string): OutboxOperation | undefined => {
    const row = db.get('SELECT * FROM sync_outbox WHERE id = ?', [id]);
    return row === undefined ? undefined : decode(row);
  };
  return {
    get,
    newId(): string {
      const h = string(db.get('SELECT lower(hex(randomblob(16))) AS id')!, 'id');
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    },
    due: (): readonly OutboxOperation[] => db.all("SELECT * FROM sync_outbox WHERE state = 'pending' AND next_attempt_at <= ? ORDER BY next_attempt_at, created_at, id", [now()]).map(decode),
    failed: (): readonly OutboxOperation[] => db.all("SELECT * FROM sync_outbox WHERE state = 'failed' ORDER BY created_at, id").map(decode),
    enqueue(op: NewOperation): OutboxOperation {
      if (!UUID.test(op.id) || !op.entityId) throw new Error('outbox op UUID and entity id are required');
      if (op.action !== 'put' && op.action !== 'delete') throw new Error('unsupported outbox action');
      if (op.action === 'put') {
        if (!OUTBOX_ENTITY_TYPES.includes(op.entityType)) throw new Error('unsupported outbox entity');
        shape(op.payload, SHAPES[op.entityType]);
        if (op.entityType === 'route-revision' && validateRoute(op.payload.points).length) throw new Error('invalid route revision');
        if ('id' in op.payload && op.payload.id !== op.entityId) throw new Error('outbox entity id mismatch');
        const position = op.entityType === 'mark' ? op.payload : op.entityType === 'catch' ? op.payload.position : op.entityType === 'check-in' ? op.payload : null;
        if (position !== null && ((position.lat === null) !== (position.lon === null) || (position.lat !== null && !isValidLatLon(position as { lat: number; lon: number })))) throw new Error('invalid outbox location');
      } else if (!(op.entityType in TABLES)) throw new Error('unsupported outbox deletion');
      const payloadJson = op.action === 'put' ? JSON.stringify(op.payload) : null;
      return db.transaction(() => {
        const existing = get(op.id);
        if (existing !== undefined) {
          if (existing.action !== op.action || existing.entityType !== op.entityType || existing.entityId !== op.entityId || JSON.stringify(existing.payload) !== payloadJson) throw new Error('op id reused with different operation');
          return existing;
        }
        if (op.action === 'delete') {
          const table = TABLES[op.entityType];
          if (db.get(`SELECT id FROM ${table} WHERE id = ?`, [op.entityId]) === undefined) throw new Error('local entity not found for tombstone');
          const at = new Date(now()).toISOString();
          db.run(`UPDATE ${table} SET deleted_at = COALESCE(deleted_at, ?), updated_at = ? WHERE id = ?`, [at, at, op.entityId]);
        }
        db.run('INSERT INTO sync_outbox (id, entity_type, entity_id, action, payload_json, next_attempt_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [op.id, op.entityType, op.entityId, op.action, payloadJson, now(), new Date(now()).toISOString()]);
        return get(op.id)!;
      });
    },
    acknowledge(id: string): void {
      const op = get(id);
      if (op === undefined) throw new Error('outbox op not found');
      if (op.state === 'failed') throw new Error('failed outbox op is terminal');
      if (op.state === 'sent') return;
      db.run("UPDATE sync_outbox SET attempts = attempts + 1, state = 'sent', reason = NULL WHERE id = ?", [id]);
    },
    recordFailure(id: string, reason: string): void {
      const op = get(id);
      if (op === undefined) throw new Error('outbox op not found');
      if (op.state !== 'pending') throw new Error('terminal outbox op');
      if (!reason.trim()) throw new Error('failure reason is required');
      const attempts = op.attempts + 1;
      db.run('UPDATE sync_outbox SET attempts = ?, next_attempt_at = ?, state = ?, reason = ? WHERE id = ?',
        [attempts, attempts >= MAX_ATTEMPTS ? op.nextAttemptAt : now() + retryDelayMs(attempts), attempts >= MAX_ATTEMPTS ? 'failed' : 'pending', reason, id]);
    },
    /**
     * The user's decision on a failed operation (F-OPS-02): queue it again from attempt 0.
     * Operations are append-only and cannot be deleted, so the only other choice is to leave
     * it failed, where it never sends. The local entity is never changed here.
     */
    retry(id: string): OutboxOperation {
      const op = get(id);
      if (op === undefined) throw new Error('outbox op not found');
      if (op.state !== 'failed') throw new Error('only a failed outbox op can be retried');
      db.run("UPDATE sync_outbox SET attempts = 0, next_attempt_at = ?, state = 'pending', reason = NULL WHERE id = ?", [now(), id]);
      return get(id)!;
    },
    /** A server merge must use this gate before changing a local entity. */
    applyIfLive(kind: DeleteEntity, id: string, apply: () => void): boolean {
      if (!(kind in TABLES)) throw new Error('unsupported remote entity');
      return db.transaction(() => {
        const row = db.get(`SELECT deleted_at FROM ${TABLES[kind]} WHERE id = ?`, [id]);
        if (row !== undefined && row['deleted_at'] !== null) return false;
        apply();
        return true;
      });
    },
    /** A conflicting server revision becomes its own visible route draft. */
    forkConflict(remote: RouteRevision): string {
      shape(remote, SHAPES['route-revision']);
      if (validateRoute(remote.points).length) throw new Error('invalid remote route revision');
      return db.transaction(() => {
        const prior = db.get('SELECT fork_route_id FROM sync_conflicts WHERE route_id = ? AND remote_revision_id = ?', [remote.routeId, remote.id]);
        if (prior !== undefined) return string(prior, 'fork_route_id');
        const local = db.get('SELECT r.id FROM routes r JOIN route_drafts d ON d.route_id = r.id WHERE r.id = ? AND r.deleted_at IS NULL', [remote.routeId]);
        if (local === undefined) throw new Error('conflict requires a live local draft');
        const forkId = string(db.get('SELECT lower(hex(randomblob(16))) AS id')!, 'id');
        const at = new Date(now()).toISOString();
        const name = `${remote.name} (sync conflict)`;
        db.run('INSERT INTO routes (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [forkId, name, at, at]);
        db.run('INSERT INTO route_drafts (route_id, name, points_json, updated_at) VALUES (?, ?, ?, ?)', [forkId, name, JSON.stringify(remote.points), at]);
        db.run('INSERT INTO sync_conflicts (route_id, remote_revision_id, fork_route_id, created_at) VALUES (?, ?, ?, ?)', [remote.routeId, remote.id, forkId, at]);
        return forkId;
      });
    },
  };
}

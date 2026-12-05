import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { createLibrary } from '../src/db/library';
import { migrate } from '../src/db/migrations';
import { createOutbox, MAX_ATTEMPTS, OUTBOX_ENTITY_TYPES, retryDelayMs, type OutboxEntity } from '../src/sync/outbox';

const dir = mkdtempSync(join(tmpdir(), 'plotdeck-outbox-'));
const opId = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const open: SqlDb[] = [];
const path = () => join(dir, `${Math.random().toString(36).slice(2)}.db`);
const at = (file: string) => {
  const db = openBetterSqlite(file);
  migrate(db);
  open.push(db);
  return db;
};
afterEach(() => {
  while (open.length) open.pop()!.close();
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const points = [
  { id: 'p1', name: 'A', lat: 40, lon: -70 },
  { id: 'p2', name: 'B', lat: 40.01, lon: -70.01 },
] as const;
const checkIn = { message: 'Synthetic check-in', at: '2026-09-28T12:00:00Z', lat: null, lon: null, accuracyM: null };

describe('persistent mobile outbox', () => {
  it('replaying an op id applies once and never changes its payload', () => {
    const db = at(path());
    const out = createOutbox(db, () => 1_000);
    const op = { id: opId(1), action: 'put', entityType: 'check-in', entityId: 'check-1', payload: checkIn } as const;
    expect(out.newId()).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    out.enqueue(op);
    out.enqueue(op);
    expect(out.due()).toHaveLength(1);
    expect(db.get('SELECT COUNT(*) AS n FROM sync_outbox')).toEqual({ n: 1 });
    expect(() => out.enqueue({ ...op, payload: { ...checkIn, message: 'changed' } })).toThrow(/op id.*different/);
    expect(out.get(op.id)?.payload).toEqual(checkIn);
    out.acknowledge(op.id);
    out.acknowledge(op.id);
    expect(out.get(op.id)).toMatchObject({ attempts: 1, state: 'sent' });
    expect(out.due()).toEqual([]);
    expect(() => db.run('DELETE FROM sync_outbox WHERE id = ?', [op.id])).toThrow(/append-only/);
  });

  it('caps retries, keeps the reason visible, and never schedules a failed op again', () => {
    const db = at(path());
    let now = 1_000;
    const out = createOutbox(db, () => now);
    out.enqueue({ id: opId(2), action: 'put', entityType: 'check-in', entityId: 'check-1', payload: checkIn });
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      expect(out.due().map((x) => x.id)).toEqual([opId(2)]);
      out.recordFailure(opId(2), 'network unavailable');
      const saved = out.get(opId(2))!;
      expect(saved.attempts).toBe(attempt);
      if (attempt < MAX_ATTEMPTS) now = saved.nextAttemptAt;
    }
    expect(out.get(opId(2))).toMatchObject({ state: 'failed', reason: 'network unavailable' });
    expect(out.failed().map((x) => x.id)).toEqual([opId(2)]);
    now += 1_000_000;
    expect(out.due()).toEqual([]);
    expect(() => out.recordFailure(opId(2), 'again')).toThrow(/terminal/);
  });

  it('the review can queue a failed op again from attempt 0, and nothing else (F-OPS-02)', () => {
    const db = at(path());
    let now = 1_000;
    const out = createOutbox(db, () => now);
    out.enqueue({ id: opId(9), action: 'put', entityType: 'check-in', entityId: 'check-9', payload: checkIn });
    expect(() => out.retry(opId(9))).toThrow(/only a failed/);
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      out.recordFailure(opId(9), 'network unavailable');
      now = Math.max(now, out.get(opId(9))!.nextAttemptAt);
    }
    expect(out.get(opId(9))?.state).toBe('failed');
    now += 5_000;
    expect(out.retry(opId(9))).toMatchObject({ state: 'pending', attempts: 0, reason: null, nextAttemptAt: now });
    expect(out.due().map((x) => x.id)).toEqual([opId(9)]);
    expect(out.failed()).toEqual([]);
    expect(() => out.retry(opId(9))).toThrow(/only a failed/);
    expect(() => out.retry('missing')).toThrow(/not found/);
  });

  it('uses a monotonic bounded backoff', () => {
    const delays = Array.from({ length: 20 }, (_, i) => retryDelayMs(i + 1));
    expect(delays[0]).toBe(30_000);
    expect(delays[1]).toBe(60_000);
    expect(delays.every((d, i) => d <= 3_600_000 && (i === 0 || d >= delays[i - 1]!))).toBe(true);
    expect(delays.at(-1)).toBe(3_600_000);
  });

  it('reopens with an offline edit and its pending operation intact', () => {
    const file = path();
    const db = at(file);
    const markId = createLibrary(db).marks.add({ name: 'Offline synthetic spot', kind: 'spot', source: 'entered', position: { lat: 40, lon: -70 } });
    const saved = createLibrary(db).marks.get(markId)!;
    createOutbox(db, () => 1_000).enqueue({ id: opId(6), action: 'put', entityType: 'mark', entityId: markId, payload: saved });
    db.close();
    open.pop();
    const reopened = at(file);
    expect(createLibrary(reopened).marks.get(markId)).toEqual(saved);
    expect(createOutbox(reopened, () => 2_000).due()).toMatchObject([{ id: opId(6), payload: saved }]);
  });

  it('forks conflicting remote geometry into a new reviewable draft, preserving both originals', () => {
    const db = at(path());
    const lib = createLibrary(db, () => '2026-09-28T12:00:00Z');
    const routeId = lib.routes.create('Local route');
    const saved = lib.routes.commit(routeId, 'Local route', points);
    const local = [{ ...points[0]!, lat: 40.02 }, points[1]!];
    lib.routes.saveDraft(routeId, 'My edits', local);
    const remote = { id: 'remote-rev-2', routeId, revision: 2, name: 'Remote route', points: [{ ...points[0]!, lon: -70.03 }, points[1]!], createdAt: '2026-09-28T13:00:00Z' };
    const out = createOutbox(db, () => 1_000);
    const forkId = out.forkConflict(remote);
    expect(forkId).not.toBe(routeId);
    expect(lib.routes.draft(forkId)).toEqual({ name: 'Remote route (sync conflict)', points: remote.points });
    expect(lib.routes.list().find((r) => r.id === forkId)).toMatchObject({ hasDraft: true, revision: null });
    expect(lib.routes.draft(routeId)).toEqual({ name: 'My edits', points: local });
    expect(lib.routes.latest(routeId)).toEqual(saved);
    expect(out.forkConflict(remote)).toBe(forkId);
    expect(db.get('SELECT COUNT(*) AS n FROM sync_conflicts')).toEqual({ n: 1 });
  });

  it('keeps a delete tombstone and queued op across restart and refuses remote resurrection', () => {
    const file = path();
    const db = at(file);
    const markId = createLibrary(db).marks.add({ name: 'Synthetic mark', kind: 'spot', source: 'entered', position: { lat: 40, lon: -70 } });
    const out = createOutbox(db, () => 1_000);
    out.enqueue({ id: opId(3), action: 'delete', entityType: 'mark', entityId: markId });
    expect(db.get('SELECT deleted_at FROM marks WHERE id = ?', [markId])?.['deleted_at']).toBeTruthy();
    db.close();
    open.pop();

    const reopened = at(file);
    const afterRestart = createOutbox(reopened, () => 2_000);
    expect(afterRestart.due().map((x) => x.id)).toEqual([opId(3)]);
    let applied = 0;
    expect(afterRestart.applyIfLive('mark', markId, () => { applied++; reopened.run('UPDATE marks SET deleted_at = NULL WHERE id = ?', [markId]); })).toBe(false);
    expect(applied).toBe(0);
    expect(createLibrary(reopened).marks.get(markId)).toBeUndefined();
    afterRestart.acknowledge(opId(3));
    expect(reopened.get('SELECT deleted_at FROM marks WHERE id = ?', [markId])?.['deleted_at']).toBeTruthy();
  });

  it('has a fixed data-only payload allowlist with no motor, command, or route execution type', () => {
    expect(OUTBOX_ENTITY_TYPES).toEqual(['mark', 'catch', 'trip', 'route-revision', 'check-in']);
    // @ts-expect-error A motor command cannot be an outbox entity.
    const forbidden: OutboxEntity = 'motor-command';
    expect(forbidden).not.toBe(OUTBOX_ENTITY_TYPES[0]);
    const out = createOutbox(at(path()));
    expect(() => out.enqueue({ id: opId(4), action: 'put', entityType: 'motor-command', entityId: 'x', payload: {} } as never)).toThrow(/unsupported/);
    expect(() => out.enqueue({ id: opId(5), action: 'put', entityType: 'check-in', entityId: 'x', payload: { ...checkIn, motorCommand: 'start' } } as never)).toThrow(/payload/);
    expect(() => out.enqueue({ id: opId(7), action: 'put', entityType: 'route-revision', entityId: 'rev-1', payload: { id: 'rev-1', routeId: 'route-1', revision: 1, name: 'Data route', points: [{ ...points[0], command: 'throttle' }], createdAt: checkIn.at } } as never)).toThrow(/payload/);
    expect(out.due()).toEqual([]);
  });
});

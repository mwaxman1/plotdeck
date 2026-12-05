import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { MIGRATIONS, migrate, type Migration } from '../src/db/migrations';

let dir = '';
const openDbs: SqlDb[] = [];

function newDb(): { db: SqlDb; path: string } {
  if (dir === '') {
    dir = join(tmpdir(), `plotdeck-test-${process.pid}`);
    mkdirSync(dir, { recursive: true });
  }
  const path = join(dir, `db-${Math.random().toString(36).slice(2)}.db`);
  const db = openBetterSqlite(path);
  openDbs.push(db);
  return { db, path };
}

afterEach(() => {
  while (openDbs.length > 0) openDbs.pop()?.close();
});

describe('versioned migration runner', () => {
  it('applies all pending migrations in order to a fresh database', () => {
    const { db } = newDb();
    const applied = migrate(db);
    expect(applied).toEqual(MIGRATIONS.map((m) => m.version));
    expect(db.getVersion()).toBe(MIGRATIONS.length);
    const tables = db
      .all(`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .map((r) => String(r['name']));
    for (const m of MIGRATIONS) {
      for (const stmt of m.statements) {
        const match = /CREATE TABLE (\w+)/.exec(stmt);
        if (match?.[1] !== undefined) expect(tables).toContain(match[1]);
      }
    }
  });

  it('is idempotent: re-running on a migrated database applies nothing', () => {
    const { db } = newDb();
    migrate(db);
    expect(migrate(db)).toEqual([]);
    expect(db.getVersion()).toBe(MIGRATIONS.length);
  });

  it('applies only pending migrations when reopening a partially migrated database', () => {
    const { db, path } = newDb();
    migrate(db, MIGRATIONS.slice(0, 1));
    db.close();
    openDbs.pop();
    const reopened = openBetterSqlite(path);
    openDbs.push(reopened);
    expect(reopened.getVersion()).toBe(1);
    expect(migrate(reopened)).toEqual(MIGRATIONS.slice(1).map((m) => m.version));
    expect(reopened.getVersion()).toBe(MIGRATIONS.length);
  });

  it('rolls back a failing migration completely: version and partial tables unchanged', () => {
    const { db } = newDb();
    migrate(db);
    const versionBefore = db.getVersion();
    const broken: Migration = {
      version: MIGRATIONS.length + 1,
      name: 'deliberately-broken',
      statements: [
        `CREATE TABLE should_not_exist (id INTEGER PRIMARY KEY)`,
        `CREATE TABLE syntax error here (`,
      ],
    };
    expect(() => migrate(db, [...MIGRATIONS, broken])).toThrow();
    expect(db.getVersion()).toBe(versionBefore);
    const row = db.get(`SELECT name FROM sqlite_master WHERE name = 'should_not_exist'`);
    expect(row).toBeUndefined();
    // The database is still usable after the rollback.
    expect(migrate(db)).toEqual([]);
  });

  it('rejects non-contiguous migration versions instead of skipping ahead', () => {
    const { db } = newDb();
    const gapped: Migration = { version: 5, name: 'gap', statements: [`CREATE TABLE gap_t (id)`] };
    expect(() => migrate(db, [gapped])).toThrow(/gap/);
    expect(db.getVersion()).toBe(0);
  });
});

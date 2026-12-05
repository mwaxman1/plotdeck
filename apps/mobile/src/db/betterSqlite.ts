import Database from 'better-sqlite3';
import type { Row, SqlDb } from './driver';

/** Test-only adapter: the same SqlDb surface over better-sqlite3 so migration/reopen
 *  semantics run against a real SQLite file, not schema strings. */
export function openBetterSqlite(path: string): SqlDb {
  const db = new Database(path);
  db.pragma('foreign_keys = ON');
  return {
    exec: (sql) => {
      db.exec(sql);
    },
    run: (sql, params = []) => {
      db.prepare(sql).run(...params);
    },
    get: (sql, params = []) => db.prepare(sql).get(...params) as Row | undefined,
    all: (sql, params = []) => db.prepare(sql).all(...params) as Row[],
    transaction: (fn) => db.transaction(fn)(),
    getVersion: () => db.pragma('user_version', { simple: true }) as number,
    setVersion: (version) => {
      db.pragma(`user_version = ${version}`);
    },
    close: () => {
      db.close();
    },
  };
}

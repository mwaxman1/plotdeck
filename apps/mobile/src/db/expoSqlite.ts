import * as SQLite from 'expo-sqlite';
import type { BindValue, Row, SqlDb } from './driver';

/**
 * One wrapper per JS runtime. On Android, expo-sqlite 57 hands every
 * `openDatabaseSync('plotdeck.db')` wrapper the same cached NativeDatabase (SQLiteModule.kt),
 * and garbage-collecting a stale wrapper runs `sharedObjectDidRelease()`, which closes that
 * connection under the live one (NativeDatabase.kt, no refcount check). The next query fails
 * with "NativeDatabase.prepareSync has been rejected → NullPointerException" (reproduced here;
 * same analysis as boardsesh/boardsesh#5410). The provider re-runs its open when React discards
 * a render or the activity is recreated in a live process, so the handle lives at module scope.
 */
let shared: SqlDb | undefined;

/** App adapter over expo-sqlite's synchronous API. */
export function openLocalDb(): SqlDb {
  shared ??= openSqliteFile('plotdeck.db');
  return shared;
}

/**
 * Any other SQLite file (backup snapshot, staged restore), by absolute path. Never the live
 * file: that one is opened only through openLocalDb.
 */
export function openSqliteFile(nameOrPath: string): SqlDb {
  const slash = nameOrPath.lastIndexOf('/');
  const db =
    slash < 0
      ? SQLite.openDatabaseSync(nameOrPath)
      : SQLite.openDatabaseSync(nameOrPath.slice(slash + 1), undefined, nameOrPath.slice(0, slash));
  // Off by default per connection in SQLite; without it every REFERENCES is decorative.
  db.execSync('PRAGMA foreign_keys = ON');
  const wrapper: SqlDb = {
    exec: (sql) => {
      db.execSync(sql);
    },
    run: (sql, params: readonly BindValue[] = []) => {
      db.runSync(sql, [...params]);
    },
    get: (sql, params: readonly BindValue[] = []) => {
      // expo-sqlite returns null for "no row"; the shared driver contract (and every
      // repo's `row === undefined` guard) is undefined. Without this mapping the very
      // first launch on a fresh database crashed in AppProvider reading null['open'].
      const row = db.getFirstSync<Row>(sql, [...params]);
      return row === null ? undefined : row;
    },
    all: (sql, params: readonly BindValue[] = []) => db.getAllSync(sql, [...params]) as Row[],
    // withTransactionSync is typed (task: () => void) => void; capture the value to keep
    // the driver's generic transaction contract.
    transaction: <T>(fn: () => T): T => {
      let result: { value: T } | undefined;
      db.withTransactionSync(() => {
        result = { value: fn() };
      });
      if (result === undefined) {
        throw new Error('transaction callback did not execute');
      }
      return result.value;
    },
    getVersion: () => {
      const row = db.getFirstSync(`PRAGMA user_version`) as Row | undefined;
      const version = row?.['user_version'];
      return typeof version === 'number' ? version : 0;
    },
    setVersion: (version) => {
      db.execSync(`PRAGMA user_version = ${version}`);
    },
    close: () => {
      if (shared === wrapper) shared = undefined;
      db.closeSync();
    },
  };
  return wrapper;
}

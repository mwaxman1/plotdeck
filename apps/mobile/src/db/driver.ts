/** Minimal synchronous SQLite surface shared by the app (expo-sqlite) and tests (better-sqlite3). */

/** Values our repositories actually bind. */
export type BindValue = string | number | null;
export type Row = { readonly [key: string]: unknown };

export interface SqlDb {
  exec(sql: string): void;
  run(sql: string, params?: readonly BindValue[]): void;
  get(sql: string, params?: readonly BindValue[]): Row | undefined;
  all(sql: string, params?: readonly BindValue[]): readonly Row[];
  /** Runs fn atomically; rolls back on throw. */
  transaction<T>(fn: () => T): T;
  getVersion(): number;
  setVersion(version: number): void;
  close(): void;
}

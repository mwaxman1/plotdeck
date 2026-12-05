import { beforeEach, describe, expect, it, vi } from 'vitest';

// expo-sqlite is native; count how often the adapter opens a real wrapper.
const openDatabaseSync = vi.fn(() => ({
  execSync: vi.fn(),
  closeSync: vi.fn(),
}));
vi.mock('expo-sqlite', () => ({ openDatabaseSync }));

describe('app database adapter', () => {
  beforeEach(() => {
    vi.resetModules();
    openDatabaseSync.mockClear();
  });

  it('opens one expo-sqlite wrapper per JS runtime, however often the provider asks', async () => {
    // A second wrapper for the same file shares its native connection on Android, and
    // collecting the stale one closes the connection under the live one.
    const { openLocalDb } = await import('../src/db/expoSqlite');
    const first = openLocalDb();
    expect(openLocalDb()).toBe(first);
    expect(openLocalDb()).toBe(first);
    expect(openDatabaseSync).toHaveBeenCalledTimes(1);
  });

  it('opens a fresh wrapper only after an explicit close', async () => {
    const { openLocalDb } = await import('../src/db/expoSqlite');
    openLocalDb().close();
    openLocalDb();
    expect(openDatabaseSync).toHaveBeenCalledTimes(2);
  });

  it('closing another SQLite file keeps the live wrapper', async () => {
    const { openLocalDb, openSqliteFile } = await import('../src/db/expoSqlite');
    const live = openLocalDb();
    openSqliteFile('/cache/restore-staged.db').close();
    expect(openLocalDb()).toBe(live);
    expect(openDatabaseSync).toHaveBeenLastCalledWith('restore-staged.db', undefined, '/cache');
  });
});

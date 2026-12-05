import type { SqlDb } from './driver';
import { AIR_DRAFT_MAX_M, HULL_DRAFT_MAX_M, validMetres } from '../boatProfile';
import { DEFAULT_SETTINGS, parseSettings, type AppSettings } from '../settings';

const SETTINGS_KEY = 'app_settings_v1';

export interface SettingsRepo {
  get(): AppSettings;
  save(next: AppSettings): void;
}

export function createSettingsRepo(db: SqlDb): SettingsRepo {
  return {
    get() {
      const row = db.get(`SELECT value FROM settings WHERE key = ?`, [SETTINGS_KEY]);
      if (row === undefined) return DEFAULT_SETTINGS;
      try {
        return parseSettings(JSON.parse(String(row['value'])));
      } catch {
        // Corrupt row: fall back to defaults rather than crash the boot path.
        return DEFAULT_SETTINGS;
      }
    },
    save(next: AppSettings) {
      db.transaction(() => {
        db.run(
          `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          [SETTINGS_KEY, JSON.stringify(next), new Date().toISOString()],
        );
      });
    },
  };
}

/**
 * Boat profile: name plus hull and air draft in metres. A null draft is unknown (decision D10);
 * no default dimension is ever invented.
 */
export interface BoatProfile {
  readonly name: string;
  readonly hullDraftM: number | null;
  readonly airDraftM: number | null;
}

export interface BoatProfileRepo {
  get(): BoatProfile;
  setName(name: string): void;
  /** Throws RangeError for a value outside the bounds; null clears to unknown. */
  setDimensions(hullDraftM: number | null, airDraftM: number | null): void;
}

export function createBoatProfileRepo(db: SqlDb): BoatProfileRepo {
  const write = (sql: string, params: readonly (string | number | null)[]) =>
    db.transaction(() => db.run(sql, [...params, new Date().toISOString()]));
  return {
    get() {
      const row = db.get(`SELECT name, hull_draft_m, air_draft_m FROM boat_profile WHERE id = 1`);
      const name = row?.['name'];
      return {
        name: typeof name === 'string' ? name : '',
        hullDraftM: validMetres(row?.['hull_draft_m'], HULL_DRAFT_MAX_M),
        airDraftM: validMetres(row?.['air_draft_m'], AIR_DRAFT_MAX_M),
      };
    },
    setName(name: string) {
      write(
        `INSERT INTO boat_profile (id, name, updated_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
        [name],
      );
    },
    setDimensions(hullDraftM, airDraftM) {
      if (hullDraftM !== null && validMetres(hullDraftM, HULL_DRAFT_MAX_M) === null) throw new RangeError('hull draft out of range');
      if (airDraftM !== null && validMetres(airDraftM, AIR_DRAFT_MAX_M) === null) throw new RangeError('air draft out of range');
      write(
        `INSERT INTO boat_profile (id, hull_draft_m, air_draft_m, updated_at) VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET hull_draft_m = excluded.hull_draft_m, air_draft_m = excluded.air_draft_m, updated_at = excluded.updated_at`,
        [hullDraftM, airDraftM],
      );
    },
  };
}

export interface LastSession {
  readonly open: boolean;
  readonly bootCount: number;
  readonly startedAt: string | null;
}

export interface SessionRepo {
  /** undefined on first launch (no row yet) */
  getLast(): LastSession | undefined;
  markOpened(nowIso?: string): void;
}

export function createSessionRepo(db: SqlDb): SessionRepo {
  return {
    getLast() {
      const row = db.get(`SELECT open, boot_count, started_at FROM session_state WHERE id = 1`);
      if (row === undefined) return undefined;
      const open = row['open'];
      const bootCount = row['boot_count'];
      const startedAt = row['started_at'];
      return {
        open: open === 1,
        bootCount: typeof bootCount === 'number' ? bootCount : 0,
        startedAt: typeof startedAt === 'string' ? startedAt : null,
      };
    },
    markOpened(nowIso = new Date().toISOString()) {
      db.transaction(() => {
        db.run(
          `INSERT INTO session_state (id, open, boot_count, started_at, updated_at) VALUES (1, 1, 1, ?, ?)
           ON CONFLICT(id) DO UPDATE SET open = 1, boot_count = boot_count + 1,
             started_at = excluded.started_at, updated_at = excluded.updated_at`,
          [nowIso, nowIso],
        );
      });
    },
  };
}

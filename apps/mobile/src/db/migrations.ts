import type { SqlDb } from './driver';

export interface Migration {
  /** contiguous, 1-based schema version */
  readonly version: number;
  readonly name: string;
  readonly statements: readonly string[];
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'settings-and-boat-profile',
    statements: [
      `CREATE TABLE settings (
         key TEXT PRIMARY KEY NOT NULL,
         value TEXT NOT NULL,
         updated_at TEXT NOT NULL
       )`,
      `CREATE TABLE boat_profile (
         id INTEGER PRIMARY KEY CHECK (id = 1),
         name TEXT NOT NULL DEFAULT '',
         updated_at TEXT NOT NULL
       )`,
    ],
  },
  {
    version: 2,
    name: 'session-state',
    statements: [
      `CREATE TABLE session_state (
         id INTEGER PRIMARY KEY CHECK (id = 1),
         open INTEGER NOT NULL DEFAULT 1,
         boot_count INTEGER NOT NULL DEFAULT 0,
         started_at TEXT,
         updated_at TEXT NOT NULL
       )`,
    ],
  },
  {
    version: 3,
    name: 'routes-marks-trips-catches-tracks',
    // Invariants live in the schema so no caller can bypass them: saved route revisions
    // are immutable, a catch's capture time/position never changes after recording, and
    // at most one trip is active.
    statements: [
      `CREATE TABLE routes (
         id TEXT PRIMARY KEY NOT NULL,
         name TEXT NOT NULL,
         created_at TEXT NOT NULL,
         updated_at TEXT NOT NULL,
         deleted_at TEXT
       )`,
      `CREATE TABLE route_revisions (
         id TEXT PRIMARY KEY NOT NULL,
         route_id TEXT NOT NULL REFERENCES routes(id),
         revision INTEGER NOT NULL CHECK (revision >= 1),
         name TEXT NOT NULL,
         points_json TEXT NOT NULL,
         point_count INTEGER NOT NULL CHECK (point_count BETWEEN 1 AND 100),
         created_at TEXT NOT NULL,
         UNIQUE (route_id, revision)
       )`,
      `CREATE TRIGGER route_revisions_no_update BEFORE UPDATE ON route_revisions
       BEGIN SELECT RAISE(ABORT, 'route revisions are immutable'); END`,
      `CREATE TRIGGER route_revisions_no_delete BEFORE DELETE ON route_revisions
       BEGIN SELECT RAISE(ABORT, 'route revisions are immutable'); END`,
      `CREATE TABLE route_drafts (
         route_id TEXT PRIMARY KEY NOT NULL REFERENCES routes(id),
         name TEXT NOT NULL,
         points_json TEXT NOT NULL,
         updated_at TEXT NOT NULL
       )`,
      `CREATE TABLE marks (
         id TEXT PRIMARY KEY NOT NULL,
         name TEXT NOT NULL,
         kind TEXT NOT NULL CHECK (kind IN ('spot', 'structure', 'bait', 'no-go')),
         lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
         lon REAL NOT NULL CHECK (lon BETWEEN -180 AND 180),
         accuracy_m REAL,
         observed_at TEXT,
         source TEXT NOT NULL CHECK (source IN ('gps', 'chart', 'entered', 'gpx')),
         tags TEXT NOT NULL DEFAULT '',
         notes TEXT NOT NULL DEFAULT '',
         created_at TEXT NOT NULL,
         updated_at TEXT NOT NULL,
         deleted_at TEXT
       )`,
      `CREATE TABLE trips (
         id TEXT PRIMARY KEY NOT NULL,
         name TEXT NOT NULL,
         target_species TEXT NOT NULL DEFAULT '',
         method TEXT NOT NULL DEFAULT '',
         notes TEXT NOT NULL DEFAULT '',
         started_at TEXT NOT NULL,
         ended_at TEXT,
         created_at TEXT NOT NULL,
         updated_at TEXT NOT NULL,
         deleted_at TEXT,
         CHECK (deleted_at IS NULL OR ended_at IS NOT NULL)
       )`,
      `CREATE UNIQUE INDEX trips_one_active ON trips (ended_at IS NULL) WHERE ended_at IS NULL`,
      `CREATE TABLE catches (
         id TEXT PRIMARY KEY NOT NULL,
         trip_id TEXT REFERENCES trips(id),
         captured_at TEXT NOT NULL,
         lat REAL CHECK (lat BETWEEN -90 AND 90),
         lon REAL CHECK (lon BETWEEN -180 AND 180),
         accuracy_m REAL,
         position_at TEXT,
         species TEXT NOT NULL DEFAULT '',
         count INTEGER NOT NULL DEFAULT 1 CHECK (count >= 0),
         length REAL CHECK (length IS NULL OR length > 0),
         length_unit TEXT CHECK (length_unit IN ('in', 'cm')),
         kept INTEGER CHECK (kept IN (0, 1)),
         bait TEXT NOT NULL DEFAULT '',
         technique TEXT NOT NULL DEFAULT '',
         notes TEXT NOT NULL DEFAULT '',
         created_at TEXT NOT NULL,
         updated_at TEXT NOT NULL,
         deleted_at TEXT,
         CHECK ((lat IS NULL) = (lon IS NULL)),
         CHECK ((length IS NULL) = (length_unit IS NULL))
       )`,
      `CREATE TRIGGER catches_capture_immutable
       BEFORE UPDATE OF trip_id, captured_at, lat, lon, accuracy_m, position_at ON catches
       BEGIN SELECT RAISE(ABORT, 'catch capture time and position are immutable'); END`,
      `CREATE INDEX catches_trip_time ON catches (trip_id, captured_at)`,
      `CREATE TABLE track_points (
         trip_id TEXT NOT NULL REFERENCES trips(id),
         t TEXT NOT NULL,
         lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
         lon REAL NOT NULL CHECK (lon BETWEEN -180 AND 180),
         accuracy_m REAL,
         speed_mps REAL,
         course_deg REAL
       )`,
      `CREATE INDEX track_points_trip_time ON track_points (trip_id, t)`,
    ],
  },
  {
    version: 4,
    name: 'chart-packs',
    // Pack lifecycle lives in the schema: only listed state transitions are possible, a pack
    // can be active only once verified (ready), and at most one pack is active. The active
    // flag flips inside one transaction, so the previous pack stays active until then.
    statements: [
      `CREATE TABLE chart_packs (
         id TEXT PRIMARY KEY NOT NULL,
         region_id TEXT NOT NULL,
         version TEXT NOT NULL,
         state TEXT NOT NULL CHECK (state IN ('queued', 'downloading', 'paused', 'verifying', 'ready', 'failed', 'obsolete')),
         active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
         dir TEXT NOT NULL,
         source TEXT NOT NULL,
         manifest_json TEXT NOT NULL,
         done_files INTEGER NOT NULL DEFAULT 0,
         total_files INTEGER NOT NULL DEFAULT 0,
         error TEXT,
         created_at TEXT NOT NULL,
         updated_at TEXT NOT NULL,
         activated_at TEXT,
         CHECK (active = 0 OR state = 'ready')
       )`,
      `CREATE UNIQUE INDEX chart_packs_one_active ON chart_packs (active) WHERE active = 1`,
      `CREATE TRIGGER chart_packs_state_transitions BEFORE UPDATE OF state ON chart_packs
       WHEN NEW.state <> OLD.state AND NOT (
            (OLD.state = 'queued' AND NEW.state IN ('downloading', 'failed'))
         OR (OLD.state = 'downloading' AND NEW.state IN ('paused', 'verifying', 'failed'))
         OR (OLD.state = 'paused' AND NEW.state IN ('downloading', 'failed'))
         OR (OLD.state = 'verifying' AND NEW.state IN ('ready', 'failed'))
         OR (OLD.state = 'ready' AND NEW.state = 'obsolete' AND OLD.active = 0)
         OR (OLD.state = 'failed' AND NEW.state = 'obsolete'))
       BEGIN SELECT RAISE(ABORT, 'illegal chart pack state transition'); END`,
      `CREATE TRIGGER chart_packs_insert_queued BEFORE INSERT ON chart_packs
       WHEN NEW.state <> 'queued' OR NEW.active <> 0
       BEGIN SELECT RAISE(ABORT, 'chart packs start queued and inactive'); END`,
    ],
  },
  {
    version: 5,
    name: 'route-folders-and-tags',
    // Organisation lives on the route, not the revision: revisions stay immutable.
    statements: [
      `ALTER TABLE routes ADD COLUMN folder TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE routes ADD COLUMN tags TEXT NOT NULL DEFAULT ''`,
      `CREATE INDEX routes_folder ON routes (folder)`,
    ],
  },
  {
    version: 6,
    name: 'library-search-and-raw-tracks',
    // Recorded fixes are append-only: display simplification and replay read them, and
    // nothing may rewrite or drop them. Catch tags are details, outside the capture trigger.
    statements: [
      `CREATE TRIGGER track_points_no_update BEFORE UPDATE ON track_points
       BEGIN SELECT RAISE(ABORT, 'recorded track fixes are immutable'); END`,
      `CREATE TRIGGER track_points_no_delete BEFORE DELETE ON track_points
       BEGIN SELECT RAISE(ABORT, 'recorded track fixes are immutable'); END`,
      `ALTER TABLE catches ADD COLUMN tags TEXT NOT NULL DEFAULT ''`,
      `CREATE INDEX catches_captured ON catches (captured_at)`,
      `CREATE INDEX marks_when ON marks (COALESCE(observed_at, created_at))`,
    ],
  },
  {
    version: 7,
    name: 'catch-media',
    // Photo files live in app-private storage; rows hold names only. A tombstoned catch
    // loses its media rows (its files are then swept), and media never attaches to one.
    statements: [
      `CREATE TABLE catch_media (
         id TEXT PRIMARY KEY,
         catch_id TEXT NOT NULL REFERENCES catches (id),
         file TEXT NOT NULL UNIQUE,
         thumb TEXT UNIQUE,
         taken_at TEXT,
         added_at TEXT NOT NULL
       )`,
      `CREATE INDEX catch_media_catch ON catch_media (catch_id, added_at)`,
      `CREATE TRIGGER catch_media_live_catch BEFORE INSERT ON catch_media
       WHEN (SELECT deleted_at FROM catches WHERE id = NEW.catch_id) IS NOT NULL
       BEGIN SELECT RAISE(ABORT, 'cannot attach media to a deleted catch'); END`,
      `CREATE TRIGGER catches_delete_media AFTER UPDATE OF deleted_at ON catches
       WHEN NEW.deleted_at IS NOT NULL
       BEGIN DELETE FROM catch_media WHERE catch_id = NEW.id; END`,
    ],
  },
  {
    version: 8,
    name: 'sync-outbox-and-conflict-forks',
    statements: [
      `CREATE TABLE sync_outbox (
         id TEXT PRIMARY KEY NOT NULL,
         entity_type TEXT NOT NULL CHECK (entity_type IN ('mark', 'catch', 'trip', 'route', 'route-revision', 'check-in')),
         entity_id TEXT NOT NULL,
         action TEXT NOT NULL CHECK (action IN ('put', 'delete')),
         payload_json TEXT,
         attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
         next_attempt_at INTEGER NOT NULL,
         state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'sent', 'failed')),
         reason TEXT,
         created_at TEXT NOT NULL,
         CHECK ((action = 'put' AND entity_type <> 'route' AND payload_json IS NOT NULL)
           OR (action = 'delete' AND entity_type IN ('mark', 'catch', 'trip', 'route') AND payload_json IS NULL))
       )`,
      `CREATE INDEX sync_outbox_due ON sync_outbox (next_attempt_at) WHERE state = 'pending'`,
      `CREATE TRIGGER sync_outbox_immutable BEFORE UPDATE OF id, entity_type, entity_id, action, payload_json ON sync_outbox
       BEGIN SELECT RAISE(ABORT, 'outbox operations are append-only'); END`,
      `CREATE TRIGGER sync_outbox_no_delete BEFORE DELETE ON sync_outbox
       BEGIN SELECT RAISE(ABORT, 'outbox operations are append-only'); END`,
      `CREATE TABLE sync_conflicts (
         route_id TEXT NOT NULL REFERENCES routes(id),
         remote_revision_id TEXT NOT NULL,
         fork_route_id TEXT NOT NULL UNIQUE REFERENCES routes(id),
         created_at TEXT NOT NULL,
         PRIMARY KEY (route_id, remote_revision_id)
       )`,
    ],
  },
  {
    version: 9,
    name: 'recorded-sonar-bundles',
    statements: [
      `CREATE TABLE sonar_bundles (
         id TEXT PRIMARY KEY NOT NULL,
         manifest_json TEXT NOT NULL,
         bundle_json TEXT NOT NULL,
         indexes_json TEXT NOT NULL
       )`,
      `CREATE TABLE sonar_annotations (
         id TEXT PRIMARY KEY NOT NULL,
         bundle_id TEXT NOT NULL REFERENCES sonar_bundles(id) ON DELETE CASCADE,
         channel_id TEXT NOT NULL,
         label TEXT NOT NULL CHECK (length(trim(label)) > 0),
         time REAL,
         sample_index INTEGER,
         CHECK (time IS NOT NULL OR sample_index IS NOT NULL)
       )`,
      `CREATE INDEX sonar_annotations_channel ON sonar_annotations (bundle_id, channel_id)`,
    ],
  },
  {
    version: 10,
    name: 'boat-profile-dimensions',
    statements: [
      // Decision D10: hull and air draft, metres, NULL = unknown. Bounds mirror src/boatProfile.ts.
      `ALTER TABLE boat_profile ADD COLUMN hull_draft_m REAL CHECK (hull_draft_m IS NULL OR (hull_draft_m > 0 AND hull_draft_m <= 5))`,
      `ALTER TABLE boat_profile ADD COLUMN air_draft_m REAL CHECK (air_draft_m IS NULL OR (air_draft_m > 0 AND air_draft_m <= 30))`,
    ],
  },
];

/**
 * Versioned migration runner. Reads the schema version, applies pending migrations in
 * order, each inside a transaction together with the version bump, so a crash mid-migration
 * leaves the previous version fully intact (reopen-safe by construction).
 */
export function migrate(db: SqlDb, migrations: readonly Migration[] = MIGRATIONS): readonly number[] {
  let current = db.getVersion();
  const applied: number[] = [];
  for (const migration of migrations) {
    if (migration.version <= current) continue;
    if (migration.version !== current + 1) {
      throw new Error(`migration gap: expected version ${current + 1}, found ${migration.version} (${migration.name})`);
    }
    db.transaction(() => {
      for (const statement of migration.statements) db.exec(statement);
      db.setVersion(migration.version);
    });
    applied.push(migration.version);
    current = migration.version;
  }
  return applied;
}

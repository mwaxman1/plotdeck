import type { LatLon } from '../geo';
import { describeIssue, newPoint, validateRoute, type Points } from '../routeDraft';
import type { BindValue, Row, SqlDb } from './driver';

export const MARK_KINDS = ['spot', 'structure', 'bait', 'no-go'] as const;
export type MarkKind = (typeof MARK_KINDS)[number];
export type MarkSource = 'gps' | 'chart' | 'entered' | 'gpx';

/** One observed position sample from a real source, with its own time and accuracy. */
export interface Fix extends LatLon {
  readonly accuracyM: number | null;
  readonly observedAt: string;
}

export interface Mark extends LatLon {
  readonly id: string;
  readonly name: string;
  readonly kind: MarkKind;
  readonly accuracyM: number | null;
  readonly observedAt: string | null;
  readonly source: MarkSource;
  readonly tags: string;
  readonly notes: string;
  readonly createdAt: string;
}

export interface RouteSummary {
  readonly id: string;
  readonly name: string;
  /** latest saved revision; null while the route exists only as a draft */
  readonly revision: number | null;
  readonly pointCount: number;
  readonly hasDraft: boolean;
  readonly folder: string;
  readonly tags: string;
  readonly updatedAt: string;
}

export interface RouteRevision {
  readonly id: string;
  readonly routeId: string;
  readonly revision: number;
  readonly name: string;
  readonly points: Points;
  readonly createdAt: string;
}

export interface Trip {
  readonly id: string;
  readonly name: string;
  readonly targetSpecies: string;
  readonly method: string;
  readonly notes: string;
  readonly startedAt: string;
  readonly endedAt: string | null;
}

export interface Catch {
  readonly id: string;
  readonly tripId: string | null;
  /** when the catch was requested — never the end of later editing */
  readonly capturedAt: string;
  /** position at request time, or null when there was no fix */
  readonly position: Fix | null;
  readonly species: string;
  readonly count: number;
  readonly length: number | null;
  readonly lengthUnit: 'in' | 'cm' | null;
  readonly kept: boolean | null;
  readonly bait: string;
  readonly technique: string;
  readonly notes: string;
  /** comma separated, like mark tags */
  readonly tags: string;
}

export type CatchDetails = Pick<Catch, 'species' | 'count' | 'length' | 'lengthUnit' | 'kept' | 'bait' | 'technique' | 'notes'> &
  Partial<Pick<Catch, 'tags'>>;

/** Library search: free text, an optional time range and one whole tag. */
export interface CatchMedia {
  readonly id: string;
  readonly catchId: string;
  /** names inside the private media folder */
  readonly file: string;
  readonly thumb: string | null;
  /** from the photo's own EXIF; null = unknown, never a file date */
  readonly takenAt: string | null;
  readonly addedAt: string;
}

export interface SearchFilter {
  readonly query?: string;
  /** ISO time, inclusive */
  readonly from?: string;
  /** ISO time, exclusive */
  readonly until?: string;
  /** matches one whole comma-separated tag, case-insensitively */
  readonly tag?: string;
}

export interface TrackPoint extends LatLon {
  readonly t: string;
  readonly accuracyM: number | null;
  readonly speedMps: number | null;
  readonly courseDeg: number | null;
}

export type DeletedKind = 'route' | 'mark' | 'trip' | 'catch';
export interface DeletedItem {
  readonly kind: DeletedKind;
  readonly id: string;
  readonly name: string;
  readonly deletedAt: string;
}

// ---- row decoding (the DB file is a trust boundary: old builds, corruption) ---------

const str = (row: Row, key: string): string => {
  const v = row[key];
  if (typeof v !== 'string') throw new Error(`column ${key}: expected text`);
  return v;
};
const optStr = (row: Row, key: string): string | null => (typeof row[key] === 'string' ? (row[key] as string) : null);
const num = (row: Row, key: string): number => {
  const v = row[key];
  if (typeof v !== 'number') throw new Error(`column ${key}: expected number`);
  return v;
};
const optNum = (row: Row, key: string): number | null => (typeof row[key] === 'number' ? (row[key] as number) : null);

export function parsePoints(json: string): Points {
  const raw: unknown = JSON.parse(json);
  if (!Array.isArray(raw)) throw new Error('route points: expected an array');
  return raw.map((p: unknown, i) => {
    const o = (typeof p === 'object' && p !== null ? p : {}) as Record<string, unknown>;
    const { id, name, lat, lon } = o;
    if (typeof id !== 'string' || typeof name !== 'string' || typeof lat !== 'number' || typeof lon !== 'number') {
      throw new Error(`route point ${i + 1}: malformed`);
    }
    return { id, name, lat, lon };
  });
}

const escapeLike = (q: string): string => q.trim().replace(/[\\%_]/g, '\\$&');
const like = (q: string): string => `%${escapeLike(q)}%`;

/**
 * WHERE clauses and ORDER BY for a library search over one table. `when` is the indexed
 * time expression, `primary` the column an exact or prefix match ranks first on. Ties fall
 * back to newest first, then id, so the same data always lists in the same order.
 */
function searchSql(f: SearchFilter, when: string, primary: string, textColumns: readonly string[]) {
  const q = (f.query ?? '').trim();
  const where = [`(${textColumns.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`];
  const params: BindValue[] = textColumns.map(() => like(q));
  if (f.from !== undefined) {
    where.push(`${when} >= ?`);
    params.push(f.from);
  }
  if (f.until !== undefined) {
    where.push(`${when} < ?`);
    params.push(f.until);
  }
  const tag = (f.tag ?? '').trim();
  if (tag !== '') {
    // ponytail: normalises single spaces around commas only; store normalised tags if that falls short.
    where.push(`(',' || replace(replace(tags, ' ,', ','), ', ', ',') || ',') LIKE ? ESCAPE '\\'`);
    params.push(`%,${escapeLike(tag)},%`);
  }
  const rank = q === '' ? '' : `CASE WHEN ${primary} LIKE ? ESCAPE '\\' THEN 0 WHEN ${primary} LIKE ? ESCAPE '\\' THEN 1 ELSE 2 END, `;
  const order = `ORDER BY ${rank}${when} DESC, id`;
  return { where: where.join(' AND '), params, order, orderParams: q === '' ? [] : [escapeLike(q), `${escapeLike(q)}%`] };
}

const markFrom = (r: Row): Mark => ({
  id: str(r, 'id'),
  name: str(r, 'name'),
  kind: str(r, 'kind') as MarkKind,
  lat: num(r, 'lat'),
  lon: num(r, 'lon'),
  accuracyM: optNum(r, 'accuracy_m'),
  observedAt: optStr(r, 'observed_at'),
  source: str(r, 'source') as MarkSource,
  tags: str(r, 'tags'),
  notes: str(r, 'notes'),
  createdAt: str(r, 'created_at'),
});

const tripFrom = (r: Row): Trip => ({
  id: str(r, 'id'),
  name: str(r, 'name'),
  targetSpecies: str(r, 'target_species'),
  method: str(r, 'method'),
  notes: str(r, 'notes'),
  startedAt: str(r, 'started_at'),
  endedAt: optStr(r, 'ended_at'),
});

const catchFrom = (r: Row): Catch => {
  const lat = optNum(r, 'lat');
  const lon = optNum(r, 'lon');
  const positionAt = optStr(r, 'position_at');
  const kept = optNum(r, 'kept');
  const unit = optStr(r, 'length_unit');
  return {
    id: str(r, 'id'),
    tripId: optStr(r, 'trip_id'),
    capturedAt: str(r, 'captured_at'),
    position:
      lat === null || lon === null || positionAt === null
        ? null
        : { lat, lon, accuracyM: optNum(r, 'accuracy_m'), observedAt: positionAt },
    species: str(r, 'species'),
    count: num(r, 'count'),
    length: optNum(r, 'length'),
    lengthUnit: unit === 'in' || unit === 'cm' ? unit : null,
    kept: kept === null ? null : kept === 1,
    bait: str(r, 'bait'),
    technique: str(r, 'technique'),
    notes: str(r, 'notes'),
    tags: str(r, 'tags'),
  };
};

const revisionFrom = (r: Row): RouteRevision => ({
  id: str(r, 'id'),
  routeId: str(r, 'route_id'),
  revision: num(r, 'revision'),
  name: str(r, 'name'),
  points: parsePoints(str(r, 'points_json')),
  createdAt: str(r, 'created_at'),
});

export type Library = ReturnType<typeof createLibrary>;

/**
 * Local-first fishing library: routes (drafts + immutable revisions), marks, trips,
 * catches and tracks. Deletion is a tombstone so everything is recoverable.
 */
export function createLibrary(db: SqlDb, now: () => string = () => new Date().toISOString()) {
  const newId = (): string => str(db.get(`SELECT lower(hex(randomblob(16))) AS id`) ?? {}, 'id');
  const tombstone = (table: string, id: string, deleted: string | null) =>
    db.run(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ?`, [deleted, now(), id]);

  const insertRoute = (name: string): string => {
    const id = newId();
    const at = now();
    db.run(`INSERT INTO routes (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)`, [id, name, at, at]);
    return id;
  };

  // No transaction of its own: expo-sqlite cannot nest them, so callers wrap it.
  const insertRevision = (routeId: string, rawName: string, points: Points): RouteRevision => {
    const name = rawName.trim();
    if (name === '') throw new Error('A route needs a name.');
    const issues = validateRoute(points);
    if (issues.length > 0) throw new Error(issues.map(describeIssue).join(' '));
    const last = optNum(db.get(`SELECT MAX(revision) AS n FROM route_revisions WHERE route_id = ?`, [routeId]) ?? {}, 'n');
    const revision = (last ?? 0) + 1;
    const id = newId();
    const at = now();
    db.run(
      `INSERT INTO route_revisions (id, route_id, revision, name, points_json, point_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, routeId, revision, name, JSON.stringify(points), points.length, at],
    );
    db.run(`UPDATE routes SET name = ?, updated_at = ? WHERE id = ?`, [name, at, routeId]);
    db.run(`DELETE FROM route_drafts WHERE route_id = ?`, [routeId]);
    return { id, routeId, revision, name, points, createdAt: at };
  };

  const routes = {
    /** A new route starts as an empty draft; it has no revision until one is saved. */
    create(name: string): string {
      return db.transaction(() => {
        const id = insertRoute(name);
        db.run(`INSERT INTO route_drafts (route_id, name, points_json, updated_at) VALUES (?, ?, '[]', ?)`, [id, name, now()]);
        return id;
      });
    },
    /** `folder` undefined lists every folder; '' lists routes filed in no folder. */
    list(query = '', folder?: string): readonly RouteSummary[] {
      const q = like(query);
      return db
        .all(
          `SELECT r.id, r.name, r.folder, r.tags, r.updated_at, rv.revision, rv.point_count, d.points_json AS draft_json
           FROM routes r
           LEFT JOIN route_revisions rv ON rv.route_id = r.id
             AND rv.revision = (SELECT MAX(revision) FROM route_revisions WHERE route_id = r.id)
           LEFT JOIN route_drafts d ON d.route_id = r.id
           WHERE r.deleted_at IS NULL AND (r.name LIKE ? ESCAPE '\\' OR r.tags LIKE ? ESCAPE '\\' OR r.folder LIKE ? ESCAPE '\\')
             ${folder !== undefined ? 'AND r.folder = ?' : ''}
           ORDER BY r.updated_at DESC`,
          folder !== undefined ? [q, q, q, folder] : [q, q, q],
        )
        .map((r) => {
          const draft = optStr(r, 'draft_json');
          return {
            id: str(r, 'id'),
            name: str(r, 'name'),
            revision: optNum(r, 'revision'),
            pointCount: draft !== null ? parsePoints(draft).length : (optNum(r, 'point_count') ?? 0),
            hasDraft: draft !== null,
            folder: str(r, 'folder'),
            tags: str(r, 'tags'),
            updatedAt: str(r, 'updated_at'),
          };
        });
    },
    latest(routeId: string): RouteRevision | undefined {
      const r = db.get(`SELECT * FROM route_revisions WHERE route_id = ? ORDER BY revision DESC LIMIT 1`, [routeId]);
      return r === undefined ? undefined : revisionFrom(r);
    },
    /** latest saved revision of every live route, for the chart and GPX export */
    allLatest(): readonly RouteRevision[] {
      return db
        .all(
          `SELECT rv.* FROM route_revisions rv JOIN routes r ON r.id = rv.route_id
           WHERE r.deleted_at IS NULL
             AND rv.revision = (SELECT MAX(revision) FROM route_revisions WHERE route_id = rv.route_id)
           ORDER BY r.updated_at DESC`,
        )
        .map(revisionFrom);
    },
    revisionCount(routeId: string): number {
      return num(db.get(`SELECT COUNT(*) AS n FROM route_revisions WHERE route_id = ?`, [routeId]) ?? {}, 'n');
    },
    draft(routeId: string): { readonly name: string; readonly points: Points } | undefined {
      const r = db.get(`SELECT name, points_json FROM route_drafts WHERE route_id = ?`, [routeId]);
      return r === undefined ? undefined : { name: str(r, 'name'), points: parsePoints(str(r, 'points_json')) };
    },
    /**
     * Persist the working copy on every edit, so a crash never loses route work. A draft
     * identical to the latest revision is not unsaved work, so it is dropped instead.
     */
    saveDraft(routeId: string, name: string, points: Points): void {
      const json = JSON.stringify(points);
      const latest = db.get(`SELECT name, points_json FROM route_revisions WHERE route_id = ? ORDER BY revision DESC LIMIT 1`, [routeId]);
      if (latest !== undefined && str(latest, 'name') === name && str(latest, 'points_json') === json) {
        db.run(`DELETE FROM route_drafts WHERE route_id = ?`, [routeId]);
        return;
      }
      db.run(
        `INSERT INTO route_drafts (route_id, name, points_json, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(route_id) DO UPDATE SET name = excluded.name, points_json = excluded.points_json,
           updated_at = excluded.updated_at`,
        [routeId, name, json, now()],
      );
    },
    discardDraft(routeId: string): void {
      db.run(`DELETE FROM route_drafts WHERE route_id = ?`, [routeId]);
    },
    /** Saves an immutable revision and clears the draft; invalid routes stay drafts. */
    commit(routeId: string, name: string, points: Points): RouteRevision {
      return db.transaction(() => insertRevision(routeId, name, points));
    },
    name(routeId: string): string | undefined {
      const r = db.get(`SELECT name FROM routes WHERE id = ?`, [routeId]);
      return r === undefined ? undefined : str(r, 'name');
    },
    /** Folder and tags are route metadata, outside the immutable revisions. */
    organize(routeId: string, folder: string, tags: string): void {
      db.run(`UPDATE routes SET folder = ?, tags = ?, updated_at = ? WHERE id = ?`, [folder.trim(), tags.trim(), now(), routeId]);
    },
    folders(): readonly string[] {
      return db.all(`SELECT DISTINCT folder FROM routes WHERE deleted_at IS NULL AND folder <> '' ORDER BY folder`).map((r) => str(r, 'folder'));
    },
    /** A new route whose draft copies what the editor shows (unsaved draft, else latest revision). */
    duplicate(routeId: string): string {
      return db.transaction(() => {
        const src = db.get(`SELECT name, folder, tags FROM routes WHERE id = ?`, [routeId]);
        if (src === undefined) throw new Error('Route not found.');
        const shown = routes.draft(routeId) ?? routes.latest(routeId) ?? { name: str(src, 'name'), points: [] };
        const name = `${shown.name} copy`;
        const id = insertRoute(name);
        db.run(`UPDATE routes SET folder = ?, tags = ? WHERE id = ?`, [str(src, 'folder'), str(src, 'tags'), id]);
        const points = shown.points;
        db.run(`INSERT INTO route_drafts (route_id, name, points_json, updated_at) VALUES (?, ?, ?, ?)`, [id, name, JSON.stringify(points), now()]);
        return id;
      });
    },
    remove: (id: string) => tombstone('routes', id, now()),
    restore: (id: string) => tombstone('routes', id, null),
  };

  const marks = {
    add(input: {
      name: string;
      kind: MarkKind;
      source: MarkSource;
      position: LatLon;
      accuracyM?: number | null;
      observedAt?: string | null;
      tags?: string;
      notes?: string;
    }): string {
      const id = newId();
      const at = now();
      db.run(
        `INSERT INTO marks (id, name, kind, lat, lon, accuracy_m, observed_at, source, tags, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.name,
          input.kind,
          input.position.lat,
          input.position.lon,
          input.accuracyM ?? null,
          input.observedAt ?? null,
          input.source,
          input.tags ?? '',
          input.notes ?? '',
          at,
          at,
        ],
      );
      return id;
    },
    update(id: string, fields: Pick<Mark, 'name' | 'kind' | 'tags' | 'notes'>): void {
      db.run(`UPDATE marks SET name = ?, kind = ?, tags = ?, notes = ?, updated_at = ? WHERE id = ?`, [
        fields.name,
        fields.kind,
        fields.tags,
        fields.notes,
        now(),
        id,
      ]);
    },
    get(id: string): Mark | undefined {
      const r = db.get(`SELECT * FROM marks WHERE id = ? AND deleted_at IS NULL`, [id]);
      return r === undefined ? undefined : markFrom(r);
    },
    /** Filter times apply to when the mark was observed, else when it was saved. */
    list(query = '', filter: Omit<SearchFilter, 'query'> = {}): readonly Mark[] {
      const s = searchSql({ ...filter, query }, 'COALESCE(observed_at, created_at)', 'name', ['name', 'tags', 'notes', 'kind']);
      return db.all(`SELECT * FROM marks WHERE deleted_at IS NULL AND ${s.where} ${s.order}`, [...s.params, ...s.orderParams]).map(markFrom);
    },
    remove: (id: string) => tombstone('marks', id, now()),
    restore: (id: string) => tombstone('marks', id, null),
  };

  const trips = {
    /** Throws while another trip is active (enforced by a unique index, not by callers). */
    start(input: { name: string; targetSpecies?: string; method?: string }, at = now()): string {
      const id = newId();
      db.run(
        `INSERT INTO trips (id, name, target_species, method, started_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, input.name, input.targetSpecies ?? '', input.method ?? '', at, at, at],
      );
      return id;
    },
    active(): Trip | undefined {
      const r = db.get(`SELECT * FROM trips WHERE ended_at IS NULL`);
      return r === undefined ? undefined : tripFrom(r);
    },
    end(id: string, at = now()): void {
      db.run(`UPDATE trips SET ended_at = ?, updated_at = ? WHERE id = ? AND ended_at IS NULL`, [at, at, id]);
    },
    get(id: string): Trip | undefined {
      const r = db.get(`SELECT * FROM trips WHERE id = ? AND deleted_at IS NULL`, [id]);
      return r === undefined ? undefined : tripFrom(r);
    },
    list(query = ''): readonly Trip[] {
      const q = like(query);
      return db
        .all(
          `SELECT * FROM trips WHERE deleted_at IS NULL
             AND (name LIKE ? ESCAPE '\\' OR target_species LIKE ? ESCAPE '\\' OR method LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\')
           ORDER BY started_at DESC`,
          [q, q, q, q],
        )
        .map(tripFrom);
    },
    update(id: string, fields: Pick<Trip, 'name' | 'targetSpecies' | 'method' | 'notes'>): void {
      db.run(`UPDATE trips SET name = ?, target_species = ?, method = ?, notes = ?, updated_at = ? WHERE id = ?`, [
        fields.name,
        fields.targetSpecies,
        fields.method,
        fields.notes,
        now(),
        id,
      ]);
    },
    /** Only ended trips can be deleted (schema CHECK). */
    remove: (id: string) => tombstone('trips', id, now()),
    restore: (id: string) => tombstone('trips', id, null),
  };

  const catches = {
    /** One action: time and position are bound to the request and never rewritten. */
    record(input: { tripId: string | null; capturedAt?: string; fix: Fix | null }): string {
      const id = newId();
      const at = now();
      const f = input.fix;
      db.run(
        `INSERT INTO catches (id, trip_id, captured_at, lat, lon, accuracy_m, position_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, input.tripId, input.capturedAt ?? at, f?.lat ?? null, f?.lon ?? null, f?.accuracyM ?? null, f?.observedAt ?? null, at, at],
      );
      return id;
    },
    updateDetails(id: string, d: CatchDetails): void {
      const values: BindValue[] = [
        d.species,
        d.count,
        d.length,
        d.length === null ? null : d.lengthUnit,
        d.kept === null ? null : d.kept ? 1 : 0,
        d.bait,
        d.technique,
        d.notes,
        d.tags?.trim() ?? null,
        now(),
        id,
      ];
      db.run(
        `UPDATE catches SET species = ?, count = ?, length = ?, length_unit = ?, kept = ?, bait = ?, technique = ?,
           notes = ?, tags = COALESCE(?, tags), updated_at = ? WHERE id = ?`,
        values,
      );
    },
    get(id: string): Catch | undefined {
      const r = db.get(`SELECT * FROM catches WHERE id = ? AND deleted_at IS NULL`, [id]);
      return r === undefined ? undefined : catchFrom(r);
    },
    list(filter: SearchFilter & { tripId?: string } = {}): readonly Catch[] {
      const s = searchSql(filter, 'captured_at', 'species', ['species', 'bait', 'technique', 'notes', 'tags', 'captured_at']);
      const trip = filter.tripId !== undefined ? 'AND trip_id = ?' : '';
      const params = [...s.params, ...(filter.tripId !== undefined ? [filter.tripId] : []), ...s.orderParams];
      return db.all(`SELECT * FROM catches WHERE deleted_at IS NULL AND ${s.where} ${trip} ${s.order}`, params).map(catchFrom);
    },
    /** Also drops the catch's media rows (trigger); callers sweep the files. */
    remove: (id: string) => tombstone('catches', id, now()),
    restore: (id: string) => tombstone('catches', id, null),
    addMedia(m: Pick<CatchMedia, 'catchId' | 'file' | 'thumb' | 'takenAt'>): CatchMedia {
      const row = { ...m, id: newId(), addedAt: now() };
      db.run(`INSERT INTO catch_media (id, catch_id, file, thumb, taken_at, added_at) VALUES (?, ?, ?, ?, ?, ?)`, [
        row.id,
        m.catchId,
        m.file,
        m.thumb,
        m.takenAt,
        row.addedAt,
      ]);
      return row;
    },
    media(catchId: string): readonly CatchMedia[] {
      return db.all(`SELECT * FROM catch_media WHERE catch_id = ? ORDER BY added_at, id`, [catchId]).map((r) => ({
        id: str(r, 'id'),
        catchId: str(r, 'catch_id'),
        file: str(r, 'file'),
        thumb: optStr(r, 'thumb'),
        takenAt: optStr(r, 'taken_at'),
        addedAt: str(r, 'added_at'),
      }));
    },
    /** every file name an attachment row still references */
    mediaFiles(): readonly string[] {
      return db
        .all(`SELECT file AS name FROM catch_media UNION ALL SELECT thumb FROM catch_media WHERE thumb IS NOT NULL`)
        .map((r) => str(r, 'name'));
    },
  };

  const tracks = {
    append(tripId: string, p: TrackPoint): void {
      db.run(
        `INSERT INTO track_points (trip_id, t, lat, lon, accuracy_m, speed_mps, course_deg) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [tripId, p.t, p.lat, p.lon, p.accuracyM, p.speedMps, p.courseDeg],
      );
    },
    count(tripId: string): number {
      return num(db.get(`SELECT COUNT(*) AS n FROM track_points WHERE trip_id = ?`, [tripId]) ?? {}, 'n');
    },
    points(tripId: string): readonly TrackPoint[] {
      return db.all(`SELECT * FROM track_points WHERE trip_id = ? ORDER BY t`, [tripId]).map((r) => ({
        t: str(r, 't'),
        lat: num(r, 'lat'),
        lon: num(r, 'lon'),
        accuracyM: optNum(r, 'accuracy_m'),
        speedMps: optNum(r, 'speed_mps'),
        courseDeg: optNum(r, 'course_deg'),
      }));
    },
  };

  function deleted(): readonly DeletedItem[] {
    return db
      .all(
        `SELECT 'route' AS kind, id, name, deleted_at FROM routes WHERE deleted_at IS NOT NULL
         UNION ALL SELECT 'mark', id, name, deleted_at FROM marks WHERE deleted_at IS NOT NULL
         UNION ALL SELECT 'trip', id, name, deleted_at FROM trips WHERE deleted_at IS NOT NULL
         UNION ALL SELECT 'catch', id, CASE species WHEN '' THEN 'Catch ' || captured_at ELSE species END, deleted_at
           FROM catches WHERE deleted_at IS NOT NULL
         ORDER BY deleted_at DESC`,
      )
      .map((r) => ({ kind: str(r, 'kind') as DeletedKind, id: str(r, 'id'), name: str(r, 'name'), deletedAt: str(r, 'deleted_at') }));
  }

  function restore(item: Pick<DeletedItem, 'kind' | 'id'>): void {
    const table = { route: routes, mark: marks, trip: trips, catch: catches }[item.kind];
    table.restore(item.id);
  }

  /** All-or-nothing: imported waypoints become marks, routes get revision 1,
   * and complete, timestamped GPX tracks become ended trips. */
  function importGpx(plan: {
    readonly waypoints: readonly (LatLon & { readonly name: string; readonly notes: string })[];
    readonly routes: readonly { readonly name: string; readonly points: readonly (LatLon & { readonly name: string })[] }[];
    readonly tracks?: readonly { readonly name: string; readonly points: readonly (LatLon & { readonly t: string })[] }[];
  }): void {
    db.transaction(() => {
      for (const w of plan.waypoints) marks.add({ name: w.name, kind: 'spot', source: 'gpx', position: w, notes: w.notes });
      for (const r of plan.routes) {
        let points: Points = [];
        for (const p of r.points) points = [...points, newPoint(points, p, p.name)];
        insertRevision(insertRoute(r.name), r.name, points);
      }
      for (const track of plan.tracks ?? []) {
        if (track.points.length === 0) throw new Error('Cannot import an empty GPX track.');
        const id = newId();
        const at = now();
        db.run(
          `INSERT INTO trips (id, name, target_species, method, notes, started_at, ended_at, created_at, updated_at)
           VALUES (?, ?, '', 'Imported GPX track', 'Imported GPX track; no catches or effort metadata were imported.', ?, ?, ?, ?)`,
          [id, track.name, track.points[0]!.t, track.points[track.points.length - 1]!.t, at, at],
        );
        for (const p of track.points) {
          tracks.append(id, { ...p, accuracyM: null, speedMps: null, courseDeg: null });
        }
      }
    });
  }

  return { routes, marks, trips, catches, tracks, deleted, restore, importGpx };
}

/** Local calendar days typed as YYYY-MM-DD → a search time range, both days inclusive; blank = open. */
export function dayRange(from: string, to: string): Pick<SearchFilter, 'from' | 'until'> | 'invalid' {
  const day = (text: string, plus: number): string | null | 'invalid' => {
    if (text.trim() === '') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
    if (m === null) return 'invalid';
    const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
    const date = new Date(y, mo, d);
    if (date.getMonth() !== mo || date.getDate() !== d) return 'invalid';
    return new Date(y, mo, d + plus).toISOString();
  };
  const start = day(from, 0);
  const end = day(to, 1);
  if (start === 'invalid' || end === 'invalid' || (start !== null && end !== null && start >= end)) return 'invalid';
  return { ...(start === null ? {} : { from: start }), ...(end === null ? {} : { until: end }) };
}

export interface Effort {
  readonly durationMs: number;
  readonly catchCount: number;
  /** null below MIN_RATED_EFFORT_MS: a rate from a few minutes is noise, not effort */
  readonly perHour: number | null;
}

export const MIN_RATED_EFFORT_MS = 15 * 60_000;

/** Catch-per-effort for one trip; zero-catch time counts as effort. */
export function tripEffort(trip: Trip, catches: readonly Catch[], nowIso: string): Effort {
  const durationMs = Math.max(0, Date.parse(trip.endedAt ?? nowIso) - Date.parse(trip.startedAt));
  const catchCount = catches.reduce((sum, c) => sum + c.count, 0);
  return { durationMs, catchCount, perHour: durationMs < MIN_RATED_EFFORT_MS ? null : catchCount / (durationMs / 3_600_000) };
}

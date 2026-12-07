import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import { createLibrary } from '../src/db/library';
import { migrate } from '../src/db/migrations';
import { acceptedPlan, defaultAccepted, reviewImport, type ExistingLibrary } from '../src/garmin/merge';
import { GPX_MAX_TRACK_POINTS, parseGpx, toGpx, type GpxImport } from '../src/gpx';

/** Default review selection, with counts by verdict (the import screen's starting state). */
function planImport(parsed: GpxImport, existing: Partial<ExistingLibrary>) {
  const review = reviewImport(parsed, { marks: [], routes: [], tracks: [], ...existing });
  const dup = (kind: string) => review.items.filter((i) => i.kind === kind && i.verdict === 'duplicate').length;
  return { ...acceptedPlan(review, defaultAccepted(review)), duplicateWaypoints: dup('waypoint'), duplicateRoutes: dup('route'), duplicateTracks: dup('track') };
}

const route = {
  name: 'Reef & "Ledge" <run>',
  points: [
    { name: 'Start', lat: 41.5, lon: -70.6 },
    { name: "Mid's", lat: 41.5123456, lon: -70.5543219 },
    { name: 'End', lat: 41.55, lon: -70.5 },
  ],
};

describe('GPX export → import round trip', () => {
  it('preserves names, order and coordinates to 1e-7°, escaping XML specials', () => {
    const xml = toGpx({
      waypoints: [{ name: 'Rock <3', lat: -33.9, lon: 151.2, notes: 'kelp & sand' }],
      routes: [route],
      tracks: [{ name: 'T', points: [{ lat: 41, lon: -70, t: '2026-09-24T12:00:00.000Z' }] }],
    });
    expect(xml).toContain('Reef &amp; &quot;Ledge&quot; &lt;run&gt;');
    const back = parseGpx(xml);
    expect(back.waypoints).toEqual([{ name: 'Rock <3', lat: -33.9, lon: 151.2, notes: 'kelp & sand' }]);
    expect(back.routes).toEqual([route]);
    expect(back.tracks).toEqual([{ name: 'T', points: [{ lat: 41, lon: -70, t: '2026-09-24T12:00:00.000Z' }] }]);
  });
});

describe('GPX import of untrusted files', () => {
  it('reads a Garmin-style file with namespaces and reports the fields it drops', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxx="http://www.garmin.com/xmlschemas/GpxExtensions/v3" creator="Garmin">
  <wpt lat="41.25" lon="-70.125"><ele>0</ele><time>2026-09-01T10:00:00Z</time><name>007</name><sym>Fishing Area</sym>
    <extensions><gpxx:WaypointExtension><gpxx:Depth>12.1</gpxx:Depth></gpxx:WaypointExtension></extensions></wpt>
  <rte><name>Out</name><rtept lat="41" lon="-70"><name>A</name><desc>x</desc></rtept><rtept lat="41.1" lon="-70.1"/></rte>
</gpx>`;
    const r = parseGpx(xml);
    expect(r.waypoints).toEqual([{ name: '007', lat: 41.25, lon: -70.125, notes: '' }]);
    expect(r.routes).toEqual([{ name: 'Out', points: [{ name: 'A', lat: 41, lon: -70 }, { name: 'RP2', lat: 41.1, lon: -70.1 }] }]);
    expect(r.problems).toEqual(['Fields not kept: desc, ele, extensions, sym, time.']);
  });

  it('skips bad waypoints and whole routes rather than reshaping them', () => {
    const pts = (n: number) => Array.from({ length: n }, (_, i) => `<rtept lat="41" lon="${-70 + i / 1000}"/>`).join('');
    const xml = `<gpx>
      <wpt lat="95" lon="0"><name>Too far north</name></wpt>
      <wpt lon="0"><name>No lat</name></wpt>
      <wpt lat="1" lon="2"/>
      <rte><name>Long</name>${pts(101)}</rte>
      <rte><name>Broken</name><rtept lat="41" lon="-70"/><rtept lat="41" lon="abc"/></rte>
      <rte><name>Empty</name></rte>
      <rte><name>Max</name>${pts(100)}</rte>
    </gpx>`;
    const r = parseGpx(xml);
    expect(r.waypoints).toEqual([{ name: 'Waypoint 3', lat: 1, lon: 2, notes: '' }]);
    expect(r.routes.map((x) => [x.name, x.points.length])).toEqual([['Max', 100]]);
    expect(r.problems).toEqual([
      'Skipped waypoint "Too far north": invalid or missing coordinates.',
      'Skipped waypoint "No lat": invalid or missing coordinates.',
      'Skipped route "Long": 101 points exceeds the 100-point limit (not truncated).',
      'Skipped route "Broken": one or more points have invalid coordinates.',
      'Skipped route "Empty": no points.',
    ]);
  });

  it.each([
    ['entity expansion', '<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY a "aaaa">]><gpx><wpt lat="1" lon="1"><name>&a;</name></wpt></gpx>', /DOCTYPE/],
    ['malformed XML', '<gpx><wpt lat="1" lon="1"></gpx>', /Not valid XML/],
    ['not GPX', '<kml><Placemark/></kml>', /No <gpx>/],
    ['oversize', `<gpx>${' '.repeat(20 * 1024 * 1024)}</gpx>`, /20 MiB/],
  ])('rejects %s', (_, xml, message) => {
    expect(() => parseGpx(xml)).toThrow(message);
  });
});

describe('import plan and commit', () => {
  it('skips exact duplicates, imports the rest as marks and revision-1 routes in one transaction', () => {
    const dir = join(tmpdir(), `plotdeck-gpx-test-${process.pid}`);
    mkdirSync(dir, { recursive: true });
    const db = openBetterSqlite(join(dir, `gpx-${Math.random().toString(36).slice(2)}.db`));
    migrate(db);
    const lib = createLibrary(db);
    lib.marks.add({ name: 'Rock', kind: 'structure', source: 'entered', position: { lat: 41, lon: -70 } });

    const parsed = parseGpx(
      toGpx({
        waypoints: [
          { name: 'Rock', lat: 41, lon: -70, notes: '' },
          { name: 'Rock', lat: 41.001, lon: -70, notes: 'different spot, same name' },
        ],
        routes: [route],
        tracks: [],
      }),
    );
    const plan = planImport(parsed, { marks: lib.marks.list(), routes: [] });
    expect([plan.waypoints.length, plan.duplicateWaypoints, plan.routes.length]).toEqual([1, 1, 1]);
    lib.importGpx(plan);
    expect(lib.marks.list().map((m) => [m.name, m.source])).toEqual(
      expect.arrayContaining([
        ['Rock', 'entered'],
        ['Rock', 'gpx'],
      ]),
    );
    const saved = lib.routes.allLatest();
    expect(saved.map((r) => [r.name, r.revision, r.points.map((p) => p.name)])).toEqual([[route.name, 1, ['Start', "Mid's", 'End']]]);

    // Re-importing the same file now finds everything already present.
    const again = planImport(parsed, { marks: lib.marks.list(), routes: saved });
    expect([again.waypoints.length, again.duplicateWaypoints, again.routes.length, again.duplicateRoutes]).toEqual([0, 2, 0, 1]);

    // A route that fails validation aborts the whole import: nothing half-written.
    const before = lib.marks.list().length;
    expect(() =>
      lib.importGpx({
        waypoints: [{ name: 'New', lat: 1, lon: 1, notes: '' }],
        routes: [{ name: 'Dup points', points: [{ name: 'A', lat: 1, lon: 1 }, { name: 'B', lat: 1, lon: 1 }] }],
      }),
    ).toThrow(/zero-length/);
    expect(lib.marks.list().length).toBe(before);
    db.close();
  });
});

describe('GPX track import', () => {
  it('imports one time-ordered segment as a finished trip, without disturbing an active trip', () => {
    const dir = join(tmpdir(), `plotdeck-track-test-${process.pid}`);
    mkdirSync(dir, { recursive: true });
    const db = openBetterSqlite(join(dir, `track-${Math.random().toString(36).slice(2)}.db`));
    migrate(db);
    const lib = createLibrary(db);
    const activeId = lib.trips.start({ name: 'Fishing now' });
    const xml = toGpx({
      waypoints: [], routes: [],
      tracks: [{ name: 'Garmin track', points: [
        { lat: 41, lon: -70, t: '2026-09-25T10:00:00Z' },
        { lat: 41.1, lon: -70.1, t: '2026-09-25T10:05:00Z' },
      ] }],
    });
    const parsed = parseGpx(xml);
    const plan = planImport(parsed, { marks: [], routes: [], tracks: [] });
    expect(plan.tracks).toHaveLength(1);
    lib.importGpx(plan);
    expect(lib.trips.active()?.id).toBe(activeId);
    const imported = lib.trips.list().find((t) => t.name === 'Garmin track')!;
    expect(imported.method).toBe('Imported GPX track');
    expect(imported.endedAt).toBe('2026-09-25T10:05:00.000Z');
    expect(lib.tracks.points(imported.id).map((p) => [p.lat, p.lon, p.t])).toEqual([
      [41, -70, '2026-09-25T10:00:00.000Z'],
      [41.1, -70.1, '2026-09-25T10:05:00.000Z'],
    ]);
    const again = planImport(parsed, { marks: [], routes: [], tracks: [{ name: imported.name, points: lib.tracks.points(imported.id) }] });
    expect([again.tracks.length, again.duplicateTracks]).toEqual([0, 1]);
    const markCount = lib.marks.list().length;
    expect(() => lib.importGpx({
      waypoints: [{ name: 'Must roll back', lat: 1, lon: 2, notes: '' }], routes: [],
      tracks: [{ name: 'Broken track', points: [{ lat: 99, lon: 2, t: '2026-09-25T10:00:00.000Z' }] }],
    })).toThrow();
    expect(lib.marks.list()).toHaveLength(markCount);
    db.close();
  });

  it('rejects multi-segment, out-of-order, missing-time and malformed tracks whole', () => {
    const parsed = parseGpx(`<gpx>
      <trk><name>Split</name><trkseg><trkpt lat="1" lon="2"><time>2026-01-01T00:00:00Z</time></trkpt></trkseg><trkseg><trkpt lat="2" lon="3"><time>2026-01-01T00:01:00Z</time></trkpt></trkseg></trk>
      <trk><name>Reverse</name><trkseg><trkpt lat="1" lon="2"><time>2026-01-02T00:00:00Z</time></trkpt><trkpt lat="2" lon="3"><time>2026-01-01T00:00:00Z</time></trkpt></trkseg></trk>
      <trk><name>No time</name><trkseg><trkpt lat="1" lon="2"/></trkseg></trk>
      <trk><name>Bad fix</name><trkseg><trkpt lat="100" lon="2"><time>2026-01-01T00:00:00Z</time></trkpt></trkseg></trk>
    </gpx>`);
    expect(parsed.tracks).toHaveLength(0);
    expect(parsed.problems).toEqual([
      'Skipped track "Split": 2 segments; only one continuous segment is supported.',
      'Skipped track "Reverse": point times are out of order.',
      'Skipped track "No time": one or more points have invalid coordinates or missing/invalid time.',
      'Skipped track "Bad fix": one or more points have invalid coordinates or missing/invalid time.',
    ]);
  });

  it('rejects an over-limit track whole rather than truncating it', () => {
    const point = '<trkpt lat="1" lon="2"><time>2026-01-01T00:00:00Z</time></trkpt>';
    const parsed = parseGpx(`<gpx><trk><name>Too long</name><trkseg>${point.repeat(GPX_MAX_TRACK_POINTS + 1)}</trkseg></trk></gpx>`);
    expect(parsed.tracks).toHaveLength(0);
    expect(parsed.problems).toContain(`Skipped track "Too long": ${GPX_MAX_TRACK_POINTS + 1} points; supported range is 1–${GPX_MAX_TRACK_POINTS}.`);
  }, 60_000); // builds and parses a 10k+ point document: ~3 s alone, 9-18 s on the loaded self-hosted runner (2026-11-25)
});

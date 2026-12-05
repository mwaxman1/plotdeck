import { readFileSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { createLibrary } from '../src/db/library';
import { migrate, MIGRATIONS } from '../src/db/migrations';
import {
  GPX_ACTION,
  GPX_AUDIENCE,
  GPX_PRECISION,
  garminItemData,
  garminSharePreview,
  gpxShareContent,
  libraryCompletion,
  libraryGpxData,
  libraryGpxFilename,
  type GpxData,
} from '../src/exportPreview';
import { prepareGarminExport, type GarminExportItem } from '../src/garmin/exchange';
import { parseGpx, toGpx } from '../src/gpx';
import { formatLatLon } from '../src/geo';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

const dir = join(tmpdir(), `plotdeck-export-preview-${process.pid}`);
mkdirSync(dir, { recursive: true });
const open: SqlDb[] = [];
afterEach(() => {
  while (open.length > 0) open.pop()?.close();
});

const wp = (name: string, notes = '') => ({ name, lat: 35.9 + name.length / 1000, lon: -75.6, notes });
const route = (name: string, n: number) => ({ name, points: Array.from({ length: n }, (_, i) => ({ name: `RP${i + 1}`, lat: 35.9 + i / 100, lon: -75.6 })) });
const track = (name: string, n: number) => ({
  name,
  points: Array.from({ length: n }, (_, i) => ({ lat: 35.9 + i / 1000, lon: -75.6, t: new Date(Date.UTC(2026, 10, 25, 10, 0, i)).toISOString() })),
});

/** Every element name the GPX file really contains, read from the XML text itself. */
function elementsIn(xml: string): Set<string> {
  return new Set([...xml.matchAll(/<([A-Za-z]+)[\s>/]/g)].map((m) => m[1]!));
}
/** The label a preview must carry for each GPX element that holds user data. */
const FIELD_FOR_ELEMENT: Record<string, RegExp> = {
  wpt: /^Waypoints?$|^Waypoint (name|position)$/,
  desc: /^Waypoint notes?$/,
  rte: /^Routes?$|^Route name$/,
  rtept: /^Routes?$|^Route points$/,
  trk: /^Tracks?$|^Track name$/,
  trkpt: /^Tracks?$|^Track points$/,
  time: /^Tracks?$|^Track times$/,
};
const STRUCTURE = new Set(['xml', 'gpx', 'name', 'trkseg']);

const cases: readonly { readonly label: string; readonly data: GpxData }[] = [
  { label: 'one waypoint with a note', data: { waypoints: [wp('Ledge', 'bass at dawn')], routes: [], tracks: [] } },
  { label: 'one waypoint without a note', data: { waypoints: [wp('Ledge')], routes: [], tracks: [] } },
  { label: 'one route', data: { waypoints: [], routes: [route('Inlet run', 4)], tracks: [] } },
  { label: 'one track', data: { waypoints: [], routes: [], tracks: [track('Morning', 7)] } },
  { label: 'many waypoints, one noted', data: { waypoints: [wp('A', 'x'), wp('BB'), wp('CCC')], routes: [], tracks: [] } },
  { label: 'everything', data: { waypoints: [wp('A', 'n'), wp('B', 'm')], routes: [route('R1', 3), route('R2', 5)], tracks: [track('T1', 4), track('T2', 6)] } },
  { label: 'nothing', data: { waypoints: [], routes: [], tracks: [] } },
];

describe('GPX share preview agrees with the real GPX output', () => {
  for (const { label, data } of cases) {
    it(`${label}: lists a field exactly when the file contains it`, () => {
      const xml = toGpx(data);
      const content = gpxShareContent(data);
      const labels = content.leaving.map((r) => r.label);
      const elements = elementsIn(xml);
      // no preview row without its element in the file
      for (const l of labels) {
        const backing = Object.entries(FIELD_FOR_ELEMENT).filter(([, re]) => re.test(l)).map(([el]) => el);
        expect(backing.length, `row ${l} has a backing element`).toBeGreaterThan(0);
        expect(backing.some((el) => elements.has(el)), `row ${l} is in the file`).toBe(true);
      }
      // no element in the file without a preview row, and nothing the preview does not know of
      for (const el of elements) {
        if (STRUCTURE.has(el)) continue;
        const re = FIELD_FOR_ELEMENT[el];
        expect(re, `element <${el}> is known to the preview`).toBeDefined();
        expect(labels.some((l) => re!.test(l)), `element <${el}> is listed`).toBe(true);
      }
      expect(content.precision).toBe(GPX_PRECISION);
      expect(content.audience).toBe(GPX_AUDIENCE);
      expect(content.action).toBe(GPX_ACTION);
    });

    it(`${label}: counts equal what a parse of the file finds`, () => {
      const parsed = parseGpx(toGpx(data));
      expect(parsed.problems).toEqual([]);
      const text = gpxShareContent(data).leaving.map((r) => `${r.label}: ${r.value}`).join('\n');
      if (parsed.waypoints.length > 1) expect(text).toContain(`${parsed.waypoints.length} waypoints`);
      const noted = parsed.waypoints.filter((w) => w.notes !== '').length;
      if (parsed.waypoints.length > 1 && noted > 0) expect(text).toContain(`Waypoint notes: ${noted} of ${parsed.waypoints.length}`);
      if (parsed.routes.length > 1) {
        expect(text).toContain(`${parsed.routes.length} routes, ${parsed.routes.reduce((n, r) => n + r.points.length, 0)} named points in all`);
      }
      if (parsed.routes.length === 1) expect(text).toContain(`${parsed.routes[0]!.points.length} named points`);
      if (parsed.tracks.length > 1) expect(text).toContain(`${parsed.tracks.length} tracks, ${parsed.tracks.reduce((n, t) => n + t.points.length, 0)} points in all`);
      if (parsed.tracks.length === 1) {
        const t = parsed.tracks[0]!;
        expect(text).toContain(`Track points: ${t.points.length} points`);
        expect(text).toContain(`${t.points[0]!.t} to ${t.points[t.points.length - 1]!.t}`);
      }
    });
  }

  it('a single waypoint shows its exact name, formatted position and note as the file holds them', () => {
    const w = wp('Ledge', 'bass at dawn');
    const rows = Object.fromEntries(gpxShareContent({ waypoints: [w], routes: [], tracks: [] }).leaving.map((r) => [r.label, r.value]));
    const parsed = parseGpx(toGpx({ waypoints: [w], routes: [], tracks: [] })).waypoints[0]!;
    expect(rows['Waypoint name']).toBe(parsed.name);
    expect(rows['Waypoint position']).toBe(formatLatLon(parsed));
    expect(rows['Waypoint note']).toBe(parsed.notes);
  });

  it('an empty note is not listed, because the file has no <desc> then', () => {
    const data = { waypoints: [wp('Ledge')], routes: [], tracks: [] };
    expect(toGpx(data)).not.toContain('<desc>');
    expect(gpxShareContent(data).leaving.map((r) => r.label)).not.toContain('Waypoint note');
  });

  it('withheld fields are never in the file and always include photos and catch details', () => {
    const data = cases[5]!.data;
    const xml = toGpx(data);
    for (const tag of ['extensions', 'sym', 'type', 'cmt', 'ele', 'src', 'link', 'metadata']) expect(elementsIn(xml).has(tag)).toBe(false);
    const withheld = gpxShareContent(data).withheld.join(' | ');
    expect(withheld).toContain('Photos');
    expect(withheld).toContain('Catch details');
    expect(withheld).toContain('Mark type, tags, accuracy and capture source');
    expect(withheld).toContain('Unsaved route drafts');
    expect(withheld).toContain('Trip notes');
  });

  it('names the file only when it has one', () => {
    expect(gpxShareContent(cases[0]!.data).leaving.some((r) => r.label === 'File name')).toBe(false);
    expect(gpxShareContent(cases[0]!.data, 'x.gpx').leaving[0]).toEqual({ label: 'File name', value: 'x.gpx' });
  });
});

describe('single-item exports (Mark, Route, Trip)', () => {
  const items: readonly GarminExportItem[] = [
    { kind: 'waypoint', value: wp('Ledge', 'bass') },
    { kind: 'route', value: route('Inlet run', 4), revision: 3 },
    { kind: 'track', value: track('Morning', 5) },
  ];
  for (const item of items) {
    it(`${item.kind}: the preview is built from the same data and file name the export writes`, () => {
      const bundle = prepareGarminExport(item);
      const content = garminSharePreview(item);
      expect(content.leaving[0]).toEqual({ label: 'File name', value: bundle.filename });
      expect(content).toEqual(gpxShareContent(garminItemData(item), bundle.filename));
      // the file the bundle writes holds exactly the data the preview describes
      expect(bundle.xml).toBe(toGpx(garminItemData(item)));
    });
  }
  it('throws what the export would throw, before any sheet could open', () => {
    expect(() => garminSharePreview({ kind: 'waypoint', value: wp('  ') })).toThrow('Save a name before exporting.');
    expect(() => garminSharePreview({ kind: 'track', value: { name: 'Empty', points: [] } })).toThrow('no valid positions');
  });
});

describe('Library export against real SQLite', () => {
  it('previews exactly the marks, latest route revisions and tracked trips the file holds', () => {
    const db = openBetterSqlite(join(dir, `lib-${Math.random().toString(36).slice(2)}.db`));
    migrate(db, MIGRATIONS);
    open.push(db);
    const lib = createLibrary(db);
    lib.marks.add({ name: 'Ledge', kind: 'spot', source: 'entered', position: { lat: 35.9, lon: -75.6 }, notes: 'bass' });
    lib.marks.add({ name: 'Hump', kind: 'structure', source: 'entered', position: { lat: 35.8, lon: -75.5 } });
    const r = lib.routes.create('Run');
    lib.routes.commit(r, 'Run', route('Run', 3).points.map((p, i) => ({ ...p, id: `p${i}` })));
    const draftOnly = lib.routes.create('Draft only');
    lib.routes.saveDraft(draftOnly, 'Draft only', route('x', 2).points.map((p, i) => ({ ...p, id: `d${i}` })));
    const withTrack = lib.trips.start({ name: 'Morning' }, '2026-11-25T10:00:00.000Z');
    lib.tracks.append(withTrack, { t: '2026-11-25T10:00:01.000Z', lat: 35.9, lon: -75.6, accuracyM: 4, speedMps: 2, courseDeg: 90 });
    lib.tracks.append(withTrack, { t: '2026-11-25T10:00:02.000Z', lat: 35.9001, lon: -75.6, accuracyM: 4, speedMps: 2, courseDeg: 90 });
    lib.trips.end(withTrack, '2026-11-25T10:30:00.000Z');
    lib.trips.start({ name: 'No track' }, '2026-11-25T11:00:00.000Z');

    const data = libraryGpxData(lib);
    const xml = toGpx(data);
    const parsed = parseGpx(xml);
    expect([parsed.waypoints.length, parsed.routes.length, parsed.tracks.length]).toEqual([2, 1, 1]);
    const text = gpxShareContent(data, libraryGpxFilename(new Date('2026-11-25T12:00:00Z'))).leaving.map((x) => `${x.label}: ${x.value}`).join('\n');
    expect(text).toContain('File name: plotdeck-2026-11-25.gpx');
    expect(text).toContain('Waypoints: 2 waypoints');
    expect(text).toContain('Waypoint notes: 1 of 2');
    expect(text).toContain('Route name: Run');
    expect(text).toContain('Track points: 2 points');
    expect(text).not.toContain('Draft only');
    expect(text).not.toContain('No track');
    expect(libraryCompletion('f.gpx', data)).toContain('2 mark(s) as waypoints, 1 route(s) at their latest saved revision and 1 track(s)');
  });
});

describe('every share call sits inside a SharePreview confirm', () => {
  const files = ['../app/(tabs)/library.tsx', '../app/trip/[id].tsx', '../app/mark/[id].tsx', '../app/route/[id].tsx', '../app/import.tsx', '../app/catch/[id].tsx'];
  const CALL = /\b(shareGarminGpx|shareLibraryGpx|Sharing\.shareAsync)\(/g;
  const expected: Record<string, number> = { '../app/(tabs)/library.tsx': 1, '../app/trip/[id].tsx': 1, '../app/mark/[id].tsx': 1, '../app/route/[id].tsx': 1, '../app/import.tsx': 0, '../app/catch/[id].tsx': 0 };

  for (const f of files) {
    it(`${f}: ${expected[f]} share call(s), each in an onConfirm`, () => {
      const src = read(f);
      const calls = [...src.matchAll(CALL)].filter((m) => !/^import /m.test(src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index))));
      expect(calls.length).toBe(expected[f]);
      expect((src.match(/<SharePreview/g) ?? []).length).toBe(expected[f]);
      for (const m of calls) {
        const before = src.slice(0, m.index);
        const start = before.lastIndexOf('<SharePreview');
        expect(start, 'a SharePreview opens before the call').toBeGreaterThan(-1);
        const between = before.slice(start);
        expect(between).toContain('onConfirm=');
        expect(between).not.toContain('/>'); // still inside the same element
        expect(between.lastIndexOf('onConfirm=')).toBeGreaterThan(between.lastIndexOf('onCancel='));
      }
      // no raw Sharing import outside the audited helpers
      expect(src).not.toMatch(/from 'expo-sharing'/);
    });
  }

  it('the preview is built from the data the confirm shares, and completion says only GPX file created', () => {
    for (const f of files.slice(0, 4)) {
      const src = read(f);
      expect(src).toContain("'GPX file created'");
      expect(src).not.toMatch(/Alert\.alert\('(GPX )?(sent|shared)/i);
    }
  });

  it('the Catch screen stays share-free (decision D18 B)', () => {
    expect(read('../app/catch/[id].tsx')).not.toMatch(/Sharing|expo-sharing|SharePreview|shareGarminGpx|shareLibraryGpx/);
  });
});

import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import { createLibrary } from '../src/db/library';
import { migrate } from '../src/db/migrations';
import {
  acceptedPlan,
  acknowledgeBackup,
  clearBackupAck,
  currentBackupAck,
  defaultAccepted,
  DUPLICATE_TOLERANCE_M,
  PLOTTER_BACKUP_CHECKLIST,
  reviewImport,
  reviewRoundTripImport,
  type ExistingLibrary,
} from '../src/garmin/merge';
import { compareGarminRoundTrip } from '../src/garmin/roundTrip';
import { inverse } from '../src/geo';
import { GPX_MAX_BYTES, parseGpx, toGpx, type GpxImport } from '../src/gpx';
import { MALFORMED, PLOTTER_EXPORT } from './fixtures/garmin/d1-gpx';

const EMPTY: ExistingLibrary = { marks: [], routes: [], tracks: [] };
const ALL_STEPS = PLOTTER_BACKUP_CHECKLIST.map((s) => s.id);
const parsed = (waypoints: GpxImport['waypoints'], routes: GpxImport['routes'] = [], tracks: GpxImport['tracks'] = []): GpxImport => ({
  waypoints, routes, tracks, problems: [], fieldLoss: [],
});
const wp = (name: string, lat: number, lon = -30.5) => ({ name, lat, lon, notes: '' });
// 1e-5° of latitude ≈ 1.106 m near the equator.
const INSIDE = 1.8e-5;
const OUTSIDE = 1.82e-5;

beforeEach(() => clearBackupAck());

describe('plotter backup acknowledgment gate', () => {
  it('refuses to record an acknowledgment unless every checklist step is confirmed', () => {
    expect(() => acknowledgeBackup(ALL_STEPS.slice(1))).toThrow('checklist incomplete');
    expect(currentBackupAck()).toBeNull();
  });

  it('refuses a round-trip import without the acknowledgment', () => {
    expect(() => reviewRoundTripImport(PLOTTER_EXPORT, EMPTY, currentBackupAck())).toThrow('backup checklist');
  });

  it('refuses a round-trip import with an acknowledgment missing a step', () => {
    expect(() => reviewRoundTripImport(PLOTTER_EXPORT, EMPTY, { at: '2026-09-28T12:00:00Z', steps: ['card', 'save-all', 'verified'] })).toThrow('backup checklist');
  });

  it('allows the round-trip review once the checklist is acknowledged for this session', () => {
    const ack = acknowledgeBackup(ALL_STEPS, '2026-09-28T12:00:00Z');
    expect(currentBackupAck()).toEqual(ack);
    expect(reviewRoundTripImport(PLOTTER_EXPORT, EMPTY, ack).items.map((i) => i.verdict)).toEqual(['new', 'new', 'new']);
  });

  it('still rejects malformed and oversized files after acknowledgment', () => {
    const ack = acknowledgeBackup(ALL_STEPS);
    expect(() => reviewRoundTripImport(MALFORMED, EMPTY, ack)).toThrow('Not valid XML');
    expect(() => reviewRoundTripImport(`<gpx>${' '.repeat(GPX_MAX_BYTES)}</gpx>`, EMPTY, ack)).toThrow('20 MiB');
  });
});

describe('reviewed merge import', () => {
  it('uses a stated 2 m tolerance', () => {
    expect(DUPLICATE_TOLERANCE_M).toBe(2);
    expect(reviewImport(parsed([]), EMPTY).toleranceM).toBe(2);
  });

  it('treats a same-name waypoint just inside the tolerance as a duplicate', () => {
    const saved = wp('PD-TEST-A', 0.5);
    const incoming = wp('PD-TEST-A', 0.5 + INSIDE);
    expect(inverse(saved, incoming).distanceM).toBeLessThan(2);
    const [item] = reviewImport(parsed([incoming]), { ...EMPTY, marks: [saved] }).items;
    expect(item!.verdict).toBe('duplicate');
    expect(item!.acceptByDefault).toBe(false);
    expect(item!.detail).toContain('2 m');
  });

  it('treats a same-name waypoint just outside the tolerance as a coordinate mismatch', () => {
    const saved = wp('PD-TEST-A', 0.5);
    const incoming = wp('PD-TEST-A', 0.5 + OUTSIDE);
    expect(inverse(saved, incoming).distanceM).toBeGreaterThan(2);
    const [item] = reviewImport(parsed([incoming]), { ...EMPTY, marks: [saved] }).items;
    expect(item!.verdict).toBe('coordinate-mismatch');
    expect(item!.detail).toContain('2.0 m apart');
  });

  it('flags a truncated name at the same position as renamed, not new', () => {
    const [item] = reviewImport(parsed([wp('PD-TEST-WAYP', 0.5)]), { ...EMPTY, marks: [wp('PD-TEST-WAYPOINT', 0.5)] }).items;
    expect(item!.verdict).toBe('renamed');
    expect(item!.detail).toContain('looks truncated');
    expect(item!.acceptByDefault).toBe(false);
  });

  it('flags a different name at the same position as renamed', () => {
    const [item] = reviewImport(parsed([wp('Other', 0.5)]), { ...EMPTY, marks: [wp('PD-TEST-A', 0.5)] }).items;
    expect(item!.verdict).toBe('renamed');
    expect(item!.detail).toContain('name differs');
  });

  it('flags a repeat of an earlier item in the same file as a duplicate', () => {
    const items = reviewImport(parsed([wp('Twice', 0.5), wp('Twice', 0.5)]), EMPTY).items;
    expect(items.map((i) => i.verdict)).toEqual(['new', 'duplicate']);
    expect(items[1]!.detail).toContain('earlier waypoint in this file');
  });

  it('compares routes point by point and tracks by position and time', () => {
    const route = { name: 'R', points: [{ name: 'A', lat: 0.5, lon: -30.5 }, { name: 'B', lat: 0.6, lon: -30.6 }] };
    const moved = { ...route, points: [route.points[0]!, { name: 'B', lat: 0.61, lon: -30.6 }] };
    const track = { name: 'T', points: [{ lat: 0.5, lon: -30.5, t: '2026-09-28T10:00:00.000Z' }] };
    const retimed = { ...track, points: [{ ...track.points[0]!, t: '2026-09-28T10:00:01.000Z' }] };
    const items = reviewImport(parsed([], [route, moved], [track, retimed]), { ...EMPTY, routes: [route], tracks: [track] }).items;
    expect(items.map((i) => [i.kind, i.verdict])).toEqual([
      ['route', 'duplicate'],
      ['route', 'coordinate-mismatch'],
      ['track', 'duplicate'],
      ['track', 'coordinate-mismatch'],
    ]);
    expect(items[3]!.detail).toContain('timestamps differ');
  });

  it('imports only accepted items and never changes saved items', () => {
    const dir = join(tmpdir(), `plotdeck-d1-${process.pid}`);
    mkdirSync(dir, { recursive: true });
    const db = openBetterSqlite(join(dir, `d1-${Math.random().toString(36).slice(2)}.db`));
    migrate(db);
    const lib = createLibrary(db);
    lib.marks.add({ name: 'PD-TEST-A', kind: 'spot', source: 'entered', position: { lat: 0.5, lon: -30.5 } });
    const review = reviewImport(parsed([wp('PD-TEST-A', 0.5), wp('PD-TEST-A', 0.6), wp('PD-TEST-NEW', 0.7)]), { ...EMPTY, marks: lib.marks.list() });
    expect(review.items.map((i) => i.verdict)).toEqual(['duplicate', 'coordinate-mismatch', 'new']);
    const accepted = defaultAccepted(review);
    accepted.delete('waypoint-1'); // the owner rejects the mismatch
    lib.importGpx(acceptedPlan(review, accepted));
    const marks = lib.marks.list().map((m) => [m.name, m.source, m.lat]).sort();
    expect(marks).toEqual([
      ['PD-TEST-A', 'entered', 0.5],
      ['PD-TEST-NEW', 'gpx', 0.7],
    ]);
    db.close();
  });
});

describe('field-loss enumeration', () => {
  const loss = parseGpx(PLOTTER_EXPORT).fieldLoss;
  const has = (item: string, field: string, value: string) => expect(loss).toContainEqual({ item, field, value });

  it('names every dropped waypoint field by source path, including nested depth', () => {
    has('Waypoint "PD-TEST-WAYP"', 'wpt.ele', '-3.2');
    has('Waypoint "PD-TEST-WAYP"', 'wpt.time', '2026-09-28T11:00:00Z');
    has('Waypoint "PD-TEST-WAYP"', 'wpt.cmt', 'kept on plotter');
    has('Waypoint "PD-TEST-WAYP"', 'wpt.sym', 'Fishing Area');
    has('Waypoint "PD-TEST-WAYP"', 'wpt.extensions.WaypointExtension.Depth', '12.1');
  });

  it('names dropped route, route point, track point and file-level fields', () => {
    has('Route "PD-TEST-ROUTE"', 'rte.desc', 'plotter note');
    has('Route "PD-TEST-ROUTE" point 1', 'rtept.sym', 'Waypoint');
    has('Track "PD-TEST-TRACK" point 1', 'trkpt.ele', '0');
    has('File', 'gpx.metadata.time', '2026-09-28T12:00:00Z');
    expect(loss).toHaveLength(9);
  });

  it('keeps the one-line summary in problems', () => {
    expect(parseGpx(PLOTTER_EXPORT).problems).toEqual(['Fields not kept: cmt, desc, ele, extensions, metadata, sym, time.']);
  });

  it('reports nothing for a PlotDeck export', () => {
    expect(parseGpx(toGpx({ waypoints: [{ ...wp('A', 0.5), notes: 'n' }], routes: [], tracks: [] })).fieldLoss).toEqual([]);
  });
});

describe('round-trip comparator verdicts', () => {
  const a = wp('PD-TEST-A', 0.5);
  const b = wp('PD-TEST-B', 0.6);
  const c = wp('PD-TEST-C', 0.7);
  const file = (waypoints: GpxImport['waypoints'], routes: GpxImport['routes'] = []) => toGpx({ waypoints, routes, tracks: [] });

  it('marks every item identical for an unchanged file', () => {
    const result = compareGarminRoundTrip(file([a, b]), file([a, b]));
    expect(result.items.map((i) => i.verdict)).toEqual(['identical', 'identical']);
    expect(result.summary).toMatch(/^2 identical, 0 changed, 0 missing, 0 extra\. File comparison only/);
    expect(result.filesEquivalent).toBe(true);
  });

  it('reports a waypoint reorder without re-sorting it', () => {
    const result = compareGarminRoundTrip(file([a, b, c]), file([b, a, c]));
    expect(result.filesEquivalent).toBe(false);
    expect(result.orderChanges).toEqual(['Waypoint order changed: exported “PD-TEST-A”, “PD-TEST-B”, “PD-TEST-C”; returned “PD-TEST-B”, “PD-TEST-A”, “PD-TEST-C”.']);
    expect(result.items.map((i) => [i.returnedName, i.verdict])).toEqual([['PD-TEST-A', 'changed'], ['PD-TEST-B', 'changed'], ['PD-TEST-C', 'identical']]);
    expect(result.items[0]!.details).toEqual(['Listed 2 of 3 in the returned file (exported 1).']);
    expect(result.summary).toContain('order differs (reported, not corrected)');
  });

  it('does not flag later items as reordered when one is missing', () => {
    const result = compareGarminRoundTrip(file([a, b, c]), file([a, c]));
    expect(result.orderChanges).toEqual([]);
    expect(result.items.map((i) => i.verdict)).toEqual(['identical', 'missing', 'identical']);
  });

  it('does not flag matched items as reordered when an extra item comes first', () => {
    const result = compareGarminRoundTrip(file([a, b]), file([c, a, b]));
    expect(result.orderChanges).toEqual([]);
    expect(result.items.map((i) => i.verdict)).toEqual(['identical', 'identical', 'extra']);
  });

  it('matches truncated and renamed waypoints and says which', () => {
    const result = compareGarminRoundTrip(file([wp('PD-TEST-WAYPOINT', 0.5), b]), file([wp('PD-TEST-WAYP', 0.5), wp('Renamed', 0.6)]));
    expect(result.items.map((i) => i.details)).toEqual([
      ['Name truncated from “PD-TEST-WAYPOINT” to “PD-TEST-WAYP”.'],
      ['Name changed from “PD-TEST-B” to “Renamed”.'],
    ]);
  });

  it('reports missing and extra items', () => {
    const result = compareGarminRoundTrip(file([a]), file([c]));
    expect(result.items.map((i) => [i.exportedName, i.returnedName, i.verdict])).toEqual([['PD-TEST-A', null, 'missing'], [null, 'PD-TEST-C', 'extra']]);
  });

  it('reports a moved waypoint with its distance', () => {
    const result = compareGarminRoundTrip(file([a]), file([wp('PD-TEST-A', 0.5 + OUTSIDE)]));
    expect(result.items[0]!.details).toEqual(['Point 1 moved 2.0 m.']);
  });

  it('reports route point reordering with the returned order', () => {
    const route = { name: 'R', points: [{ name: 'A', lat: 0.5, lon: -30.5 }, { name: 'B', lat: 0.6, lon: -30.6 }, { name: 'C', lat: 0.7, lon: -30.7 }] };
    const back = { ...route, points: [route.points[1]!, route.points[0]!, route.points[2]!] };
    expect(compareGarminRoundTrip(file([], [route]), file([], [back])).items[0]!.details).toEqual([
      'Point order changed: exported points appear as 2, 1, 3 in the returned file.',
    ]);
  });

  it('reports a dropped description as metadata loss', () => {
    const result = compareGarminRoundTrip(file([{ ...a, notes: 'ledge' }]), file([a]));
    expect(result.items[0]!.details).toEqual(['Description dropped.']);
  });

  it('carries the returned file’s dropped fields into the result and summary', () => {
    const exported = toGpx(parseGpx(PLOTTER_EXPORT));
    const result = compareGarminRoundTrip(exported, PLOTTER_EXPORT);
    expect(result.returnedFieldLoss).toHaveLength(9);
    expect(result.summary).toContain('9 returned field(s) not kept');
    expect(result.items.every((i) => i.verdict === 'identical')).toBe(true);
  });
});

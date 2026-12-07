import { describe, expect, it } from 'vitest';
import {
  edit,
  insertPoint,
  legs,
  MAX_ROUTE_POINTS,
  movePoint,
  newPoint,
  redo,
  removePoint,
  renamePoint,
  resync,
  reversePoints,
  startDraft,
  totalDistanceM,
  undo,
  validateRoute,
  type Points,
} from '../src/routeDraft';

function route(n: number): Points {
  let points: Points = [];
  for (let i = 0; i < n; i++) points = insertPoint(points, newPoint(points, { lat: 41 + i / 60, lon: -70 }));
  return points;
}

const names = (points: Points) => points.map((p) => p.name);

describe('route draft editing', () => {
  it('names new points WP1..n and keeps numbering past removals', () => {
    const three = route(3);
    expect(names(three)).toEqual(['WP1', 'WP2', 'WP3']);
    const two = removePoint(three, 2);
    expect(newPoint(two, { lat: 0, lon: 0 }).name).toBe('WP3');
    expect(newPoint(removePoint(three, 0), { lat: 0, lon: 0 }).name).toBe('WP4');
  });

  it('inserts, moves, reverses and renames without mutating the input', () => {
    const three = route(3);
    const frozen = JSON.stringify(three);
    expect(names(insertPoint(three, newPoint(three, { lat: 1, lon: 1 }, 'X'), 1))).toEqual(['WP1', 'X', 'WP2', 'WP3']);
    expect(names(movePoint(three, 0, 2))).toEqual(['WP2', 'WP3', 'WP1']);
    expect(names(movePoint(three, 2, 0))).toEqual(['WP3', 'WP1', 'WP2']);
    expect(movePoint(three, 0, 3)).toBe(three); // out of range: no-op
    expect(names(reversePoints(three))).toEqual(['WP3', 'WP2', 'WP1']);
    expect(names(renamePoint(three, 1, 'Reef'))).toEqual(['WP1', 'Reef', 'WP3']);
    expect(JSON.stringify(three)).toBe(frozen);
  });

  it('undo/redo walks a six-stop edit history, and a new edit clears redo', () => {
    let d = startDraft([]);
    for (let i = 0; i < 6; i++) d = edit(d, insertPoint(d.present, newPoint(d.present, { lat: 41 + i / 60, lon: -70 })));
    d = edit(d, reversePoints(d.present));
    expect(names(d.present)).toEqual(['WP6', 'WP5', 'WP4', 'WP3', 'WP2', 'WP1']);
    d = undo(d);
    expect(names(d.present)).toEqual(['WP1', 'WP2', 'WP3', 'WP4', 'WP5', 'WP6']);
    d = undo(undo(d));
    expect(d.present).toHaveLength(4);
    d = redo(d);
    expect(d.present).toHaveLength(5);
    d = edit(d, removePoint(d.present, 0));
    expect(redo(d)).toBe(d);
    for (let i = 0; i < 20; i++) d = undo(d);
    expect(d.present).toEqual([]);
    expect(undo(d)).toBe(d);
  });
});

describe('route validation keeps bad input a draft', () => {
  it('accepts a clean three-point route', () => {
    expect(validateRoute(route(3))).toEqual([]);
  });

  it('rejects empty, oversize, invalid, coincident and unnamed points', () => {
    expect(validateRoute([])).toEqual([{ kind: 'empty' }]);
    expect(validateRoute(route(MAX_ROUTE_POINTS))).toEqual([]);
    expect(validateRoute(route(MAX_ROUTE_POINTS + 1))).toEqual([{ kind: 'too-many', count: MAX_ROUTE_POINTS + 1 }]);
    const three = route(3);
    expect(validateRoute(insertPoint(three, { ...three[0]!, id: 'bad', lat: 95 }, 1))).toContainEqual({
      kind: 'invalid-coordinate',
      index: 1,
    });
    expect(validateRoute(insertPoint(three, { ...three[1]!, id: 'dup' }, 2))).toEqual([{ kind: 'coincident', index: 2 }]);
    expect(validateRoute(renamePoint(three, 2, '  '))).toEqual([{ kind: 'unnamed', index: 2 }]);
  });
});

describe('legs', () => {
  it('measures each leg geodesically and sums the total', () => {
    const three = route(3); // two one-minute-of-latitude legs due north
    const l = legs(three);
    expect(l).toHaveLength(2);
    for (const leg of l) {
      expect(leg.distanceM).toBeGreaterThan(1849);
      expect(leg.distanceM).toBeLessThan(1853);
      expect(leg.bearingDeg).toBeCloseTo(0, 6);
    }
    expect(totalDistanceM(three)).toBeCloseTo(l[0]!.distanceM + l[1]!.distanceM, 6);
    expect(legs(route(1))).toEqual([]);
  });
});

describe('re-syncing a draft on focus', () => {
  const stored = route(2);

  it('keeps the working copy and its history only for the same route with unchanged points', () => {
    const d = edit(startDraft([]), stored);
    expect(resync(d, true, stored)).toBe(d);
    expect(resync(d, true, stored).past).toHaveLength(1);
  });

  it('starts again from storage when another screen changed the points', () => {
    const d = edit(startDraft([]), stored);
    const fresh = resync(d, true, stored.slice(0, 1));
    expect(fresh.present).toEqual(stored.slice(0, 1));
    expect([fresh.past, fresh.future]).toEqual([[], []]);
  });

  it("never carries one route's redo history into another route with equal-looking points", () => {
    const undoneOnA = undo(edit(startDraft([]), stored)); // A: present [], redo would restore 2 points
    expect(undoneOnA.future).toHaveLength(1);
    const onB = resync(undoneOnA, false, []);
    expect(onB).toEqual(startDraft([]));
    expect(redo(onB)).toBe(onB);
  });

  it('starts from storage when there is no working copy yet', () => {
    expect(resync(null, true, stored)).toEqual(startDraft(stored));
  });
});

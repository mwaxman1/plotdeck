import { readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { createLibrary, type Fix } from '../src/db/library';
import { migrate, MIGRATIONS } from '../src/db/migrations';
import { ADVICE_FOLDER, adviceRefusal, adviceRouteName, saveAdviceRoute } from '../src/markAdvice';
import { planGuidance } from '../src/routeGuidance';
import { guidanceEntryLine } from '../src/routeView';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const NOW = Date.parse('2026-11-25T12:00:00.000Z');
const fixAged = (ageMs: number, accuracyM: number | null = 6, lat = 35.9): Fix => ({ lat, lon: -75.6, accuracyM, observedAt: new Date(NOW - ageMs).toISOString() });

const dir = join(tmpdir(), `plotdeck-mark-advice-${process.pid}`);
mkdirSync(dir, { recursive: true });
const open: SqlDb[] = [];
afterEach(() => {
  while (open.length > 0) open.pop()?.close();
});
function fresh() {
  const db = openBetterSqlite(join(dir, `lib-${Math.random().toString(36).slice(2)}.db`));
  migrate(db, MIGRATIONS);
  open.push(db);
  return createLibrary(db);
}
function addMark(lib: ReturnType<typeof createLibrary>, name = 'Ledge', lat = 35.95, lon = -75.55) {
  const id = lib.marks.add({ name, kind: 'spot', source: 'entered', position: { lat, lon } });
  return lib.marks.get(id)!;
}

describe('Advice to this mark: availability', () => {
  it('needs a current fix with an accuracy, and says why when it does not have one', () => {
    expect(adviceRefusal(null, NOW)).toBe('A fresh, accurate position fix is required.');
    expect(adviceRefusal(fixAged(60_000), NOW)).toMatch(/old; advice needs one under 5 s/);
    expect(adviceRefusal(fixAged(1000, null), NOW)).toBe('This fix reports no accuracy; advice needs one.');
    expect(adviceRefusal(fixAged(1000), NOW)).toBeNull();
  });
});

describe('Advice to this mark: saved one-leg route', () => {
  it('saves To <mark> from the fix to the mark, in the advice folder, and the planner accepts it', () => {
    const lib = fresh();
    const mark = addMark(lib);
    const saved = saveAdviceRoute(lib, mark, fixAged(1000));
    expect(saved).toMatchObject({ name: 'To Ledge', revision: 1 });
    const rev = lib.routes.latest(saved.routeId)!;
    expect(rev.points.map((p) => p.name)).toEqual(['Own ship', 'Ledge']);
    expect(rev.points[1]).toMatchObject({ lat: mark.lat, lon: mark.lon });
    expect(lib.routes.list('', ADVICE_FOLDER).map((r) => r.name)).toEqual(['To Ledge']);
    const plan = planGuidance(rev.points, rev.routeId, { lat: 35.9, lon: -75.6, accuracyM: 6, measuredAtMs: NOW }, NOW);
    expect(plan.route).toHaveLength(2);
  });

  it('asking again adds a revision to the same route and keeps the earlier one', () => {
    const lib = fresh();
    const mark = addMark(lib);
    const a = saveAdviceRoute(lib, mark, fixAged(1000));
    const b = saveAdviceRoute(lib, mark, fixAged(1000, 6, 35.91));
    expect(b.routeId).toBe(a.routeId);
    expect(b.revision).toBe(2);
    expect(lib.routes.revisionCount(a.routeId)).toBe(2);
    expect(lib.routes.list('To Ledge')).toHaveLength(1);
  });

  it('never touches a route the user made with the same name, or one holding an unsaved draft', () => {
    const lib = fresh();
    const mark = addMark(lib);
    const mine = lib.routes.create('To Ledge');
    lib.routes.saveDraft(mine, 'To Ledge', [{ id: 'a', name: 'A', lat: 35, lon: -75 }, { id: 'b', name: 'B', lat: 35.1, lon: -75 }]);
    const saved = saveAdviceRoute(lib, mark, fixAged(1000));
    expect(saved.routeId).not.toBe(mine);
    expect(lib.routes.latest(mine)).toBeUndefined();
    expect(lib.routes.draft(mine)?.points).toHaveLength(2);
    expect(adviceRouteName(mark)).toBe('To Ledge');
  });

  it('refuses a zero-length leg before creating any route', () => {
    const lib = fresh();
    const mark = addMark(lib, 'Here', 35.9, -75.6);
    expect(() => saveAdviceRoute(lib, mark, fixAged(1000, 6, 35.9))).toThrow(/within 1 m/);
    expect(lib.routes.list()).toEqual([]);
  });
});

describe('Mark screen wiring', () => {
  const src = read('../app/mark/[id].tsx');
  it('the advice action is disabled by adviceRefusal, advisory, and opens route guidance for the saved route', () => {
    expect(src).toContain('disabled={adviceReason !== null}');
    expect(src).toContain('adviceRefusal(fix, Date.now()) !== null) return');
    expect(src).toContain("router.push({ pathname: '/route/guidance/[id]', params: { id: saved.routeId } })");
    expect(src).toContain('saveAdviceRoute(lib, mark, fix)');
  });
  it('tells the user a route was saved, and never mentions the motor as controlled', () => {
    expect(src).toContain('Saved route ${saved.name}');
    expect(src).not.toMatch(/useMotor|motor\.(start|send|command)/);
  });
});

describe('Route editor: guidance entry names the saved revision (F-RTE-07, class L)', () => {
  const rev = (n: number, points: number) => ({ revision: n, points: Array.from({ length: points }) });
  it('says which revision, and excludes an unsaved draft', () => {
    expect(guidanceEntryLine(rev(3, 5), false)).toBe('Guidance reviews saved revision 3 (5 points) before you start.');
    expect(guidanceEntryLine(rev(3, 5), true)).toBe('Guidance reviews saved revision 3 (5 points) before you start. Your unsaved draft is excluded.');
  });
  it('gives the reason when guidance cannot open', () => {
    expect(guidanceEntryLine(undefined, true)).toBe('Save a route revision before opening guidance.');
    expect(guidanceEntryLine(rev(1, 1), false)).toBe('Saved revision 1 has 1 point; guidance needs at least 2.');
  });
  it('the editor shows the line and opens guidance by route id only, with no leg-mode control', () => {
    const src = read('../app/route/[id].tsx');
    expect(src).toContain('guidanceEntryLine(latest, dirty)');
    expect(src).toContain("router.push({ pathname: '/route/guidance/[id]', params: { id } })");
    expect(src).not.toMatch(/legMode|leg mode/i);
  });
});

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ArchiveError, openArchive, type ByteReader, type ByteSink } from '../src/chart/archive';
import { checkRoute } from '../src/chart/corridor';
import { runInstall, type PackSource, type PackTarget } from '../src/chart/installer';
import { coverageSummary, datumProblem, parseManifest, type ChartManifest } from '../src/chart/manifest';
import { createPackStore, type PackStore } from '../src/chart/packStore';
import { coverageAt, datumAt, featureDetail, searchFeatures } from '../src/chart/featureIndex';
import { sha256Hex } from '../src/chart/sha256';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { migrate } from '../src/db/migrations';

const REPO = join(__dirname, '..', '..', '..');
const REAL_MANIFEST = join(REPO, 'chartpacks', 'obx-ne-nc', 'manifest.json');
// One real NOAA cell (US5NC2MU, Oregon Inlet) run through tools/chartpack/extract.py.
const FIXTURE_INDEX = join(__dirname, 'fixtures', 'chartpack', 'US5NC2MU-index.sqlite');
const CHART_SRC = join(__dirname, '..', 'src', 'chart');
// The real archive writer: fixture archives are built by it at test time, never hand-made.
const ARCHIVE_PY = join(REPO, 'tools', 'chartpack', 'archive.py');

const root = join(tmpdir(), `plotdeck-chartpack-test-${process.pid}`);
mkdirSync(root, { recursive: true });
const open: SqlDb[] = [];
afterEach(() => {
  while (open.length > 0) open.pop()?.close();
  // Staged packs are keyed by install id; a leftover dir would be taken for a resumed copy.
  rmSync(join(root, 'installed'), { recursive: true, force: true });
});

const dbPath = () => join(root, `app-${Math.random().toString(36).slice(2)}.db`);

function freshDb(path = dbPath()): SqlDb {
  const db = openBetterSqlite(path);
  migrate(db);
  open.push(db);
  return db;
}

const realManifest = (): Record<string, unknown> => JSON.parse(readFileSync(REAL_MANIFEST, 'utf8')) as Record<string, unknown>;

/**
 * A small source pack on disk: the real manifest's metadata with its file list replaced by
 * these files. The tile bytes are a synthetic test payload, never rendered.
 */
function buildSourcePack(version: string): { dir: string; manifest: ChartManifest } {
  const dir = join(root, `src-${version}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(join(dir, 'tiles', '10', '290'), { recursive: true });
  copyFileSync(FIXTURE_INDEX, join(dir, 'feature-index.sqlite'));
  writeFileSync(join(dir, 'style.json'), JSON.stringify({ version: 8, sources: {}, layers: [] }));
  writeFileSync(join(dir, 'coverage.geojson'), JSON.stringify({ type: 'FeatureCollection', features: [] }));
  writeFileSync(join(dir, 'tiles', '10', '290', '400.pbf'), Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 31) & 0xff)));
  const files = ['coverage.geojson', 'feature-index.sqlite', 'style.json', 'tiles/10/290/400.pbf'].map((path) => {
    const bytes = readFileSync(join(dir, path));
    return { path, sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length };
  });
  const raw = { ...realManifest(), version, files, totalBytes: files.reduce((n, f) => n + f.size, 0) };
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(raw));
  const parsed = parseManifest(raw);
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  return { dir, manifest: parsed.manifest };
}

/** A source that reads from a folder; `corrupt` flips one byte of that file in the copy. */
function fsSource(dir: string, corrupt?: string): PackSource {
  return {
    label: dir,
    readText: async (rel) => readFileSync(join(dir, rel), 'utf8'),
    copyTo: async (rel, dest) => {
      mkdirSync(dirname(dest), { recursive: true });
      const bytes = readFileSync(join(dir, rel));
      if (rel === corrupt) bytes.writeUInt8(bytes.readUInt8(bytes.length >> 1) ^ 0x01, bytes.length >> 1);
      writeFileSync(dest, bytes);
    },
  };
}

const fsTarget: PackTarget = {
  dirFor: (id) => join(root, 'installed', id),
  hashFile: async (p) => {
    if (!existsSync(p)) return null;
    const bytes = new Uint8Array(readFileSync(p));
    return { size: bytes.length, sha256: sha256Hex(bytes) };
  },
  size: (p) => (existsSync(p) ? statSync(p).size : null),
  remove: (p) => rmSync(p, { recursive: true, force: true }),
};

async function install(store: PackStore, id: string, pack: { dir: string; manifest: ChartManifest }, corrupt?: string) {
  store.create({ id, manifest: pack.manifest, dir: fsTarget.dirFor(id), source: pack.dir });
  return runInstall(store, id, fsSource(pack.dir, corrupt), fsTarget, {
    probe: (dir) => {
      const idx = openBetterSqlite(join(dir, 'feature-index.sqlite'));
      try {
        if (searchFeatures(idx, 'LIGHTS', 1).length === 0) throw new Error('feature index answers nothing');
      } finally {
        idx.close();
      }
    },
  });
}

describe('chart manifest schema', () => {
  it('accepts the real OBX manifest', () => {
    const r = parseManifest(realManifest());
    expect(r.ok).toBe(true);
  });

  it.each([
    ['schemaVersion', (m: Record<string, unknown>) => ({ ...m, schemaVersion: 2 }), 'unsupported schemaVersion'],
    ['sourceCells', (m: Record<string, unknown>) => ({ ...m, sourceCells: [] }), 'no source cells'],
    ['verticalReference', (m: Record<string, unknown>) => ({ ...m, verticalReference: undefined }), 'verticalReference missing'],
    ['path traversal', (m: Record<string, unknown>) => ({ ...m, files: [...(m['files'] as object[]), { path: '../x', sha256: 'a'.repeat(64), size: 1 }] }), 'unsafe path'],
    ['bad hash', (m: Record<string, unknown>) => ({ ...m, files: [{ path: 'style.json', sha256: 'nothex', size: 1 }] }), 'bad sha256'],
    ['missing index', (m: Record<string, unknown>) => ({ ...m, files: (m['files'] as { path: string }[]).filter((f) => f.path !== 'feature-index.sqlite') }), 'pack lacks feature-index.sqlite'],
  ])('rejects %s', (_name, mutate, message) => {
    const r = parseManifest(mutate(realManifest()));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain(message);
  });
});

describe('sha256', () => {
  it('matches node crypto across block boundaries', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 1000]) {
      const bytes = new Uint8Array(Array.from({ length: n }, (_, i) => (i * 7) & 0xff));
      expect(sha256Hex(bytes)).toBe(createHash('sha256').update(bytes).digest('hex'));
    }
  });
});

describe('pack state machine (migration triggers)', () => {
  it('walks queued → downloading → paused → downloading → verifying → ready → obsolete', () => {
    const db = freshDb();
    const store = createPackStore(db);
    const { manifest } = buildSourcePack('1');
    store.create({ id: 'a', manifest, dir: '/x', source: 'test' });
    for (const s of ['downloading', 'paused', 'downloading', 'verifying', 'ready', 'obsolete'] as const) {
      store.setState('a', s);
      expect(store.get('a')?.state).toBe(s);
    }
  });

  it.each([
    ['queued', 'ready'],
    ['downloading', 'ready'],
    ['failed', 'ready'],
    ['obsolete', 'ready'],
  ] as const)('refuses %s → %s', (from, to) => {
    const db = freshDb();
    const store = createPackStore(db);
    store.create({ id: 'a', manifest: buildSourcePack('1').manifest, dir: '/x', source: 'test' });
    const path: Record<string, readonly string[]> = { queued: [], downloading: ['downloading'], failed: ['failed'], obsolete: ['failed', 'obsolete'] };
    for (const s of path[from]!) db.run(`UPDATE chart_packs SET state = ? WHERE id = 'a'`, [s]);
    expect(() => store.setState('a', to)).toThrow(/illegal chart pack state transition/);
  });

  it('allows at most one active pack, and only a ready one', () => {
    const db = freshDb();
    const store = createPackStore(db);
    const { manifest } = buildSourcePack('1');
    for (const id of ['a', 'b']) store.create({ id, manifest, dir: '/x', source: 'test' });
    expect(() => db.run(`UPDATE chart_packs SET active = 1 WHERE id = 'a'`)).toThrow();
    for (const id of ['a', 'b']) for (const s of ['downloading', 'verifying', 'ready']) db.run(`UPDATE chart_packs SET state = ? WHERE id = ?`, [s, id]);
    db.run(`UPDATE chart_packs SET active = 1 WHERE id = 'a'`);
    expect(() => db.run(`UPDATE chart_packs SET active = 1 WHERE id = 'b'`)).toThrow();
  });

  it('recovers an interrupted install: downloading → paused, verifying → failed', () => {
    const db = freshDb();
    const store = createPackStore(db);
    const { manifest } = buildSourcePack('1');
    store.create({ id: 'dl', manifest, dir: '/x', source: 'test' });
    store.create({ id: 'vf', manifest, dir: '/x', source: 'test' });
    store.setState('dl', 'downloading');
    store.setState('vf', 'downloading');
    store.setState('vf', 'verifying');
    store.recoverInterrupted();
    expect(store.get('dl')?.state).toBe('paused');
    expect(store.get('vf')?.state).toBe('failed');
  });
});

describe('pack install + hash verification', () => {
  it('a verified pack becomes ready; activation needs confirmation while a trip is active', async () => {
    const store = createPackStore(freshDb());
    expect(await install(store, 'v1', buildSourcePack('1'))).toEqual({ kind: 'ready', id: 'v1' });
    expect(store.activate('v1', { tripActive: true, confirmed: false }).kind).toBe('needs-confirm');
    expect(store.active()).toBeUndefined();
    expect(store.activate('v1', { tripActive: true, confirmed: true }).kind).toBe('active');
    expect(store.active()?.id).toBe('v1');
  });

  it('one flipped byte in a tile copy fails verification and the previous pack stays active', async () => {
    const store = createPackStore(freshDb());
    await install(store, 'v1', buildSourcePack('1'));
    store.activate('v1', { tripActive: false, confirmed: false });

    const outcome = await install(store, 'v2', buildSourcePack('2'), 'tiles/10/290/400.pbf');
    expect(outcome).toEqual({ kind: 'failed', id: 'v2', failure: 'sha256', error: 'sha256 mismatch tiles/10/290/400.pbf' });
    expect(store.get('v2')?.state).toBe('failed');
    expect(existsSync(fsTarget.dirFor('v2'))).toBe(false);
    expect(store.active()?.id).toBe('v1');
    expect(existsSync(join(fsTarget.dirFor('v1'), 'tiles', '10', '290', '400.pbf'))).toBe(true);
    // A failed pack can never be activated (CHECK active = 0 OR state = 'ready').
    expect(() => store.activate('v2', { tripActive: false, confirmed: false })).toThrow();
    expect(store.active()?.id).toBe('v1');
  });

  it('a truncated (partial) file fails on size', async () => {
    const store = createPackStore(freshDb());
    const pack = buildSourcePack('1');
    writeFileSync(join(pack.dir, 'style.json'), '{}');
    const outcome = await install(store, 'p', pack);
    expect(outcome.kind).toBe('failed');
    if (outcome.kind === 'failed') expect(outcome.error).toMatch(/^size mismatch style\.json/);
  });

  it('a pack whose manifest is not verify.py PASS stays unready', async () => {
    const store = createPackStore(freshDb());
    const pack = buildSourcePack('1');
    const manifest = { ...pack.manifest, verification: { result: 'FAIL' } };
    store.create({ id: 'u', manifest, dir: fsTarget.dirFor('u'), source: pack.dir });
    const outcome = await runInstall(store, 'u', fsSource(pack.dir), fsTarget);
    expect(outcome.kind).toBe('failed');
    expect(store.get('u')?.state).toBe('failed');
  });

  it('after a failed update, the previous pack is last-known-good once a newer one was activated', async () => {
    const store = createPackStore(freshDb());
    await install(store, 'v1', buildSourcePack('1'));
    store.activate('v1', { tripActive: false, confirmed: false });
    await install(store, 'v2', buildSourcePack('2'));
    store.activate('v2', { tripActive: false, confirmed: false });
    expect(store.lastKnownGood()?.id).toBe('v1');
    await install(store, 'v3', buildSourcePack('3'), 'feature-index.sqlite');
    expect(store.get('v3')?.state).toBe('failed');
    expect(store.active()?.id).toBe('v2');
    expect(store.lastKnownGood()?.id).toBe('v1');
  });
});

/** A `.plotpack` of a source pack, written by tools/chartpack/archive.py. */
function buildArchive(pack: { dir: string; manifest: ChartManifest }): string {
  const out = join(root, `archives-${Math.random().toString(36).slice(2)}`);
  execFileSync('python3', [ARCHIVE_PY, 'build', pack.dir, '--out', out], { stdio: 'pipe' });
  return join(out, `${pack.manifest.id}-${pack.manifest.version}.plotpack`);
}

/** Rewrite an archive through Python's zipfile, dropping one member (a valid ZIP that lacks it). */
function dropMember(archive: string, member: string): void {
  const py = `import sys, zipfile
src, drop = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(src) as z:
    items = [(i, z.read(i)) for i in z.infolist() if i.filename != drop]
with zipfile.ZipFile(src, "w") as z:
    for i, data in items:
        z.writestr(i, data)`;
  execFileSync('python3', ['-c', py, archive, member], { stdio: 'pipe' });
}

function nodeReader(path: string): ByteReader {
  const fd = openSync(path, 'r');
  return {
    size: fstatSync(fd).size,
    read(offset, length) {
      const buf = Buffer.alloc(length);
      const n = readSync(fd, buf, 0, length, offset);
      return new Uint8Array(buf.buffer, buf.byteOffset, n);
    },
  };
}

function nodeSink(dest: string): ByteSink {
  mkdirSync(dirname(dest), { recursive: true });
  const fd = openSync(dest, 'w');
  return { write: (b) => void writeSync(fd, b), close: () => closeSync(fd) };
}

const probe = (dir: string) => {
  const idx = openBetterSqlite(join(dir, 'feature-index.sqlite'));
  try {
    if (searchFeatures(idx, 'LIGHTS', 1).length === 0) throw new Error('feature index answers nothing');
  } finally {
    idx.close();
  }
};

async function installArchive(store: PackStore, id: string, archive: string, wrap: (s: PackSource) => PackSource = (s) => s) {
  const { manifest, source } = openArchive(archive, nodeReader(archive), nodeSink);
  store.create({ id, manifest, dir: fsTarget.dirFor(id), source: archive });
  return runInstall(store, id, wrap(source), fsTarget, { probe });
}

const openError = (archive: string): string => {
  try {
    openArchive(archive, nodeReader(archive), nodeSink);
  } catch (e) {
    expect(e).toBeInstanceOf(ArchiveError);
    return (e as Error).message;
  }
  throw new Error('archive was accepted');
};

describe('.plotpack archive install (archives built by tools/chartpack/archive.py)', () => {
  it('installs every member byte-for-byte, then activates', async () => {
    const store = createPackStore(freshDb());
    const pack = buildSourcePack('1');
    expect(await installArchive(store, 'v1', buildArchive(pack))).toEqual({ kind: 'ready', id: 'v1' });
    for (const f of pack.manifest.files) expect(readFileSync(join(fsTarget.dirFor('v1'), f.path))).toEqual(readFileSync(join(pack.dir, f.path)));
    store.activate('v1', { tripActive: false, confirmed: false });
    expect(store.active()?.id).toBe('v1');
  }, 120_000); // CPU-bound: ~6.5-7 s on a quiet CI machine, 22-87 s on the shared self-hosted runner under load (2026-11-25)

  it('corrupt hash: a flipped byte inside a stored member fails on sha256 and the previous pack stays active', async () => {
    const store = createPackStore(freshDb());
    await installArchive(store, 'v1', buildArchive(buildSourcePack('1')));
    store.activate('v1', { tripActive: false, confirmed: false });
    const archive = buildArchive(buildSourcePack('2'));
    const bytes = readFileSync(archive);
    const tile = Buffer.from(Array.from({ length: 64 }, (_, i) => (i * 31) & 0xff));
    const at = bytes.indexOf(tile) + 40;
    bytes[at] = bytes[at]! ^ 0x01;
    writeFileSync(archive, bytes);

    const outcome = await installArchive(store, 'v2', archive);
    expect(outcome).toEqual({ kind: 'failed', id: 'v2', failure: 'sha256', error: 'sha256 mismatch tiles/10/290/400.pbf' });
    expect(existsSync(fsTarget.dirFor('v2'))).toBe(false);
    expect(store.active()?.id).toBe('v1');
  });

  it('missing member: refused before anything is staged', () => {
    const archive = buildArchive(buildSourcePack('1'));
    dropMember(archive, 'style.json');
    expect(openError(archive)).toBe('missing member style.json');
  });

  it('truncated archive: refused as incomplete', () => {
    const archive = buildArchive(buildSourcePack('1'));
    const bytes = readFileSync(archive);
    writeFileSync(archive, bytes.subarray(0, bytes.length >> 1));
    expect(openError(archive)).toBe('not a complete archive (truncated or not a ZIP)');
  });

  it('a member that does not match its listed size is refused', () => {
    const pack = buildSourcePack('1');
    const archive = buildArchive(pack);
    const raw = JSON.parse(readFileSync(join(pack.dir, 'manifest.json'), 'utf8')) as { files: { path: string; size: number }[] };
    raw.files.find((f) => f.path === 'style.json')!.size += 1;
    writeFileSync(join(pack.dir, 'manifest.json'), JSON.stringify(raw));
    const py = `import sys, zipfile
src, man = sys.argv[1], open(sys.argv[2], "rb").read()
with zipfile.ZipFile(src) as z:
    items = [(i, man if i.filename == "manifest.json" else z.read(i)) for i in z.infolist()]
with zipfile.ZipFile(src, "w") as z:
    for i, data in items:
        z.writestr(i.filename, data)`;
    execFileSync('python3', ['-c', py, archive, join(pack.dir, 'manifest.json')], { stdio: 'pipe' });
    expect(openError(archive)).toMatch(/^size mismatch style\.json/);
  });

  it('interrupted mid-copy: the next launch keeps the previous pack active and the half-copied pack resumes, verified', async () => {
    const path = dbPath();
    const store = createPackStore(freshDb(path));
    await installArchive(store, 'v1', buildArchive(buildSourcePack('1')));
    store.activate('v1', { tripActive: false, confirmed: false });
    const archive = buildArchive(buildSourcePack('2'));

    // The process dies while copying feature-index.sqlite: half the bytes on disk, never resolves.
    let killed = false;
    void installArchive(store, 'v2', archive, (s) => ({
      ...s,
      copyTo: async (rel, dest) => {
        if (rel !== 'feature-index.sqlite') return s.copyTo(rel, dest);
        await s.copyTo(rel, dest);
        writeFileSync(dest, readFileSync(dest).subarray(0, 1000));
        killed = true;
        return new Promise<void>(() => {});
      },
    })).catch(() => {});
    await new Promise((r) => setTimeout(r, 50));
    expect(killed).toBe(true);
    expect(store.get('v2')?.state).toBe('downloading');

    // Next launch: a second connection to the same database file, as useActivePack does on boot.
    const relaunched = createPackStore(freshDb(path));
    relaunched.recoverInterrupted();
    expect(relaunched.active()?.id).toBe('v1');
    expect(relaunched.get('v2')?.state).toBe('paused');
    expect(() => relaunched.activate('v2', { tripActive: false, confirmed: false })).toThrow();
    expect(relaunched.active()?.id).toBe('v1');

    const { source } = openArchive(archive, nodeReader(archive), nodeSink);
    expect(await runInstall(relaunched, 'v2', source, fsTarget, { probe })).toEqual({ kind: 'ready', id: 'v2' });
    expect(statSync(join(fsTarget.dirFor('v2'), 'feature-index.sqlite')).size).toBe(statSync(FIXTURE_INDEX).size);
  });

  it('interrupted during verification: the next launch fails the pack and keeps the previous one', () => {
    const path = dbPath();
    const store = createPackStore(freshDb(path));
    const { manifest } = buildSourcePack('1');
    store.create({ id: 'v2', manifest, dir: fsTarget.dirFor('v2'), source: 'x.plotpack' });
    store.setState('v2', 'downloading');
    store.setState('v2', 'verifying');
    const relaunched = createPackStore(freshDb(path));
    relaunched.recoverInterrupted();
    expect(relaunched.get('v2')?.state).toBe('failed');
    expect(relaunched.active()).toBeUndefined();
  });
});

describe('rollback and no-pack', () => {
  it('rollback restores the prior pack and the replaced pack becomes the next rollback target', async () => {
    const store = createPackStore(freshDb());
    await installArchive(store, 'v1', buildArchive(buildSourcePack('1')));
    store.activate('v1', { tripActive: false, confirmed: false });
    await installArchive(store, 'v2', buildArchive(buildSourcePack('2')));
    store.activate('v2', { tripActive: false, confirmed: false });

    expect(store.rollback({ tripActive: true, confirmed: false }).kind).toBe('needs-confirm');
    expect(store.active()?.id).toBe('v2');
    expect(store.rollback({ tripActive: false, confirmed: false })).toEqual({ kind: 'active' });
    expect(store.active()?.id).toBe('v1');
    expect(store.lastKnownGood()?.id).toBe('v2');
    expect(existsSync(join(fsTarget.dirFor('v2'), 'feature-index.sqlite'))).toBe(true);
    store.rollback({ tripActive: false, confirmed: false });
    expect(store.active()?.id).toBe('v2');
  });

  it('no pack: nothing active, nothing to roll back to, and a rejected first install leaves it that way', async () => {
    const store = createPackStore(freshDb());
    expect(store.active()).toBeUndefined();
    expect(store.rollback({ tripActive: false, confirmed: false })).toEqual({ kind: 'none' });
    const outcome = await install(store, 'v1', buildSourcePack('1'), 'style.json');
    expect(outcome.kind).toBe('failed');
    expect(store.active()).toBeUndefined();
    expect(store.lastKnownGood()).toBeUndefined();
    expect(existsSync(fsTarget.dirFor('v1'))).toBe(false);
  });
});

describe('coverage edge and datum', () => {
  const idx = () => {
    const db = openBetterSqlite(FIXTURE_INDEX);
    open.push(db);
    return db;
  };
  // US5NC2MU's M_COVR west edge runs along lon -75.6 (real cell).
  const inside = { lat: 35.74, lon: -75.599 };
  const outside = { lat: 35.74, lon: -75.601 };

  it('region edge: covered just inside the cell edge, uncovered just outside', () => {
    const db = idx();
    expect(coverageAt(db, inside)).toEqual({ cell: 'US5NC2MU', band: 5 });
    expect(coverageAt(db, outside)).toBeNull();
    expect(datumAt(db, outside)).toBeNull();
  });

  it('region edge: a leg leaving coverage is never reported clear', () => {
    const [leg] = checkRoute(idx(), [inside, { lat: 35.74, lon: -75.62 }], 1.5, { code: 12, name: 'Mean lower low water' });
    expect(leg?.status).toBe('unchecked');
    expect(leg?.reasons.some((r) => r.startsWith('outside chart pack coverage'))).toBe(true);
  });

  it('coverage summary comes from the real manifest values', () => {
    const m = parseManifest(realManifest());
    if (!m.ok) throw new Error('real manifest rejected');
    expect(coverageSummary(m.manifest)).toBe(`${m.manifest.sourceCells.length} NOAA ENC cells (general, coastal, approach, harbour); 33.60°N–38.40°N, 76.80°W–72.00°W`);
  });

  it.each([
    ['horizontal datum NAD 27', (m: Record<string, unknown>) => ({ ...m, horizontalDatum: [{ code: 3, name: 'North American Datum 1927', cells: ['US4NC1EH'] }] }), /not WGS 84/],
    ['depth units in feet', (m: Record<string, unknown>) => ({ ...m, verticalReference: { ...(m['verticalReference'] as object), depthUnits: { code: 3, name: 'Feet' } } }), /not metres/],
    ['unknown sounding datum', (m: Record<string, unknown>) => ({ ...m, verticalReference: { ...(m['verticalReference'] as object), soundingDatum: [] } }), /sounding datum is unknown/],
  ])('datum mismatch (%s) disables clearance with the reason', (_n, mutate, reason) => {
    const good = parseManifest(realManifest());
    if (!good.ok) throw new Error('real manifest rejected');
    expect(datumProblem(good.manifest)).toBeNull();
    const bad = parseManifest(mutate(realManifest()));
    if (!bad.ok) throw new Error(bad.errors.join('; '));
    expect(datumProblem(bad.manifest)).toMatch(reason);
  });
});

describe('feature index search (real US5NC2MU extract)', () => {
  const idx = () => {
    const db = openBetterSqlite(FIXTURE_INDEX);
    open.push(db);
    return db;
  };

  it('finds by object name, class acronym and attribute value', () => {
    const db = idx();
    const byName = searchFeatures(db, 'Old House Channel');
    expect(byName.length).toBeGreaterThan(0);
    expect(byName.every((f) => f.cell === 'US5NC2MU')).toBe(true);
    expect(byName[0]!.name).toContain('Old House Channel');
    expect(searchFeatures(db, 'lights', 500).filter((f) => f.objl === 'LIGHTS')).toHaveLength(21);
    expect(searchFeatures(db, 'BOYLAT', 500).filter((f) => f.objl === 'BOYLAT')).toHaveLength(40);
  });

  it('treats LIKE wildcards literally and blank queries as no search', () => {
    const db = idx();
    expect(searchFeatures(db, '   ')).toEqual([]);
    expect(searchFeatures(db, '%')).toEqual([]);
  });

  it('returns provenance with the detail', () => {
    const detail = featureDetail(idx(), 'US5NC2MU:1');
    expect(detail?.objl).toBe('BCNLAT');
    expect(detail?.cell).toBe('US5NC2MU');
  });
});

describe('src/chart stays offline', () => {
  // Pack install and inspection work from local files only; nothing here may reach a network.
  const ALLOWED = /^(\.\.?\/|geojson$|react$|expo-file-system$|expo-sqlite$|expo-router$|@maplibre\/maplibre-react-native$)/;
  const NETWORK_TOKENS = /\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(|\bnew\s+(XMLHttpRequest|WebSocket|EventSource)\b|https?:\/\//;

  const sources = readdirSync(CHART_SRC)
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => ({ file: f, text: readFileSync(join(CHART_SRC, f), 'utf8') }));

  it('imports only local modules, file system, SQLite, router, React and MapLibre types', () => {
    expect(sources.length).toBeGreaterThan(0);
    const bad = sources.flatMap(({ file, text }) =>
      [...text.matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]!).filter((spec) => !ALLOWED.test(spec)).map((spec) => `${file}: ${spec}`),
    );
    expect(bad).toEqual([]);
  });

  it('calls no network API', () => {
    const bad = sources.filter(({ text }) => NETWORK_TOKENS.test(text)).map(({ file }) => file);
    expect(bad).toEqual([]);
  });
});

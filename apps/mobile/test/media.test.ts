import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openBetterSqlite } from '../src/db/betterSqlite';
import type { SqlDb } from '../src/db/driver';
import { createLibrary } from '../src/db/library';
import { migrate } from '../src/db/migrations';
import { attachPhoto, deleteCatch, formatTakenAt, readPhotoInfo, stripExif, sweepOrphanMedia, type MediaFiles } from '../src/media';

// Built by test/fixtures/media/make_fixtures.py (PIL + a hand-written EXIF TIFF); PIL decodes both.
const FIXTURES = join(__dirname, 'fixtures/media');
const plain = new Uint8Array(readFileSync(join(FIXTURES, 'plain.jpg')));
const tagged = new Uint8Array(readFileSync(join(FIXTURES, 'gps-exif.jpg')));

const root = join(tmpdir(), `plotdeck-media-${process.pid}`);
const open: SqlDb[] = [];
afterEach(() => {
  while (open.length > 0) open.pop()?.close();
});

const contains = (hay: Uint8Array, needle: string) => Buffer.from(hay).includes(Buffer.from(needle, 'latin1'));

/** The same MediaFiles surface as expoMedia, over a real folder. */
function setup() {
  const dir = join(root, Math.random().toString(36).slice(2));
  mkdirSync(dir, { recursive: true });
  const db = openBetterSqlite(join(dir, 'lib.db'));
  migrate(db);
  open.push(db);
  const mediaDir = join(dir, 'media');
  mkdirSync(mediaDir);
  const files: MediaFiles = {
    write: (name, bytes) => writeFileSync(join(mediaDir, name), bytes),
    read: (name) => new Uint8Array(readFileSync(join(mediaDir, name))),
    remove: (name) => rmSync(join(mediaDir, name), { force: true }),
    list: () => readdirSync(mediaDir),
  };
  return { lib: createLibrary(db), files, mediaDir };
}

describe('stripExif', () => {
  it('removes EXIF with GPS, XMP, comments and the trailer', () => {
    expect(contains(tagged, 'Exif\0\0')).toBe(true);
    expect(contains(tagged, 'GPSLatitude')).toBe(true);
    const { buffer, removedFields } = stripExif(tagged);
    expect(removedFields).toEqual(['EXIF', 'GPS', 'XMP', 'comment', 'trailer after end of image']);
    for (const leak of ['Exif', 'GPS', 'PlotDeckTest', '2026:09:27', 'secret ledge', 'SEFH']) expect(contains(buffer, leak)).toBe(false);
    expect(readPhotoInfo(buffer)).toEqual({ takenAt: null, hasGps: false, thumbnail: null });
  });

  it('keeps the image data byte for byte', () => {
    // The fixture is plain.jpg with metadata inserted; stripping must give plain.jpg back exactly.
    expect(Buffer.from(stripExif(tagged).buffer).equals(Buffer.from(plain))).toBe(true);
    expect(stripExif(plain)).toEqual({ buffer: plain, removedFields: [] });
  });

  it('refuses rather than half-strips a non-JPEG or a truncated file', () => {
    expect(() => stripExif(new TextEncoder().encode('not a jpeg'))).toThrow(/Not a JPEG/);
    expect(() => stripExif(tagged.subarray(0, tagged.length - 40))).toThrow(/truncated/);
  });
});

describe('readPhotoInfo', () => {
  it('reads the camera capture time with its zone, GPS presence and a stripped thumbnail', () => {
    const info = readPhotoInfo(tagged);
    expect(info.takenAt).toBe('2026-09-27T06:41:05-04:00');
    expect(info.hasGps).toBe(true);
    expect(info.thumbnail).not.toBeNull();
    const thumb = info.thumbnail ?? new Uint8Array();
    expect([thumb[0], thumb[1]]).toEqual([0xff, 0xd8]);
    expect(thumb.length).toBeLessThan(64 * 1024); // an APP1 segment cannot exceed 64 KB
    expect(contains(thumb, 'Exif')).toBe(false);
    expect(contains(thumb, 'thumbnail comment')).toBe(false);
  });

  it('is unknown, never invented, when the photo has no metadata', () => {
    expect(readPhotoInfo(plain)).toEqual({ takenAt: null, hasGps: false, thumbnail: null });
    expect(readPhotoInfo(new TextEncoder().encode('heic-ish bytes'))).toEqual({ takenAt: null, hasGps: false, thumbnail: null });
    expect(formatTakenAt(null)).toBe('—');
    expect(formatTakenAt('2026-09-27T06:41:05')).toBe('2026-09-27 06:41:05 (camera clock, time zone unknown)');
  });
});

describe('catch media on real files', () => {
  it('copies the original into private storage with a thumbnail and EXIF taken-at', () => {
    const { lib, files, mediaDir } = setup();
    const id = lib.catches.record({ tripId: null, fix: null });
    const m = attachPhoto(lib, files, id, tagged, 'JPG');
    expect(m.takenAt).toBe('2026-09-27T06:41:05-04:00');
    expect(readFileSync(join(mediaDir, m.file)).equals(Buffer.from(tagged))).toBe(true); // original kept intact
    expect(m.thumb).not.toBeNull();
    expect(existsSync(join(mediaDir, m.thumb ?? ''))).toBe(true);
    expect(lib.catches.media(id)).toEqual([m]);
  });

  it('records taken-at as unknown when the photo has none, whatever the file date', () => {
    const { lib, files } = setup();
    const id = lib.catches.record({ tripId: null, fix: null });
    const m = attachPhoto(lib, files, id, plain, 'jpg');
    expect(m.takenAt).toBeNull();
    expect(m.thumb).toBeNull();
  });

  it('deleting a catch removes its media rows and files, and leaves other catches alone', () => {
    const { lib, files, mediaDir } = setup();
    const gone = lib.catches.record({ tripId: null, fix: null });
    const kept = lib.catches.record({ tripId: null, fix: null });
    attachPhoto(lib, files, gone, tagged, 'jpg');
    attachPhoto(lib, files, gone, plain, 'jpg');
    const survivor = attachPhoto(lib, files, kept, tagged, 'jpg');
    expect(readdirSync(mediaDir)).toHaveLength(5);

    deleteCatch(lib, files, gone);
    expect(lib.catches.media(gone)).toEqual([]);
    expect(readdirSync(mediaDir).sort()).toEqual([survivor.file, survivor.thumb].sort());
    // Restoring the catch brings back its record, not the erased photos.
    lib.restore({ kind: 'catch', id: gone });
    expect(lib.catches.media(gone)).toEqual([]);
  });

  it('never attaches media to a deleted catch (schema trigger)', () => {
    const { lib } = setup();
    const id = lib.catches.record({ tripId: null, fix: null });
    lib.catches.remove(id);
    expect(() => lib.catches.addMedia({ catchId: id, file: 'x.jpg', thumb: null, takenAt: null })).toThrow(/deleted catch/);
  });

  it('a failed attach leaves no file behind', () => {
    const { lib, files, mediaDir } = setup();
    const id = lib.catches.record({ tripId: null, fix: null });
    lib.catches.remove(id);
    expect(() => attachPhoto(lib, files, id, tagged, 'jpg')).toThrow(/deleted catch/);
    expect(readdirSync(mediaDir)).toEqual([]);
  });

  it('sweeps files left by a crash between copy and record', () => {
    const { lib, files, mediaDir } = setup();
    const id = lib.catches.record({ tripId: null, fix: null });
    const m = attachPhoto(lib, files, id, plain, 'jpg');
    writeFileSync(join(mediaDir, 'crashed.jpg'), plain);
    expect(sweepOrphanMedia(lib, files)).toEqual(['crashed.jpg']);
    expect(readdirSync(mediaDir)).toEqual([m.file]);
  });
});

describe('originals never leave the device (this slice)', () => {
  it('media code has no share, upload or network path', () => {
    for (const file of ['src/media.ts', 'src/expoMedia.ts', 'app/catch/[id].tsx']) {
      const source = readFileSync(join(__dirname, '..', file), 'utf8');
      expect(source, file).not.toMatch(/expo-sharing|Sharing\.|\.upload\(|createUploadTask|fetch\(|XMLHttpRequest|MediaLibrary/);
    }
  });
});

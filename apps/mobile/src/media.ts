/**
 * Catch photos. Originals are private: they are copied into app storage and never leave
 * the phone. `stripExif` is the only sanitize path for any future share: it keeps the
 * image data and drops every metadata segment that can carry location or identity.
 */
import type { Library } from './db/library';

interface Segment {
  readonly marker: number;
  readonly start: number;
  /** exclusive; an SOS segment runs through its entropy-coded scan data */
  readonly end: number;
}

const isJpeg = (b: Uint8Array) => b.length >= 4 && b[0] === 0xff && b[1] === 0xd8;

/** Walks a JPEG from SOI to EOI. Throws on anything malformed or truncated. */
function* segments(b: Uint8Array): Generator<Segment> {
  if (!isJpeg(b)) throw new Error('Not a JPEG file.');
  let pos = 2;
  for (;;) {
    if (pos + 2 > b.length || b[pos] !== 0xff) throw new Error('JPEG is truncated or malformed.');
    const marker = b[pos + 1]!;
    if (marker === 0xff) {
      pos += 1; // fill byte
      continue;
    }
    if (marker === 0xd9) {
      yield { marker, start: pos, end: pos + 2 };
      return;
    }
    if (pos + 4 > b.length) throw new Error('JPEG is truncated or malformed.');
    let end = pos + 2 + ((b[pos + 2]! << 8) | b[pos + 3]!);
    if (end > b.length) throw new Error('JPEG is truncated or malformed.');
    if (marker === 0xda) {
      // Entropy data: 0xFF is followed by a stuffed 0x00 or a restart marker until the next real marker.
      while (!(b[end] === 0xff && b[end + 1] !== 0x00 && !(b[end + 1]! >= 0xd0 && b[end + 1]! <= 0xd7))) {
        if (end + 1 >= b.length) throw new Error('JPEG is truncated or malformed.');
        end += 1;
      }
    }
    yield { marker, start: pos, end };
    pos = end;
  }
}

const startsWith = (b: Uint8Array, at: number, text: string) =>
  [...text].every((ch, i) => b[at + i] === ch.charCodeAt(0));

/** Payload of the first EXIF APP1 segment (the TIFF structure), or null. */
function exifTiff(b: Uint8Array): Uint8Array | null {
  for (const s of segments(b)) {
    if (s.marker === 0xe1 && startsWith(b, s.start + 4, 'Exif\0\0')) return b.subarray(s.start + 10, s.end);
    if (s.marker === 0xda) return null;
  }
  return null;
}

interface ExifTags {
  readonly ifd0: Map<number, number>;
  readonly exif: Map<number, number>;
  readonly ifd1: Map<number, number>;
  readonly view: DataView;
  readonly le: boolean;
}

/** Tag → value offset (inline or pointed-to) per IFD. DataView throws on out-of-range reads. */
function parseTiff(t: Uint8Array): ExifTags {
  const view = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const le = startsWith(t, 0, 'II');
  if (!le && !startsWith(t, 0, 'MM')) throw new Error('bad TIFF header');
  const SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  const ifd = (at: number): { tags: Map<number, number>; next: number } => {
    const tags = new Map<number, number>();
    if (at === 0) return { tags, next: 0 };
    const n = view.getUint16(at, le);
    for (let i = 0; i < n; i++) {
      const e = at + 2 + i * 12;
      const size = (SIZES[view.getUint16(e + 2, le)] ?? 1) * view.getUint32(e + 4, le);
      tags.set(view.getUint16(e, le), size <= 4 ? e + 8 : view.getUint32(e + 8, le));
    }
    return { tags, next: view.getUint32(at + 2 + n * 12, le) };
  };
  const zeroth = ifd(view.getUint32(4, le));
  const exifAt = zeroth.tags.get(0x8769);
  return {
    ifd0: zeroth.tags,
    exif: exifAt === undefined ? new Map() : ifd(view.getUint32(exifAt, le)).tags,
    ifd1: ifd(zeroth.next).tags,
    view,
    le,
  };
}

function ascii(t: ExifTags, at: number | undefined, length: number): string | null {
  if (at === undefined) return null;
  let s = '';
  for (let i = 0; i < length; i++) {
    const c = t.view.getUint8(at + i);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

export interface PhotoInfo {
  /** camera DateTimeOriginal as ISO text (with its zone only if the camera recorded one), else null */
  readonly takenAt: string | null;
  readonly hasGps: boolean;
  /** the camera's embedded preview JPEG, itself stripped; null when the photo carries none */
  readonly thumbnail: Uint8Array | null;
}

const NO_INFO: PhotoInfo = { takenAt: null, hasGps: false, thumbnail: null };

/**
 * What the photo itself says. Unreadable or absent metadata is null, never guessed:
 * DateTime (last modified) and file dates are not a capture time.
 */
export function readPhotoInfo(b: Uint8Array): PhotoInfo {
  try {
    const tiff = isJpeg(b) ? exifTiff(b) : null;
    if (tiff === null) return NO_INFO;
    const t = parseTiff(tiff);
    const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(ascii(t, t.exif.get(0x9003), 19) ?? '');
    const zone = ascii(t, t.exif.get(0x9011), 6) ?? '';
    const takenAt =
      m === null || m[1] === '0000' ? null : `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${/^[+-]\d{2}:\d{2}$/.test(zone) ? zone : ''}`;
    const at = t.ifd1.get(0x0201);
    const len = t.ifd1.get(0x0202);
    let thumbnail: Uint8Array | null = null;
    if (at !== undefined && len !== undefined) {
      const start = t.view.getUint32(at, t.le);
      const raw = tiff.subarray(start, start + t.view.getUint32(len, t.le));
      thumbnail = isJpeg(raw) ? stripExif(raw).buffer : null;
    }
    return { takenAt, hasGps: t.ifd0.has(0x8825), thumbnail };
  } catch {
    return NO_INFO;
  }
}

/** Kept: JFIF (APP0), ICC colour profile (APP2), Adobe colour transform (APP14) and image segments. */
function keep(b: Uint8Array, s: Segment): boolean {
  if (s.marker === 0xe0 || s.marker === 0xee) return true;
  if (s.marker === 0xe2) return startsWith(b, s.start + 4, 'ICC_PROFILE\0');
  return !(s.marker >= 0xe0 && s.marker <= 0xef) && s.marker !== 0xfe;
}

function label(b: Uint8Array, s: Segment): string[] {
  if (s.marker === 0xfe) return ['comment'];
  if (s.marker === 0xe1 && startsWith(b, s.start + 4, 'Exif\0\0')) return readPhotoInfo(b).hasGps ? ['EXIF', 'GPS'] : ['EXIF'];
  if (s.marker === 0xe1 && startsWith(b, s.start + 4, 'http://ns.adobe.com/xap/1.0/')) return ['XMP'];
  return [`APP${s.marker - 0xe0}`];
}

/**
 * A share-safe copy: every APPn/COM segment outside the allowlist above and anything after
 * end-of-image (vendor trailers, extra MPF pictures) is dropped; image segments are copied
 * byte for byte. Throws rather than return a half-stripped file.
 */
export function stripExif(buffer: Uint8Array): { buffer: Uint8Array; removedFields: string[] } {
  const parts: Uint8Array[] = [buffer.subarray(0, 2)];
  const removedFields: string[] = [];
  let end = 2;
  for (const s of segments(buffer)) {
    if (keep(buffer, s)) parts.push(buffer.subarray(s.start, s.end));
    else removedFields.push(...label(buffer, s));
    end = s.end;
  }
  if (end < buffer.length) removedFields.push('trailer after end of image');
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return { buffer: out, removedFields };
}

/** Taken-at for display; a zone-less camera clock is labelled rather than assigned a zone. */
export function formatTakenAt(takenAt: string | null): string {
  if (takenAt === null) return '—';
  if (/[+-]\d{2}:\d{2}$/.test(takenAt)) return new Date(takenAt).toLocaleString();
  return `${takenAt.replace('T', ' ')} (camera clock, time zone unknown)`;
}

/** Flat private media folder; names only, so the app container can move. */
export interface MediaFiles {
  write(name: string, bytes: Uint8Array): void;
  read(name: string): Uint8Array;
  remove(name: string): void;
  list(): readonly string[];
}

/**
 * Copies a picked photo into private storage and records it. Files are written before the
 * row, so a crash leaves only an unreferenced file for `sweepOrphanMedia`.
 */
export function attachPhoto(lib: Library, files: MediaFiles, catchId: string, original: Uint8Array, ext: string) {
  const info = readPhotoInfo(original);
  const base = `${catchId}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const file = `${base}.${ext.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'}`;
  const thumb = info.thumbnail === null ? null : `${base}.thumb.jpg`;
  files.write(file, original);
  if (thumb !== null && info.thumbnail !== null) files.write(thumb, info.thumbnail);
  try {
    return lib.catches.addMedia({ catchId, file, thumb, takenAt: info.takenAt });
  } catch (e) {
    sweepOrphanMedia(lib, files);
    throw e;
  }
}

/** Deletes every file in the media folder that no attachment row references. */
export function sweepOrphanMedia(lib: Library, files: MediaFiles): readonly string[] {
  const live = new Set(lib.catches.mediaFiles());
  const orphans = files.list().filter((name) => !live.has(name));
  for (const name of orphans) files.remove(name);
  return orphans;
}

/** Deleting a catch drops its attachment rows (SQL trigger), then its files. */
export function deleteCatch(lib: Library, files: MediaFiles, id: string): void {
  lib.catches.remove(id);
  sweepOrphanMedia(lib, files);
}

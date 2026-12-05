import { isSafePackPath, parseManifest, type ChartManifest } from './manifest';
import type { PackSource } from './installer';

/**
 * Reader for the `.plotpack` archive written by tools/chartpack/archive.py: a ZIP whose
 * members are all STORED (no compression, no ZIP64), manifest.json first. Each member is
 * read by byte range, so nothing is inflated and nothing is extracted before the checks
 * below pass. The archive's structure is checked against its manifest before any copy;
 * the member hashes are checked on the staged copies by runInstall.
 */

/** Random access to the picked file. */
export interface ByteReader {
  readonly size: number;
  read(offset: number, length: number): Uint8Array;
}

/** Write side of one staged file. */
export interface ByteSink {
  write(bytes: Uint8Array): void;
  close(): void;
}

export class ArchiveError extends Error {}

interface Member {
  readonly size: number;
  readonly dataOffset: number;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const CHUNK = 1 << 20;

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;

function readExact(r: ByteReader, offset: number, length: number): Uint8Array {
  if (offset < 0 || offset + length > r.size) throw new ArchiveError('archive is truncated');
  const b = r.read(offset, length);
  if (b.length !== length) throw new ArchiveError('archive is truncated');
  return b;
}

/** Central directory of a stored ZIP: member name → byte range. Throws ArchiveError. */
export function readMembers(r: ByteReader): { readonly order: readonly string[]; readonly members: ReadonlyMap<string, Member> } {
  const tailLen = Math.min(r.size, 22 + 0xffff);
  const tail = readExact(r, r.size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tail, i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ArchiveError('not a complete archive (truncated or not a ZIP)');
  const count = u16(tail, eocd + 10);
  const cdSize = u32(tail, eocd + 12);
  const cdOffset = u32(tail, eocd + 16);
  if (count === 0xffff || cdOffset === 0xffffffff) throw new ArchiveError('ZIP64 archives are not supported');
  if (cdOffset + cdSize > r.size - tailLen + eocd) throw new ArchiveError('not a complete archive (truncated or not a ZIP)');
  const cd = readExact(r, cdOffset, cdSize);
  const order: string[] = [];
  const members = new Map<string, Member>();
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cd.length || u32(cd, p) !== CENTRAL) throw new ArchiveError('archive directory is damaged');
    const method = u16(cd, p + 10);
    const compressed = u32(cd, p + 20);
    const size = u32(cd, p + 24);
    const nameLen = u16(cd, p + 28);
    const local = u32(cd, p + 42);
    const name = new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + u16(cd, p + 30) + u16(cd, p + 32);
    if (!isSafePackPath(name)) throw new ArchiveError(`unsafe member name ${name}`);
    if (members.has(name)) throw new ArchiveError(`duplicate member ${name}`);
    if (method !== 0 || compressed !== size) throw new ArchiveError(`member ${name} is compressed; members must be stored`);
    const lh = readExact(r, local, 30);
    if (u32(lh, 0) !== LOCAL) throw new ArchiveError(`archive directory is damaged at ${name}`);
    const dataOffset = local + 30 + u16(lh, 26) + u16(lh, 28);
    if (dataOffset + size > cdOffset) throw new ArchiveError(`not a complete archive: member ${name} is cut short`);
    order.push(name);
    members.set(name, { size, dataOffset });
  }
  return { order, members };
}

/**
 * Open a picked `.plotpack`: parse its manifest and check that the members are exactly the
 * manifest's files at the listed sizes. Returns a PackSource that copies members by range.
 */
export function openArchive(label: string, reader: ByteReader, sink: (destUri: string) => ByteSink): { readonly manifest: ChartManifest; readonly source: PackSource } {
  const { order, members } = readMembers(reader);
  if (order[0] !== 'manifest.json') throw new ArchiveError('manifest.json is not the first member');
  const bytes = (name: string) => {
    const m = members.get(name)!;
    return readExact(reader, m.dataOffset, m.size);
  };
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes('manifest.json')));
  } catch (e) {
    throw new ArchiveError(`manifest.json unreadable: ${e instanceof Error ? e.message : String(e)}`);
  }
  const parsed = parseManifest(raw);
  if (!parsed.ok) throw new ArchiveError(`manifest rejected: ${parsed.errors.slice(0, 3).join('; ')}`);
  const manifest = parsed.manifest;
  const listed = new Set(manifest.files.map((f) => f.path));
  for (const name of order.slice(1)) if (!listed.has(name)) throw new ArchiveError(`unlisted member ${name}`);
  for (const f of manifest.files) {
    const m = members.get(f.path);
    if (m === undefined) throw new ArchiveError(`missing member ${f.path}`);
    if (m.size !== f.size) throw new ArchiveError(`size mismatch ${f.path}: ${m.size} != ${f.size}`);
  }
  const source: PackSource = {
    label,
    readText: async (rel) => {
      if (!members.has(rel)) throw new Error(`${rel} is not in the archive`);
      return new TextDecoder().decode(bytes(rel));
    },
    copyTo: async (rel, destUri) => {
      const m = members.get(rel);
      if (m === undefined) throw new Error(`${rel} is not in the archive`);
      const out = sink(destUri);
      try {
        for (let off = 0; off < m.size; off += CHUNK) out.write(readExact(reader, m.dataOffset + off, Math.min(CHUNK, m.size - off)));
      } finally {
        out.close();
      }
    },
  };
  return { manifest, source };
}

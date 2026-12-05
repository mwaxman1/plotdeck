import { sha1 } from './sha1';
import { t0 } from './t0';

/** Port of tools/motor_digest.py compute_digest(). Returns null when the vendor constant t0 is not available. */
export function computeSessionDigest(challenge: Uint8Array | readonly number[]): Uint8Array | null {
  if (!(challenge instanceof Uint8Array || Array.isArray(challenge)) || challenge.length !== 128) {
    throw new Error('The challenge must be exactly 128 bytes.');
  }
  for (const byte of challenge) {
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) throw new Error('The challenge must contain only bytes (0–255).');
  }
  if (t0 === null) return null;
  const buf = new Uint8Array(129);
  buf.set(challenge); // The vendor receive buffer has one spare trailing zero byte.
  const off = (buf[0]! >> 1) & 15;
  const input = new Uint8Array(119);
  input.set(buf.subarray(79, 120), 0);
  input.set(t0.subarray(off, off + 32), 41);
  input.set(buf.subarray(3, 49), 73);
  const digest = sha1(input);
  for (let i = 0; i < 20; i += 1) digest[i] = digest[i]! ^ buf[57 + i]!;
  return digest;
}

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertNoControlPayload,
  FRAME_A_BYTES,
  FRAME_B_HEAD,
  frameABytes,
  HandshakeProbe,
  lookupRecordedResponse,
  RECORDED_CHALLENGE_COUNT,
} from '../src/motor/handshake';
import { computeSessionDigest } from '../src/motor/digest';
import { sha1 } from '../src/motor/sha1';
import { t0 } from '../src/motor/t0';
import { DISABLED_MOTOR_CONTROLS, MOTOR_AUTHORITY } from '../src/motor/motorState';
import type { NativeDiagnosticEvent } from '../src/motor/observations';
import { MOTOR_CAPABILITIES } from '../src/status/capability';

const table = JSON.parse(
  readFileSync(join(__dirname, '../../../docs/test-results/protocol-replay-table.json'), 'utf8'),
) as { pairs: { challenge_hex: string; response_hex: string; observed_in: string[] }[] };

const bytes = (hex: string): readonly number[] => Array.from(Buffer.from(hex, 'hex'));

// The vendor constant is not distributed; cases that need a computed digest run only when it is supplied.
const needsT0 = t0 === null;
const digestHex = (challengeHex: string): string => Buffer.from(computeSessionDigest(bytes(challengeHex))!).toString('hex');
const mismatch = needsT0 ? /digest could not be computed/i : /exactly match the computed response/i;
/** The table holds the 128-byte challenge BODY; on the wire it arrives as a type=4 frame. */
const challengeFrame = (i: number) => frameBytes(0x04, bytes(table.pairs[i]!.challenge_hex));

function chunk(epoch: number, address: string, payload: ArrayLike<number>): NativeDiagnosticEvent {
  return { kind: 'chunk', epoch, address, bytes: Array.from(payload) };
}

const sent = (epoch: number, frame: 'handshake-empty' | 'handshake-response', payload: readonly number[]): NativeDiagnosticEvent =>
  ({ kind: 'sent', epoch, address: 'AA:BB:CC:DD:EE:FF', frame, bytes: payload });

function frameBytes(type: number, body: readonly number[]): number[] {
  const len = body.length;
  return [0x50, type, len & 0xff, (len >> 8) & 0xff, ...body];
}

function readyProbe(challengeHex: string): HandshakeProbe {
  const probe = new HandshakeProbe(() => 0);
  probe.observe({ kind: 'phase', epoch: 1, address: 'AA:BB:CC:DD:EE:FF', phase: 'connecting', reason: null });
  probe.observe(sent(1, 'handshake-empty', frameABytes()));
  probe.observe(chunk(1, 'AA:BB:CC:DD:EE:FF', frameBytes(0x04, bytes(challengeHex))));
  return probe;
}

describe('WP-05c computed digest', () => {
  it.skipIf(needsT0)('all 10 recorded pairs reproduce through computeSessionDigest', () => {
    expect(table.pairs).toHaveLength(10);
    for (const pair of table.pairs) {
      expect(digestHex(pair.challenge_hex), pair.challenge_hex).toBe(pair.response_hex);
    }
  });

  it.each([
    ['', 'da39a3ee5e6b4b0d3255bfef95601890afd80709'],
    ['abc', 'a9993e364706816aba3e25717850c26c9cd0d89d'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '84983e441c3bd26ebaae4aa1f95129e5e54670f1'],
    ['a'.repeat(1000000), '34aa973cd4c4daa4f61eeb2bdbad27316534016f'],
  ])('SHA-1 NIST vector %#', (message, expected) => {
    expect(Buffer.from(sha1(new Uint8Array(Buffer.from(message, 'ascii')))).toString('hex')).toBe(expected);
  });

  it('the vendor constant is not distributed, so no digest is computed', () => {
    expect(t0).toBeNull();
    expect(computeSessionDigest(new Uint8Array(128))).toBeNull();
  });

  it.each([127, 129])('rejects a %i-byte challenge', (length) => {
    expect(() => computeSessionDigest(new Uint8Array(length))).toThrow(/exactly 128 bytes/);
  });
});

describe('WP-05c handshake templates and replay table', () => {
  it('Frame A is exactly 50 04 00 00', () => {
    expect(frameABytes()).toEqual([0x50, 0x04, 0x00, 0x00]);
    expect(FRAME_A_BYTES).toEqual([0x50, 0x04, 0x00, 0x00]);
  });

  it.skipIf(needsT0)('Frame B is exactly 50 04 14 00 + the computed 20 bytes, for every committed pair', () => {
    expect(FRAME_B_HEAD).toEqual([0x50, 0x04, 0x14, 0x00]);
    table.pairs.forEach((pair) => {
      const probe = readyProbe(pair.challenge_hex);
      expect(probe.state().digestComputed).toBe(true);
      expect(probe.state().challengeRecordedMatch).toBe(true);
      expect(probe.frameBBytes(digestHex(pair.challenge_hex))).toEqual([...FRAME_B_HEAD, ...bytes(pair.response_hex)]);
    });
  });

  it('Frame B is refused when the digest is absent, not 20 bytes, not hex, or not the computed response', () => {
    const probe = readyProbe(table.pairs[0]!.challenge_hex);
    for (const bad of [
      '', // absent
      '1b1d071ed59021bc2752c90f6987eff5ff01ac', // 19 bytes
      '1b1d071ed59021bc2752c90f6987eff5ff01acc1ff', // 21 bytes
      '1b1d071ed59021bc2752c90f6987eff5ff01aczz', // not hex
      '0000000000000000000000000000000000000000', // zero-filled
      '02030405060708090a0b0c0d0e0f101112131415', // invented 20 bytes
    ]) {
      expect(() => probe.frameBBytes(bad)).toThrow(mismatch);
    }
    // Novel challenges have no recorded response; computation supplies the response.
    expect(lookupRecordedResponse('00'.repeat(128))).toBeNull();
  });

  it.skipIf(needsT0)('refuses a digest with one flipped hex nibble', () => {
    const challenge = table.pairs[0]!.challenge_hex;
    const digest = digestHex(challenge);
    const flipped = (parseInt(digest[0]!, 16) ^ 1).toString(16) + digest.slice(1);
    const probe = readyProbe(challenge);
    expect(() => probe.frameBBytes(flipped)).toThrow(/exactly match the computed response/i);
    expect(probe.frameBBytes(digest)).toEqual([...FRAME_B_HEAD, ...bytes(digest)]);
  });

  it.skipIf(needsT0)('refuses a digest computed for a different challenge', () => {
    const digest = digestHex(table.pairs[1]!.challenge_hex);
    expect(digest).not.toBe(digestHex(table.pairs[0]!.challenge_hex));
    expect(() => readyProbe(table.pairs[0]!.challenge_hex).frameBBytes(digest)).toThrow(/exactly match the computed response/i);
  });

  it.skipIf(needsT0)('Frame B requires Frame A to have been sent first in the epoch (probe state)', () => {
    const probe = new HandshakeProbe(() => 0);
    const digest = digestHex(table.pairs[0]!.challenge_hex);
    expect(probe.state().refusalB).toMatch(/no connected diagnostic session/i);
    expect(() => probe.frameBBytes(digest)).toThrow(/no connected diagnostic session/i);
    probe.observe({ kind: 'phase', epoch: 1, address: 'AA:BB:CC:DD:EE:FF', phase: 'connecting', reason: null });
    expect(probe.state().refusalB).toMatch(/requires the empty handshake frame/i);
    expect(() => probe.frameBBytes(digest)).toThrow(/requires the empty handshake frame/i);
    probe.observe(sent(1, 'handshake-empty', frameABytes()));
    const state = probe.state();
    expect(state.frameASent).toBe(true);
    expect(state.refusalA).toMatch(/already sent/i);
    expect(state.refusalB).toMatch(/no 128-byte type=4 challenge/); // nothing sent without a seen challenge
    expect(() => probe.frameBBytes(digest)).toThrow(/no 128-byte type=4 challenge/);
    probe.observe({ kind: 'phase', epoch: 2, address: 'AA:BB:CC:DD:EE:FF', phase: 'connecting', reason: null });
    probe.observe(chunk(2, 'AA:BB:CC:DD:EE:FF', challengeFrame(0)));
    expect(probe.state().digestComputed).toBe(true);
    expect(probe.state().challengeRecordedMatch).toBe(true);
    expect(() => probe.frameBBytes(digest)).toThrow(/requires the empty handshake frame/i);
  });

  it.skipIf(needsT0)('a second send in the same epoch is refused, not queued; a fresh epoch re-enables exactly one more', () => {
    const probe = new HandshakeProbe(() => 0);
    probe.observe({ kind: 'phase', epoch: 1, address: 'AA:BB:CC:DD:EE:FF', phase: 'connecting', reason: null });
    probe.observe(sent(1, 'handshake-empty', frameABytes()));
    // Frame A is consumed for this epoch.
    expect(probe.state().refusalA).toMatch(/at most one per epoch/i);
    // A byte-exact recorded challenge arrives; Frame B becomes eligible exactly once.
    probe.observe(chunk(1, 'AA:BB:CC:DD:EE:FF', challengeFrame(0)));
    expect(probe.state().digestComputed).toBe(true);
    expect(probe.state().challengeRecordedMatch).toBe(true);
    const digest = digestHex(table.pairs[0]!.challenge_hex);
    probe.observe(sent(1, 'handshake-response', probe.frameBBytes(digest)));
    const afterSecond = probe.state();
    expect(afterSecond.frameBSent).toBe(true);
    expect(afterSecond.refusalB).toMatch(/already sent.*at most one per epoch/i);
    expect(() => probe.frameBBytes(digest)).toThrow(/already sent.*at most one per epoch/i);
    // A fresh connection epoch resets exactly one Frame A and one Frame B.
    probe.observe({ kind: 'phase', epoch: 2, address: 'AA:BB:CC:DD:EE:FF', phase: 'connecting', reason: null });
    const fresh = probe.state();
    expect(fresh.frameASent).toBe(false);
    expect(fresh.frameBSent).toBe(false);
    expect(fresh.digestComputed).toBe(false);
    expect(fresh.digestHex).toBeNull();
    expect(fresh.challengeRecordedMatch).toBe(false);
    expect(fresh.refusalA).toBeNull();
    expect(fresh.refusalB).toMatch(/requires the empty handshake frame/i);
    probe.observe(sent(2, 'handshake-empty', frameABytes()));
    probe.observe(chunk(2, 'AA:BB:CC:DD:EE:FF', challengeFrame(0)));
    probe.observe(sent(2, 'handshake-response', probe.frameBBytes(digest)));
    expect(probe.state().frameBSent).toBe(true);
    expect(() => probe.frameBBytes(digest)).toThrow(/already sent/i);
  });
});

describe('WP-05c challenge handling', () => {
  function probeOnEpoch(now: () => number): HandshakeProbe {
    const probe = new HandshakeProbe(now);
    probe.observe({ kind: 'phase', epoch: 3, address: 'AA:BB:CC:DD:EE:FF', phase: 'connecting', reason: null });
    probe.observe({ kind: 'phase', epoch: 3, address: 'AA:BB:CC:DD:EE:FF', phase: 'connected-read-only', reason: null });
    return probe;
  }

  it('the full receive transcript is kept with monotonic timestamps, and a 128-byte type=4 challenge is recognised', () => {
    let tick = 0;
    const probe = probeOnEpoch(() => (tick += 3));
    probe.observe(chunk(3, 'AA:BB:CC:DD:EE:FF', challengeFrame(1)));
    const state = probe.state();
    expect(state.challengeSeen).toBe(true);
    expect(state.digestComputed).toBe(!needsT0);
    expect(state.digestHex).toBe(needsT0 ? null : digestHex(table.pairs[1]!.challenge_hex));
    expect(state.challengeRecordedMatch).toBe(true);
    expect(state.challengeHex).toBe(table.pairs[1]!.challenge_hex.toLowerCase());
    expect(state.bytesReceived).toBe(132);
    expect(state.transcript.length).toBe(1);
    expect(state.transcript[0]).toMatchObject({ tMonotonicMs: 3, dir: 'received' });
  });

  it.skipIf(needsT0)('a novel challenge is answerable without a replay-table match', () => {
    const probe = probeOnEpoch(() => 0);
    probe.observe(sent(3, 'handshake-empty', frameABytes()));
    probe.observe(chunk(3, 'AA:BB:CC:DD:EE:FF', frameBytes(0x04, Array.from({ length: 128 }, (_, i) => (i * 7 + 3) % 256))));
    const state = probe.state();
    expect(state.challengeSeen).toBe(true);
    expect(state.digestComputed).toBe(true);
    expect(state.challengeRecordedMatch).toBe(false);
    expect(state.frameBSent).toBe(false);
    expect(state.refusalB).toBeNull();
    expect(lookupRecordedResponse(state.challengeHex!)).toBeNull();
    const digest = digestHex(state.challengeHex!);
    expect(state.digestHex).toBe(digest);
    expect(probe.frameBBytes(digest)).toEqual([...FRAME_B_HEAD, ...bytes(digest)]);
    probe.observe(sent(3, 'handshake-response', probe.frameBBytes(digest)));
    expect(probe.state().frameBSent).toBe(true);
  });

  it.skipIf(!needsT0)('without the vendor constant Frame B is refused for a non-recorded challenge (fail closed)', () => {
    const probe = probeOnEpoch(() => 0);
    probe.observe(sent(3, 'handshake-empty', frameABytes()));
    probe.observe(chunk(3, 'AA:BB:CC:DD:EE:FF', frameBytes(0x04, Array.from({ length: 128 }, (_, i) => (i * 7 + 3) % 256))));
    const state = probe.state();
    expect(state.challengeSeen).toBe(true);
    expect(state.challengeRecordedMatch).toBe(false);
    expect(state.digestComputed).toBe(false);
    expect(state.refusalB).toMatch(/digest could not be computed/i);
    expect(() => probe.frameBBytes('00'.repeat(20))).toThrow(/digest could not be computed/i);
    expect(state.frameBSent).toBe(false);
  });

  it('a type=2 or type=3 frame after the challenge marks streaming followed', () => {
    const probe = probeOnEpoch(() => 0);
    probe.observe(chunk(3, 'AA:BB:CC:DD:EE:FF', challengeFrame(2)));
    probe.observe(chunk(3, 'AA:BB:CC:DD:EE:FF', frameBytes(0x03, Array.from({ length: 20 }, (_, i) => i))));
    const state = probe.state();
    expect(state.streamingFollowed).toBe(true);
    expect(state.bytesReceived).toBe(156);
  });

  it.skipIf(needsT0)('Frame A, matched challenge, Frame B: one full pass, transcript records every direction', () => {
    const probe = new HandshakeProbe(() => 0);
    probe.observe({ kind: 'phase', epoch: 5, address: 'AA:BB:CC:DD:EE:FF', phase: 'connecting', reason: null });
    probe.observe(sent(5, 'handshake-empty', frameABytes()));
    probe.observe(chunk(5, 'AA:BB:CC:DD:EE:FF', challengeFrame(0)));
    probe.observe(sent(5, 'handshake-response', probe.frameBBytes(digestHex(table.pairs[0]!.challenge_hex))));
    const state = probe.state();
    expect(state.frameASent).toBe(true);
    expect(state.frameBSent).toBe(true);
    expect(state.bytesSent).toBe(28);
    expect(state.bytesReceived).toBe(132);
    expect(state.transcript.map((entry) => entry.dir)).toEqual(['sent', 'received', 'sent']);
    expect(state.transcript.filter((entry) => entry.dir === 'sent').map((entry) => entry.bytes.length)).toEqual([4, 24]);
  });

  it('events from a stale epoch never touch the current probe epoch', () => {
    const probe = new HandshakeProbe(() => 0);
    probe.observe({ kind: 'phase', epoch: 7, address: 'AA:BB:CC:DD:EE:FF', phase: 'connecting', reason: null });
    probe.observe(sent(6, 'handshake-empty', frameABytes()));
    probe.observe(chunk(6, 'AA:BB:CC:DD:EE:FF', challengeFrame(0)));
    const state = probe.state();
    expect(state.frameASent).toBe(false);
    expect(state.challengeSeen).toBe(false);
    expect(state.digestComputed).toBe(false);
    expect(state.digestHex).toBeNull();
    expect(state.challengeRecordedMatch).toBe(false);
  });
});

describe('WP-05c mutation guard: no control payload can ever be emitted', () => {
  const buttonCodes = [0x11, 0x22, 0x33, 0x44, 0x55, 0x69, 0x99, 0xbb];
  const pollBody = [0x50, 0x01, 0x08, 0x00, 0x03, 0x15, 0xf1, 0x00, 0x00, 0x00, 0x00, 0x6f];

  it('every button frame shape (50 01 08 00 <seq> 15 <C> …) is refused before any wire write', () => {
    for (const code of buttonCodes) {
      const button = [0x50, 0x01, 0x08, 0x00, 0x03, 0x15, code, 0x00, 0x00, 0x00, 0x00, 0x6f];
      expect(() => assertNoControlPayload(button)).toThrow(/button\/poll body sequence|only the two handshake templates/i);
    }
  });

  it('the 15 f1 poll body is refused, and control bytes cannot be smuggled into a template shape', () => {
    // A 12-byte button-frame body is non-template, so it is refused outright before adjacency runs.
    expect(() => assertNoControlPayload(pollBody)).toThrow(/only the two handshake templates/i);
    // The adjacency clause itself: a template-shaped buffer whose body carries 15 f1 / 15 <code>.
    for (const follower of [0xf1, 0x11, 0x99]) {
      const smuggled = [...FRAME_B_HEAD, ...Array.from({ length: 20 }, (_, i) => (i === 1 ? 0x15 : i === 2 ? follower : 0x00))];
      expect(() => assertNoControlPayload(smuggled)).toThrow(new RegExp(`15 ${follower.toString(16)} button/poll body sequence`));
    }
    expect(() => assertNoControlPayload([...FRAME_A_BYTES, 0x15, 0xf1])).toThrow(/only the two handshake templates/i);
    // Shape validation alone cannot bind a digest to the received challenge.
    expect(() => assertNoControlPayload([...FRAME_B_HEAD, ...Array.from({ length: 20 }, () => 0x01)])).not.toThrow();
    const probe = readyProbe(table.pairs[0]!.challenge_hex);
    expect(() => probe.frameBBytes('0000000000000000000000000000000000000000')).toThrow(mismatch);
  });

  it('a non-template buffer of any length is refused before the adjacency check can even run', () => {
    expect(() => assertNoControlPayload([0x50, 0x01, 0x0a, 0x00])).toThrow(/only the two handshake templates/i);
    expect(() => assertNoControlPayload([0x50, 0x04, 0x14, 0x00, 0x01])).toThrow(/only the two handshake templates/i);
    expect(() => assertNoControlPayload([0x50, 0x01, 0x00, 0x00])).toThrow(/only the two handshake templates/i);
  });

  it('the templates themselves and every committed replay frame pass the guard (no false positive)', () => {
    expect(() => assertNoControlPayload(frameABytes())).not.toThrow();
    if (needsT0) return;
    table.pairs.forEach((pair) => {
      const frameB = readyProbe(pair.challenge_hex).frameBBytes(digestHex(pair.challenge_hex));
      expect(frameB.slice(0, 4)).toEqual(FRAME_B_HEAD);
      expect(frameB).toHaveLength(24);
      expect(() => assertNoControlPayload(frameB)).not.toThrow();
    });
  });

  it('the guard cannot be bypassed: both producers assert before returning, and they are the only producers', async () => {
    const handshakeSource = readFileSync(join(__dirname, '../src/motor/handshake.ts'), 'utf8');
    expect(handshakeSource).toMatch(/const frame = \[\.\.\.FRAME_A_BYTES\];\s*\n\s*assertNoControlPayload\(frame\);/);
    expect(handshakeSource.match(/assertNoControlPayload\(frame\)/g)?.length).toBe(2);
  });
});

describe('WP-05c surface, capability and table integrity', () => {
  const wrapper = readFileSync(join(__dirname, '../modules/plotdeck-motor-diagnostics/index.ts'), 'utf8');
  const ui = readFileSync(join(__dirname, '../app/boat/motor-diagnostics.tsx'), 'utf8');

  it('the module exposes no API that accepts arbitrary bytes', () => {
    // The only send function takes (address, service, digestHex|null) — no byte-array param anywhere.
    expect(wrapper).not.toMatch(/(number\[\]|ArrayBuffer|Uint8Array|bytes\b\s*:)/);
    expect(wrapper).toContain('digestHex: string | null');
    expect(wrapper).toContain('/^([0-9a-f]{40})$/i');
  });

  it('the operator affordance states the bytes and the first non-read-only action; nothing sends without a tap', () => {
    expect(ui).toContain('This transmits bytes to the motor');
    expect(ui).toContain('first non-read-only action in this build');
    // The computed response needs the operator's tap and native Frame A echo.
    expect(ui).toMatch(/!hand\.armed \|\| hand\.frameBSent \|\| !hand\.digestComputed/);
    expect(ui).toContain('probe.current.frameBBytes(digest)');
    expect(ui).not.toMatch(/if\s*\([^\n]*hand\.challengeRecordedMatch/);
  });

  it('capability status is unchanged: motor transport stays NOT BUILT', () => {
    expect(MOTOR_CAPABILITIES.find((row) => row.label === 'Motor command transport')?.status).toBe('NOT BUILT');
    const capability = readFileSync(join(__dirname, '../src/status/capability.ts'), 'utf8');
    expect(capability).toContain("{ label: 'Motor command transport', status: 'NOT BUILT', link: 'not connected' }");
  });

  it('the PROP STATE word is still UNKNOWN and the disabled controls are untouched', () => {
    const motorState = readFileSync(join(__dirname, '../src/motor/motorState.ts'), 'utf8');
    expect(motorState).toContain("PROP_STATE = 'UNKNOWN'");
    expect(motorState).toContain("action: 'Stop motor'");
    expect(MOTOR_AUTHORITY).toBe('NONE/UNVERIFIED');
    expect(DISABLED_MOTOR_CONTROLS.map((control) => control.action)).toEqual([
      'Pair with motor', 'Steer left / steer right', 'Speed up / speed down', 'Prop on / off', 'Stop motor',
    ]);
    // The disabled rows stayed on the Motor panel when diagnostics moved to their own route (D3).
    const panel = readFileSync(join(__dirname, '../app/boat/motor.tsx'), 'utf8');
    expect(panel).toContain('<DisabledRow');
    expect(panel).toContain('DISABLED_MOTOR_CONTROLS.map');
  });

  it('the loaded replay table equals the committed docs file: 128-byte challenges, 20-byte responses', () => {
    expect(RECORDED_CHALLENGE_COUNT).toBe(table.pairs.length);
    expect(table.pairs.length).toBeGreaterThan(0);
    for (const pair of table.pairs) {
      expect(pair.challenge_hex).toMatch(/^[0-9a-f]{256}$/);
      expect(pair.response_hex).toMatch(/^[0-9a-f]{40}$/);
    }
    // Independent challenge bytes each map to the committed, byte-identical response.
    for (const pair of table.pairs) {
      expect(lookupRecordedResponse(pair.challenge_hex.toUpperCase())).toBe(pair.response_hex.toLowerCase());
    }
  });

  it('the UI surfaces bytes sent/received, challenge seen and streaming followed from the monotonic transcript', () => {
    expect(ui).toContain('Bytes sent (native)');
    expect(ui).toContain('Streaming followed');
    expect(ui).toContain('Challenge seen');
    expect(ui).toContain('bytesSentTotal');
  });
});

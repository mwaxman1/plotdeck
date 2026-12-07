import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FrameDecoder, RECEIVED_FRAME_SHAPES, type DecodeResult } from '../src/motor/frames';
import { REPLAY_RUNS } from '../src/motor/motorState';
import { DiagnosticSession, type NativeDiagnosticEvent } from '../src/motor/observations';

const root = join(__dirname, '../../..');
const profile = JSON.parse(readFileSync(join(root, 'docs/test-results/protocol-profile.json'), 'utf8')) as {
  frameGrammar: { observedShapes: Record<string, number> };
  evidence: { tapLog: string };
};

// Received shapes only: a state report (0x02, 1 byte) and a heartbeat (0x03, 20 bytes).
const STATE = [0x50, 0x02, 0x01, 0x00, 0x03];
const HEARTBEAT = [0x50, 0x03, 0x14, 0x00, ...Array.from({ length: 20 }, (_, i) => i)];
const ADDR = 'F4:60:77:00:00:01';

const frames = (results: DecodeResult[]) =>
  results.flatMap((r) => (r.kind === 'frame' ? [[r.frame.type, r.frame.length, r.frame.identicalToPrevious]] : []));

describe('stream framing decoder', () => {
  it('reassembles a frame split across arbitrary chunks, down to single bytes', () => {
    const decoder = new FrameDecoder();
    const out: DecodeResult[] = [];
    for (const byte of HEARTBEAT) out.push(...decoder.push([byte]));
    expect(frames(out)).toEqual([[0x03, 20, false]]);
    expect(decoder.buffered).toBe(0);
    const split = new FrameDecoder();
    expect(split.push(HEARTBEAT.slice(0, 2))).toEqual([]);
    expect(split.push(HEARTBEAT.slice(2, 9))).toEqual([]);
    expect(split.buffered).toBe(9);
    expect(frames(split.push(HEARTBEAT.slice(9)))).toEqual([[0x03, 20, false]]);
  });

  it('separates coalesced frames delivered in one chunk and keeps a trailing partial frame', () => {
    const decoder = new FrameDecoder();
    const chunk = [...STATE, ...HEARTBEAT, ...STATE, ...HEARTBEAT.slice(0, 5)];
    expect(frames(decoder.push(chunk))).toEqual([[0x02, 1, false], [0x03, 20, false], [0x02, 1, false]]);
    expect(decoder.buffered).toBe(5);
    expect(frames(decoder.push(HEARTBEAT.slice(5)))).toEqual([[0x03, 20, false]]);
  });

  it('surfaces identical repeats as uncertain instead of dropping or merging them', () => {
    const decoder = new FrameDecoder();
    const out = decoder.push([...STATE, ...STATE, ...HEARTBEAT, ...HEARTBEAT]);
    expect(frames(out)).toEqual([[0x02, 1, false], [0x02, 1, true], [0x03, 20, false], [0x03, 20, true]]);
    expect(out.every((r) => r.kind === 'frame' && r.frame.sequence === 'unknown')).toBe(true);
  });

  it('rejects a length that disagrees with the audited shape with a typed error, then stays desynced', () => {
    const decoder = new FrameDecoder();
    const out = decoder.push([...STATE, 0x50, 0x03, 0xff, 0xff, 1, 2, 3]);
    expect(frames(out)).toEqual([[0x02, 1, false]]);
    const error = out.find((r) => r.kind === 'error');
    expect(error?.kind === 'error' && error.error.code).toBe('malformed-length');
    expect(decoder.desynced?.code).toBe('malformed-length');
    // No guessed resynchronisation: a valid frame after the error is not decoded this epoch.
    expect(decoder.push(STATE)).toEqual([]);
  });

  it('rejects a bad start byte and every shape not observed from the motor, including the phone-sent type', () => {
    const codeOf = (bytes: number[]) => {
      const r = new FrameDecoder().push(bytes)[0];
      return r?.kind === 'error' ? r.error.code : null;
    };
    expect(codeOf([0xd9, 0xff])).toBe('bad-magic');
    expect(codeOf([0x50, 0x01, 0x08, 0x00])).toBe('unobserved-type');
    expect(codeOf([0x50, 0x02, 0x02, 0x00])).toBe('malformed-length');
  });

  it('accepted shapes equal the received shapes in the audited profile', () => {
    const received = Object.keys(profile.frameGrammar.observedShapes)
      .filter((key) => key.startsWith('rcvd|'))
      .map((key) => key.split('|').slice(1))
      .map(([type, length]) => [Number(type), Number(length)]);
    expect(Object.entries(RECEIVED_FRAME_SHAPES).map(([t, n]) => [Number(t), n]).sort()).toEqual(received.sort());
  });
});

describe('diagnostic session observations', () => {
  const phase = (epoch: number, next: 'connecting' | 'connected-read-only' | 'teardown' | 'disconnected', reason: string | null = null, address = ADDR): NativeDiagnosticEvent => ({
    kind: 'phase',
    epoch,
    address,
    phase: next,
    reason,
  });
  const chunk = (epoch: number, bytes: number[], address = ADDR): NativeDiagnosticEvent => ({ kind: 'chunk', epoch, address, bytes });
  const connected = (epoch = 1) => {
    const s = new DiagnosticSession();
    s.select(ADDR);
    s.observe(phase(epoch, 'connecting'));
    s.observe(phase(epoch, 'connected-read-only'));
    return s;
  };

  it('rejects events from a device other than the one the operator selected', () => {
    const s = connected();
    expect(s.observe(chunk(1, STATE, 'F4:60:77:00:00:02'))).toEqual([{ kind: 'dropped', epoch: 1, reason: 'wrong-device' }]);
    expect(s.observe(chunk(1, STATE, ADDR.toLowerCase()))[0]?.kind).toBe('frame');
    expect(s.summary().dropped).toEqual({ 'wrong-device': 1 });
    const unselected = new DiagnosticSession();
    expect(unselected.observe(phase(1, 'connecting'))[0]).toMatchObject({ reason: 'wrong-device' });
  });

  it('drops stale-epoch events after a reconnect and starts the new epoch with a fresh decoder', () => {
    const s = connected(1);
    s.observe(chunk(1, HEARTBEAT.slice(0, 6))); // half a frame left from epoch 1
    s.observe(phase(1, 'teardown', 'remote closed the stream'));
    s.observe(phase(1, 'disconnected', 'remote closed the stream'));
    expect(s.observe(phase(2, 'connecting'))[0]).toMatchObject({ kind: 'phase', epoch: 2 });
    s.observe(phase(2, 'connected-read-only'));
    expect(s.observe(chunk(1, HEARTBEAT.slice(6)))).toEqual([{ kind: 'dropped', epoch: 1, reason: 'stale-epoch' }]);
    expect(s.observe(phase(1, 'disconnected'))[0]).toMatchObject({ reason: 'stale-epoch' });
    expect(s.observe(chunk(3, STATE))[0]).toMatchObject({ reason: 'unannounced-epoch' });
    expect(s.observe(chunk(2, STATE))[0]).toMatchObject({ kind: 'frame', epoch: 2 });
    expect(s.summary()).toMatchObject({ epoch: 2, phase: 'connected-read-only', frames: 1, bufferedBytes: 0, teardownReason: null });
  });

  it('records a canceled connect as teardown with its reason and ignores bytes outside a connection', () => {
    const s = new DiagnosticSession();
    s.select(ADDR);
    s.observe(phase(4, 'connecting'));
    expect(s.observe(chunk(4, STATE))[0]).toMatchObject({ reason: 'not-connected' });
    s.observe(phase(4, 'teardown', 'operator canceled connect'));
    s.observe(phase(4, 'disconnected', 'operator canceled connect'));
    expect(s.summary()).toMatchObject({ phase: 'disconnected', teardownReason: 'operator canceled connect', frames: 0 });
    expect(s.observe(phase(4, 'connected-read-only'))[0]).toMatchObject({ reason: 'invalid-transition' });
  });

  it('carries a decode error into the summary without inventing frames', () => {
    const s = connected();
    const out = s.observe(chunk(1, [...STATE, 0x50, 0x02, 0x09, 0x00]));
    expect(out.map((o) => o.kind)).toEqual(['frame', 'decode-error']);
    expect(s.summary()).toMatchObject({ frames: 1, framesByType: { '0x02': 1 } });
    expect(s.summary().decodeError?.code).toBe('malformed-length');
  });
});

describe('capture replay is tied to the evidence files', () => {
  it('the tap log hash in the profile matches evidence/tap_log.jsonl', () => {
    const log = readFileSync(join(root, 'evidence/tap_log.jsonl'));
    expect(createHash('sha256').update(log).digest('hex')).toBe(profile.evidence.tapLog);
  });

  it('replay runs list the labelled taps of the map and verify runs in capture order', () => {
    const taps = readFileSync(join(root, 'evidence/tap_log.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { run: string; control: string });
    const run = (name: string) => taps.filter((t) => t.run === name).map((t) => t.control);
    expect(REPLAY_RUNS.map((r) => r.taps.map((t) => t.label))).toEqual([run('map'), run('verify')]);
  });
});

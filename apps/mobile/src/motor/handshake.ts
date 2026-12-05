/**
 * WP-05c — bounded session-handshake probe. The only outbound bytes are the two
 * observed templates, guarded against control payloads:
 *
 *   Frame A (empty handshake): 50 04 00 00
 *   Frame B (computed response): 50 04 14 00 <20-byte digest>
 *
 * Frame B must match computeSessionDigest() for this epoch's received challenge.
 * The replay table is provenance only. No button frame or poll body is producible.
 */
import replayTableJson from '../../../../docs/test-results/protocol-replay-table.json';
import { computeSessionDigest } from './digest';
import { RECEIVED_FRAME_SHAPES } from './frames';
import type { NativeDiagnosticEvent } from './observations';

/** Raw committed table shapes, exactly as stored in docs/test-results/protocol-replay-table.json. */
interface ReplayTableRow {
  readonly challenge_hex: string;
  readonly response_hex: string;
  readonly observed_in: readonly string[];
}

const rows: readonly ReplayTableRow[] = replayTableJson.pairs;

const RESPONSE_LENGTH = 20;

/** Frame A — the empty handshake the phone must speak first (fn 946 in ipilot.btsnoop). */
export const FRAME_A_BYTES: readonly number[] = [0x50, 0x04, 0x00, 0x00];
/** Frame B — header only; the computed 20 digest bytes are appended. */
export const FRAME_B_HEAD: readonly number[] = [0x50, 0x04, 0x14, 0x00];

const DIGEST = /^[0-9a-f]{40}$/;

const recorded = new Map<string, string>(
  rows.map((row) => [row.challenge_hex.toLowerCase(), row.response_hex.toLowerCase()]),
);

export const RECORDED_CHALLENGE_COUNT = recorded.size;

/** Looks up a lowercase 128-byte challenge hex among the committed pairs; null when unmatched. */
export function lookupRecordedResponse(challengeHex: string): string | null {
  const digest = recorded.get(challengeHex.toLowerCase());
  if (digest === undefined) return null;
  if (!DIGEST.test(digest)) throw new Error('The committed replay table has a malformed response.');
  return digest;
}

function hexOf(bytes: readonly number[] | Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The audited button identities and the idle poll value are never outbound bytes. */
const BUTTON_CODES: readonly number[] = [0x11, 0x22, 0x33, 0x44, 0x55, 0x69, 0x99, 0xbb];
const IDLE_POLL_VALUE = 0xf1;

/**
 * Mutation guard. Refuses any buffer that is not byte-for-byte one of the two templates, and
 * any buffer that contains the `15 <C>` button-frame body adjacency (protocol.md: byte 2 of a
 * type-01 body is `15` followed by the button code, or `15 f1` for the routine poll).
 */
export function assertNoControlPayload(frame: readonly number[]): void {
  const isFrameA = frame.length === FRAME_A_BYTES.length && FRAME_A_BYTES.every((b, i) => frame[i] === b);
  const isFrameB = frame.length === 24 && FRAME_B_HEAD.every((b, i) => frame[i] === b);
  if (!isFrameA && !isFrameB) {
    throw new Error(`Refused outbound buffer: only the two handshake templates may be sent (got ${frame.length} bytes, ${hexOf(frame.slice(0, 4))}…).`);
  }
  if (frame[1] !== 0x04) throw new Error('Refused outbound buffer: type must be 0x04; no button frame can be produced.');
  for (let i = 0; i < frame.length - 1; i += 1) {
    if (frame[i] === 0x15) {
      const next = frame[i + 1]!;
      if (next === IDLE_POLL_VALUE || BUTTON_CODES.includes(next)) {
        throw new Error(`Refused outbound buffer: it contains the 15 ${next.toString(16)} button/poll body sequence.`);
      }
    }
  }
}

/** Frame A, asserted. The only four bytes this build can ever transmit unsolicited. */
export function frameABytes(): readonly number[] {
  const frame = [...FRAME_A_BYTES];
  assertNoControlPayload(frame);
  return frame;
}

export interface TranscriptEntry {
  /** Monotonic milliseconds (injectable clock; defaults to performance.now). */
  readonly tMonotonicMs: number;
  readonly dir: 'sent' | 'received';
  readonly bytes: readonly number[];
}

export interface HandshakeState {
  readonly epoch: number | null;
  readonly armed: boolean;
  readonly frameASent: boolean;
  readonly frameBSent: boolean;
  /** Why another send is refused this epoch; null when that frame may still be sent once. */
  readonly refusalA: string | null;
  readonly refusalB: string | null;
  readonly bytesSent: number;
  readonly bytesReceived: number;
  readonly transcript: readonly TranscriptEntry[];
  readonly challengeSeen: boolean;
  readonly challengeHex: string | null;
  readonly digestComputed: boolean;
  readonly digestHex: string | null;
  /** Provenance only; never a permission signal. */
  readonly challengeRecordedMatch: boolean;
  /** True when a type=2 / type=3 frame was received after the challenge in the same epoch. */
  readonly streamingFollowed: boolean;
  readonly transcriptError: string | null;
}

const NOT_CONNECTED = 'No connected diagnostic session in this epoch.';

/**
 * Per-epoch state and receive transcript for the handshake probe, fed the same native events
 * as DiagnosticSession. It never writes; it decides whether Frame A / Frame B may still be
 * sent once (mirroring the native one-shot discipline the native module enforces).
 */
export class HandshakeProbe {
  private nowMs: () => number;
  private epoch: number | null = null;
  private armed = false;
  private frameASent = false;
  private frameBSent = false;
  private bytesSent = 0;
  private bytesReceived = 0;
  private transcript: TranscriptEntry[] = [];
  private challengeSeen = false;
  private challengeHex: string | null = null;
  private challenge: readonly number[] | null = null;
  private digestHex: string | null = null;
  private challengeRecordedMatch = false;
  private streamingAfter = false;
  private pending: number[] = [];
  private parseLost: string | null = null;

  constructor(nowMs: () => number = () => performance.now()) {
    this.nowMs = nowMs;
  }

  state(): HandshakeState {
    const notConnected = this.epoch === null ? NOT_CONNECTED : null;
    const refusalA = notConnected ?? (this.frameASent ? 'The empty handshake frame (Frame A) was already sent in this connection epoch; at most one per epoch.' : null);
    const refusalB =
      notConnected ??
      (this.frameBSent
        ? 'The computed response (Frame B) was already sent in this connection epoch; at most one per epoch.'
        : !this.frameASent
          ? 'Frame B requires the empty handshake frame to be sent first in this epoch.'
          : !this.challengeSeen
            ? 'Frame B is refused: no 128-byte type=4 challenge has been received.'
            : this.digestHex === null
              ? 'Frame B is refused: the digest could not be computed for the received challenge.'
              : null);
    return {
      epoch: this.epoch,
      armed: this.armed,
      frameASent: this.frameASent,
      frameBSent: this.frameBSent,
      refusalA,
      refusalB,
      bytesSent: this.bytesSent,
      bytesReceived: this.bytesReceived,
      transcript: this.transcript,
      challengeSeen: this.challengeSeen,
      challengeHex: this.challengeHex,
      digestComputed: this.digestHex !== null,
      digestHex: this.digestHex,
      challengeRecordedMatch: this.challengeRecordedMatch,
      streamingFollowed: this.streamingAfter,
      transcriptError: this.parseLost,
    };
  }

  /** Frame B is bound to the received challenge and the one-shot state of this epoch. */
  frameBBytes(digestHex: string): readonly number[] {
    const refusal = this.state().refusalB;
    if (refusal !== null) throw new Error(refusal);
    const expected = this.challenge === null ? null : computeSessionDigest(this.challenge);
    if (expected === null || !DIGEST.test(digestHex) || digestHex !== hexOf(expected)) {
      throw new Error('Frame B is refused: the digest must exactly match the computed response for this epoch’s challenge.');
    }
    const frame = [...FRAME_B_HEAD, ...Array.from({ length: RESPONSE_LENGTH }, (_, i) => parseInt(digestHex.slice(i * 2, i * 2 + 2), 16))];
    assertNoControlPayload(frame);
    return frame;
  }

  observe(event: NativeDiagnosticEvent): void {
    if (event.kind === 'phase') {
      if (event.phase === 'connecting') {
        this.epoch = event.epoch;
        this.armed = false;
        this.frameASent = false;
        this.frameBSent = false;
        this.bytesSent = 0;
        this.bytesReceived = 0;
        this.transcript = [];
        this.challengeSeen = false;
        this.challengeHex = null;
        this.challenge = null;
        this.digestHex = null;
        this.challengeRecordedMatch = false;
        this.streamingAfter = false;
        this.pending = [];
        this.parseLost = null;
      }
      return;
    }
    if (event.kind === 'sent') {
      if (event.epoch !== this.epoch) return;
      // Every echoed native send must be one of the two templates; anything else is a fault.
      assertNoControlPayload(event.bytes);
      this.frameASent = this.frameASent || event.bytes.length === FRAME_A_BYTES.length;
      this.armed = this.frameASent;
      this.frameBSent = this.frameBSent || event.bytes.length === 24;
      this.bytesSent += event.bytes.length;
      this.transcript = [...this.transcript, { tMonotonicMs: this.nowMs(), dir: 'sent', bytes: event.bytes }];
      return;
    }
    if (event.epoch !== this.epoch) return;
    this.bytesReceived += event.bytes.length;
    this.transcript = [...this.transcript, { tMonotonicMs: this.nowMs(), dir: 'received', bytes: event.bytes }];
    if (this.parseLost !== null) return;
    this.pending = [...this.pending, ...event.bytes];
    this.interpret();
  }

  /** Narrow probe-side scanner for exactly the shapes the UI must surface; DiagnosticSession remains the general decoder. */
  private interpret(): void {
    let done = 0;
    while (this.pending.length - done >= 4) {
      const p = this.pending;
      if (p[done] !== 0x50) {
        this.parseLost = 'The receive stream stopped matching the 50 <type> <len> framing; transcript continues uninterpreted.';
        this.pending = p.slice(done);
        return;
      }
      const type = p[done + 1]!;
      const length = p[done + 2]! | (p[done + 3]! << 8);
      const expected = RECEIVED_FRAME_SHAPES[type];
      if (expected !== length) {
        this.parseLost = `Frame type 0x${type.toString(16)} with length ${length} was never observed from the motor; interpretation of this transcript stops here.`;
        this.pending = p.slice(done);
        return;
      }
      if (p.length - done < 4 + length) break;
      const body = p.slice(done + 4, done + 4 + length);
      if (type === 0x04 && !this.challengeSeen) {
        this.challengeSeen = true;
        this.challengeHex = hexOf(body);
        this.challenge = body;
        this.challengeRecordedMatch = recorded.has(this.challengeHex);
        try {
          const digest = computeSessionDigest(body);
          this.digestHex = digest === null ? null : hexOf(digest);
        } catch {
          this.digestHex = null; // Refuse Frame B; never substitute a table response.
        }
      } else if ((type === 0x02 || type === 0x03) && this.challengeSeen) {
        this.streamingAfter = true;
      }
      done += 4 + length;
    }
    this.pending = this.pending.slice(done);
  }
}

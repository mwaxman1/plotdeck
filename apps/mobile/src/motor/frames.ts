/**
 * Decode-only reader for the bytes a read-only RFCOMM diagnostic receives from the motor.
 * The app payload is a sequence of `50 <type> <len:le16> <body>` frames (docs/protocol.md);
 * the RFCOMM socket delivers it in arbitrary chunks. There is deliberately no encoder here.
 *
 * Only the motor->phone shapes observed in the audited captures are accepted
 * (docs/test-results/protocol-profile.json `frameGrammar.observedShapes`, `rcvd|…`;
 * test/motor-frames.test.ts fails if this table drifts). Anything else is a typed error, and
 * after an error the stream is treated as desynchronised until the next connection epoch:
 * resynchronising would mean guessing where the next frame starts.
 */
const MAGIC = 0x50;
const HEADER = 4;

/** type -> body length, motor->phone only. Body meaning is unknown for all of them. */
export const RECEIVED_FRAME_SHAPES: Readonly<Record<number, number>> = {
  0x02: 1,
  0x03: 20,
  0x04: 128,
  0x05: 16,
};

export type FrameErrorCode = 'bad-magic' | 'unobserved-type' | 'malformed-length';

export class FrameDecodeError extends Error {
  constructor(
    readonly code: FrameErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FrameDecodeError';
  }
}

export interface DecodedFrame {
  readonly type: number;
  readonly length: number;
  /**
   * Same type and body as the frame before it. Received frames carry no known sequence
   * field, so a repeat may be a retransmission or a genuine repeat; this is surfaced, never
   * collapsed.
   */
  readonly identicalToPrevious: boolean;
  readonly sequence: 'unknown';
}

export type DecodeResult =
  | { readonly kind: 'frame'; readonly frame: DecodedFrame }
  | { readonly kind: 'error'; readonly error: FrameDecodeError };

export class FrameDecoder {
  private pending: number[] = [];
  private previous: string | null = null;
  private failed: FrameDecodeError | null = null;

  /** Set once a malformed frame was seen; every later chunk in this epoch is ignored. */
  get desynced(): FrameDecodeError | null {
    return this.failed;
  }

  /** Bytes held while waiting for the rest of a frame split across chunks. */
  get buffered(): number {
    return this.pending.length;
  }

  push(chunk: ArrayLike<number>): DecodeResult[] {
    if (this.failed !== null) return [];
    for (let i = 0; i < chunk.length; i += 1) this.pending.push(chunk[i]! & 0xff);
    const out: DecodeResult[] = [];
    while (this.pending.length > 0) {
      const p = this.pending;
      if (p[0] !== MAGIC) return this.fail(out, 'bad-magic', `Expected frame start 0x50, got 0x${hex(p[0]!)}.`);
      if (p.length < HEADER) break;
      const type = p[1]!;
      const length = p[2]! | (p[3]! << 8);
      const expected = RECEIVED_FRAME_SHAPES[type];
      if (expected === undefined) return this.fail(out, 'unobserved-type', `Frame type 0x${hex(type)} was never observed from the motor.`);
      if (length !== expected) {
        return this.fail(out, 'malformed-length', `Frame type 0x${hex(type)} declares ${length} bytes; the audited captures only show ${expected}.`);
      }
      if (p.length < HEADER + length) break;
      const key = p.slice(1, HEADER + length).join(',');
      out.push({ kind: 'frame', frame: { type, length, identicalToPrevious: key === this.previous, sequence: 'unknown' } });
      this.previous = key;
      this.pending = p.slice(HEADER + length);
    }
    return out;
  }

  private fail(out: DecodeResult[], code: FrameErrorCode, message: string): DecodeResult[] {
    this.failed = new FrameDecodeError(code, message);
    this.pending = [];
    out.push({ kind: 'error', error: this.failed });
    return out;
  }
}

function hex(value: number): string {
  return value.toString(16).padStart(2, '0');
}

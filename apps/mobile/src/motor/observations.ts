import { FrameDecoder, type DecodedFrame, type FrameDecodeError } from './frames';

/**
 * Read-only view of one diagnostic RFCOMM session, fed by native events. It observes; it
 * cannot connect, send or pair. Every event names the connection epoch (incremented by the
 * native module on each connect) and the device address; events from an older epoch or
 * another device are dropped and counted, never merged into the current session.
 */
export type DiagnosticPhase = 'disconnected' | 'connecting' | 'connected-read-only' | 'teardown';

export type NativeDiagnosticEvent =
  | { readonly kind: 'phase'; readonly epoch: number; readonly address: string; readonly phase: DiagnosticPhase; readonly reason: string | null }
  | { readonly kind: 'chunk'; readonly epoch: number; readonly address: string; readonly bytes: readonly number[] }
  /** WP-05b: native reports the exact template bytes it transmitted; never caller-supplied bytes. */
  | { readonly kind: 'sent'; readonly epoch: number; readonly address: string; readonly frame: 'handshake-empty' | 'handshake-response'; readonly bytes: readonly number[] };

export type DropReason = 'wrong-device' | 'stale-epoch' | 'unannounced-epoch' | 'not-connected' | 'invalid-transition';

export type Observation =
  | { readonly kind: 'phase'; readonly epoch: number; readonly phase: DiagnosticPhase; readonly reason: string | null }
  | { readonly kind: 'frame'; readonly epoch: number; readonly frame: DecodedFrame }
  | { readonly kind: 'sent'; readonly epoch: number; readonly frame: string; readonly bytes: readonly number[] }
  | { readonly kind: 'decode-error'; readonly epoch: number; readonly error: FrameDecodeError }
  | { readonly kind: 'dropped'; readonly epoch: number; readonly reason: DropReason };

export interface SessionSummary {
  readonly selectedAddress: string | null;
  readonly phase: DiagnosticPhase;
  readonly epoch: number | null;
  readonly teardownReason: string | null;
  readonly frames: number;
  readonly identicalRepeats: number;
  readonly framesByType: Readonly<Record<string, number>>;
  /** Native-echoed outbound handshake bytes this epoch (WP-05b: two templates at most). */
  readonly bytesSentTotal: number;
  readonly sentFrames: number;
  readonly decodeError: FrameDecodeError | null;
  readonly bufferedBytes: number;
  readonly dropped: Readonly<Partial<Record<DropReason, number>>>;
}

const NEXT: Record<DiagnosticPhase, readonly DiagnosticPhase[]> = {
  disconnected: ['connecting'],
  connecting: ['connected-read-only', 'teardown', 'disconnected'],
  'connected-read-only': ['teardown', 'disconnected'],
  teardown: ['disconnected'],
};

export class DiagnosticSession {
  private selected: string | null = null;
  private phase: DiagnosticPhase = 'disconnected';
  private epoch: number | null = null;
  private teardownReason: string | null = null;
  private decoder = new FrameDecoder();
  private frames = 0;
  private repeats = 0;
  private byType: Record<string, number> = {};
  private bytesSent = 0;
  private sentCount = 0;
  private dropped: Partial<Record<DropReason, number>> = {};

  /** The operator chose this bonded device; events naming any other address are rejected. */
  select(address: string): void {
    this.selected = address.toUpperCase();
  }

  observe(event: NativeDiagnosticEvent): Observation[] {
    if (this.selected === null || event.address.toUpperCase() !== this.selected) return this.drop(event.epoch, 'wrong-device');
    const opensEpoch = event.kind === 'phase' && event.phase === 'connecting';
    if (this.epoch !== null && event.epoch < this.epoch) return this.drop(event.epoch, 'stale-epoch');
    if (event.epoch !== this.epoch && !opensEpoch) return this.drop(event.epoch, 'unannounced-epoch');

    if (event.kind === 'chunk') {
      if (this.phase !== 'connected-read-only') return this.drop(event.epoch, 'not-connected');
      return this.decoder.push(event.bytes).map((result) => {
        if (result.kind === 'error') return { kind: 'decode-error', epoch: event.epoch, error: result.error };
        this.frames += 1;
        if (result.frame.identicalToPrevious) this.repeats += 1;
        const type = `0x${result.frame.type.toString(16).padStart(2, '0')}`;
        this.byType[type] = (this.byType[type] ?? 0) + 1;
        return { kind: 'frame', epoch: event.epoch, frame: result.frame };
      });
    }

    if (event.kind === 'sent') {
      if (this.phase !== 'connected-read-only') return this.drop(event.epoch, 'not-connected');
      this.sentCount += 1;
      this.bytesSent += event.bytes.length;
      return [{ kind: 'sent', epoch: event.epoch, frame: event.frame, bytes: event.bytes }];
    }

    if (opensEpoch && event.epoch !== this.epoch) {
      // A newer epoch replaces whatever the previous one left behind, including a half frame.
      this.epoch = event.epoch;
      this.phase = 'disconnected';
      this.teardownReason = null;
      this.decoder = new FrameDecoder();
      this.frames = 0;
      this.repeats = 0;
      this.byType = {};
      this.bytesSent = 0;
      this.sentCount = 0;
    }
    if (!NEXT[this.phase].includes(event.phase)) return this.drop(event.epoch, 'invalid-transition');
    this.phase = event.phase;
    const reason = event.reason;
    if (event.phase === 'teardown' || (event.phase === 'disconnected' && this.teardownReason === null)) this.teardownReason = reason;
    return [{ kind: 'phase', epoch: event.epoch, phase: event.phase, reason }];
  }

  summary(): SessionSummary {
    return {
      selectedAddress: this.selected,
      phase: this.phase,
      epoch: this.epoch,
      teardownReason: this.teardownReason,
      frames: this.frames,
      identicalRepeats: this.repeats,
      framesByType: { ...this.byType },
      bytesSentTotal: this.bytesSent,
      sentFrames: this.sentCount,
      decodeError: this.decoder.desynced,
      bufferedBytes: this.decoder.buffered,
      dropped: { ...this.dropped },
    };
  }

  private drop(epoch: number, reason: DropReason): Observation[] {
    this.dropped[reason] = (this.dropped[reason] ?? 0) + 1;
    return [{ kind: 'dropped', epoch, reason }];
  }
}

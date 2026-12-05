/**
 * Semantic motor command policy (03 §5, 09 §3.H). POLICY ONLY: no transport is bound, so
 * every request resolves `rejected` with reason `transport-unqualified`. This module has no
 * byte, frame, socket, timer or native dependency; it decides whether a command *would* be
 * permitted and journals the answer. The remaining policy checks still run so each rejection
 * records every reason, and so the policy is tested before any transport exists.
 */

export type Qualification = 'unqualified' | 'qualified';

/** Versioned capability profile. Every entry stays unqualified until WP-05 physical evidence. */
export const ARBITER_PROFILE = Object.freeze({
  profileId: 'plotdeck-arbiter-unqualified',
  version: 1,
  transport: 'unqualified' as Qualification,
  capabilities: Object.freeze({
    observeProp: 'unqualified' as Qualification,
    safeOff: 'unqualified' as Qualification,
    release: 'unqualified' as Qualification,
    takeover: 'unqualified' as Qualification,
    sensing: 'unqualified' as Qualification,
    interruptionOutcome: 'unqualified' as Qualification,
    independentExpiry: 'unqualified' as Qualification,
  }),
  /** 03 §5 provisional budget: unconsumed movement intents expire after 250 ms. */
  intentExpiryMs: 250,
  /** 03 §5: one outstanding non-idempotent transaction at a time. */
  maxOutstanding: 1,
  /** Steering-hold maximum must come from measured profile results; none exist. */
  maxHoldMs: null as number | null,
});

export type ArbiterProfile = typeof ARBITER_PROFILE;

/** Known semantic transactions. Anything else is rejected as unknown, never interpreted. */
export const TRANSACTIONS = ['stop', 'steer-left-hold', 'steer-right-hold', 'release', 'speed-up-step', 'speed-down-step', 'arm', 'disarm'] as const;
export type Transaction = (typeof TRANSACTIONS)[number];

/** 03 §5: exactly one source owns motion, the local operator or an armed route engine. */
export const AUTHORITY_SOURCES = ['operator-local', 'route-engine'] as const;
/** Inputs that have no actuator authority, ever. */
export const NON_AUTHORITY_SOURCES = ['voice', 'weather', 'crew', 'gpx-import', 'route-edit', 'ui-event'] as const;

export const RESULT_STATES = ['accepted', 'written', 'acknowledged', 'observed', 'rejected'] as const;
export type ResultState = (typeof RESULT_STATES)[number];

export type LinkState = 'disconnected' | 'connected-unverified' | 'fault-takeover-required';

export type Violation =
  | 'transport-unqualified'
  | 'invalid-request'
  | 'unknown-transaction'
  | 'source-has-no-authority'
  | 'duplicate-request-id'
  | 'expired'
  | 'authority-epoch-superseded'
  | 'queue-full'
  | 'link-not-ready'
  | 'fault-latched'
  | 'hold-limit-unmeasured'
  | 'hold-out-of-bounds';

export interface CommandRequest {
  readonly requestId: string;
  readonly transaction: string;
  readonly source: string;
  /** The authority epoch the requester observed; a newer epoch invalidates it. */
  readonly authorityEpoch: number;
  readonly createdAtMs: number;
  readonly holdMs?: number;
}

export interface CommandResult {
  readonly requestId: string;
  readonly status: ResultState;
  readonly reason: 'transport-unqualified';
  readonly violations: readonly Violation[];
  readonly authorityEpoch: number;
  readonly decidedAtMs: number;
  /** Declared release deadline for holds. Owned by native code, never by a JS timer. */
  readonly releaseDeadline: { readonly owner: 'native'; readonly atMs: number } | null;
}

export interface PolicyContext {
  readonly profile: ArbiterProfile;
  readonly authorityEpoch: number;
  readonly outstanding: number;
  readonly seenRequestIds: ReadonlySet<string>;
  readonly link: LinkState;
  readonly nowMs: number;
}

const isTransaction = (value: string): value is Transaction => (TRANSACTIONS as readonly string[]).includes(value);
const isHold = (t: string) => t === 'steer-left-hold' || t === 'steer-right-hold';

/** Pure policy: every reason the request would be refused. Transport is always checked first. */
export function evaluate(request: CommandRequest, ctx: PolicyContext): Violation[] {
  const out: Violation[] = [];
  if (ctx.profile.transport !== 'qualified') out.push('transport-unqualified');
  if (typeof request.requestId !== 'string' || request.requestId.trim() === '' ||
      !Number.isInteger(request.authorityEpoch) || !Number.isFinite(request.createdAtMs) || !Number.isFinite(ctx.nowMs)) {
    out.push('invalid-request');
    return out;
  }
  if (!isTransaction(request.transaction)) out.push('unknown-transaction');
  if (!(AUTHORITY_SOURCES as readonly string[]).includes(request.source)) out.push('source-has-no-authority');
  if (ctx.seenRequestIds.has(request.requestId)) out.push('duplicate-request-id');
  const age = ctx.nowMs - request.createdAtMs;
  if (age < 0 || age > ctx.profile.intentExpiryMs) out.push('expired');
  if (request.authorityEpoch !== ctx.authorityEpoch) out.push('authority-epoch-superseded');
  if (ctx.outstanding >= ctx.profile.maxOutstanding) out.push('queue-full');
  if (ctx.link === 'fault-takeover-required') out.push('fault-latched');
  else if (ctx.link !== 'connected-unverified') out.push('link-not-ready');
  if (isHold(request.transaction)) {
    if (ctx.profile.maxHoldMs === null) out.push('hold-limit-unmeasured');
    const hold = request.holdMs;
    if (hold === undefined || !Number.isFinite(hold) || hold <= 0 ||
        (ctx.profile.maxHoldMs !== null && hold > ctx.profile.maxHoldMs)) out.push('hold-out-of-bounds');
  }
  return out;
}

const MAX_JOURNAL = 256;
const MAX_SEEN_IDS = 1024;

/**
 * Stateful arbiter. It holds the authority epoch, link state and a journal; it has no queue
 * contents because nothing can be accepted without a qualified transport.
 */
export class CommandArbiter {
  private epoch = 1;
  private link: LinkState = 'disconnected';
  private seen = new Set<string>();
  private log: CommandResult[] = [];
  private dropped = 0;

  submit(request: CommandRequest, nowMs: number): CommandResult {
    const violations = evaluate(request, {
      profile: ARBITER_PROFILE,
      authorityEpoch: this.epoch,
      outstanding: 0,
      seenRequestIds: this.seen,
      link: this.link,
      nowMs,
    });
    if (typeof request.requestId === 'string') {
      this.seen.add(request.requestId);
      // ponytail: FIFO-evicted id memory; ids older than this are also long past expiry.
      if (this.seen.size > MAX_SEEN_IDS) this.seen.delete(this.seen.values().next().value as string);
    }
    const hold = isHold(request.transaction) && typeof request.holdMs === 'number' && Number.isFinite(request.holdMs) && request.holdMs > 0
      ? { owner: 'native' as const, atMs: request.createdAtMs + request.holdMs } : null;
    // Fail closed: without a qualified transport nothing below `rejected` is reachable.
    const result: CommandResult = Object.freeze({
      requestId: String(request.requestId),
      status: 'rejected',
      reason: 'transport-unqualified',
      violations: Object.freeze(violations.includes('transport-unqualified') ? violations : ['transport-unqualified' as const, ...violations]),
      authorityEpoch: this.epoch,
      decidedAtMs: nowMs,
      releaseDeadline: hold,
    });
    this.log.push(result);
    if (this.log.length > MAX_JOURNAL) { this.log.shift(); this.dropped += 1; }
    return result;
  }

  /** Takeover, operator session change or reconnect: every older request becomes invalid. */
  newAuthorityEpoch(): number {
    this.epoch += 1;
    return this.epoch;
  }

  /** Every link change (connect, disconnect, fault) starts a new epoch. A fault latches until cleared. */
  linkChanged(next: LinkState): void {
    if (this.link === 'fault-takeover-required' && next !== 'fault-takeover-required') return;
    this.link = next;
    this.newAuthorityEpoch();
  }

  /** Explicit operator acknowledgement; returns to disconnected, never to motion. */
  clearFault(): void {
    if (this.link !== 'fault-takeover-required') return;
    this.link = 'disconnected';
    this.newAuthorityEpoch();
  }

  snapshot() {
    return Object.freeze({
      authorityEpoch: this.epoch,
      link: this.link,
      transport: ARBITER_PROFILE.transport,
      journal: Object.freeze([...this.log]),
      droppedJournalEntries: this.dropped,
    });
  }
}

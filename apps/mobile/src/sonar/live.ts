import type { CapabilityStatus } from '../status/capability';

export const LIVE_SONAR_DISABLED_REASON = 'Live sonar is disabled: no real stream endpoint or decoded channel has been established and measured.';
export const LIVE_SONAR_STATUS: { readonly capability: CapabilityStatus; readonly observation: 'idle'; readonly reason: string } = {
  capability: 'NOT BUILT', observation: 'idle', reason: LIVE_SONAR_DISABLED_REASON,
};

export type Disabled = { readonly kind: 'disabled'; readonly reason: string };
export type AdapterResult = Disabled | { readonly kind: 'ok' };
const disabled = (): Disabled => ({ kind: 'disabled', reason: LIVE_SONAR_DISABLED_REASON });
export const BACKPRESSURE_POLICY = 'drop-oldest' as const;
export type BackpressurePolicy = typeof BACKPRESSURE_POLICY;

/** A future transport must expose delivery and congestion explicitly. No transport is bound here. */
export interface LiveSonarAdapter<Frame> {
  open(): Promise<AdapterResult>;
  close(): Promise<AdapterResult>;
  onFrame(deliver: (frame: Frame, arrivalMs: number) => void): AdapterResult;
  signalBackpressure(depth: number, policy: BackpressurePolicy): AdapterResult;
}

export const liveSonarAdapter: LiveSonarAdapter<unknown> = {
  open: async () => disabled(),
  close: async () => disabled(),
  onFrame: () => disabled(),
  signalBackpressure: () => disabled(),
};

export const DROP_DEGRADATION_THRESHOLD = 3;
export type DropReason = 'invalid-time' | 'out-of-order' | 'stale' | 'queue-overflow' | 'latency-exceeded';
export interface Drop { readonly reason: DropReason; readonly detail: string }
interface Queued<Frame> { readonly frame: Frame; readonly arrivalMs: number }
export interface LiveRun<Frame> {
  readonly observation: 'idle' | 'receiving' | 'degraded';
  readonly maxIntervalMs: number;
  readonly maxQueueWaitMs: number;
  readonly queueCap: number;
  readonly lastArrivalMs: number | null;
  readonly intervalMs: number | null;
  readonly queue: readonly Queued<Frame>[];
  readonly dropped: number;
  readonly dropsByReason: Readonly<Partial<Record<DropReason, number>>>;
}

/** Limits are supplied by a future measured adapter; this module assumes no frame rate or latency. */
export function emptyLiveRun<Frame>(limits: { maxIntervalMs: number; maxQueueWaitMs: number; queueCap: number }): LiveRun<Frame> {
  if (!Number.isFinite(limits.maxIntervalMs) || limits.maxIntervalMs <= 0 ||
    !Number.isFinite(limits.maxQueueWaitMs) || limits.maxQueueWaitMs <= 0 ||
    !Number.isSafeInteger(limits.queueCap) || limits.queueCap < 1) throw new RangeError('Live sonar limits must be positive and finite');
  return { ...limits, observation: 'idle', lastArrivalMs: null, intervalMs: null, queue: [], dropped: 0, dropsByReason: {} };
}

function recordDrops<Frame>(run: LiveRun<Frame>, drops: readonly Drop[]): LiveRun<Frame> {
  if (drops.length === 0) return run;
  const dropsByReason = { ...run.dropsByReason };
  for (const drop of drops) dropsByReason[drop.reason] = (dropsByReason[drop.reason] ?? 0) + 1;
  const dropped = run.dropped + drops.length;
  return { ...run, dropped, dropsByReason, observation: dropped > DROP_DEGRADATION_THRESHOLD ? 'degraded' : run.observation };
}

export type OfferResult<Frame> = {
  readonly run: LiveRun<Frame>;
  readonly accepted: boolean;
  readonly intervalMs: number | null;
  readonly queueDepth: number;
  readonly policy: BackpressurePolicy;
  readonly drops: readonly Drop[];
};

/** Stamp arrival, reject bad frame time, then apply the named bounded-queue policy. */
export function offerFrame<Frame>(run: LiveRun<Frame>, frame: Frame, arrivalMs: number): OfferResult<Frame> {
  const previous = run.lastArrivalMs;
  let drop: Drop | null = null;
  if (!Number.isFinite(arrivalMs)) drop = { reason: 'invalid-time', detail: 'Frame arrival time is not finite.' };
  else if (previous !== null && arrivalMs <= previous) drop = { reason: 'out-of-order', detail: 'Frame arrival time did not advance.' };
  else if (previous !== null && arrivalMs - previous > run.maxIntervalMs) drop = { reason: 'stale', detail: 'Inter-frame interval exceeds the configured maximum.' };
  if (drop !== null) {
    // A stale arrival starts a new clock epoch; the rejected frame never enters the queue.
    const next = drop.reason === 'stale' ? { ...run, lastArrivalMs: arrivalMs, intervalMs: null } : run;
    const updated = recordDrops(next, [drop]);
    return { run: updated, accepted: false, intervalMs: null, queueDepth: updated.queue.length, policy: BACKPRESSURE_POLICY, drops: [drop] };
  }
  const intervalMs = previous === null ? null : arrivalMs - previous;
  const overflow = run.queue.length === run.queueCap;
  const drops: Drop[] = overflow ? [{ reason: 'queue-overflow', detail: 'Queue full; dropped the oldest frame to keep the newest arrival.' }] : [];
  const queue = [...(overflow ? run.queue.slice(1) : run.queue), { frame, arrivalMs }];
  const updated = recordDrops({ ...run, lastArrivalMs: arrivalMs, intervalMs, queue,
    observation: run.observation === 'idle' ? 'receiving' : run.observation }, drops);
  return { run: updated, accepted: true, intervalMs, queueDepth: queue.length, policy: BACKPRESSURE_POLICY, drops };
}

export type TakeResult<Frame> = {
  readonly run: LiveRun<Frame>;
  readonly frame: Frame | null;
  readonly queueWaitMs: number | null;
  readonly queueDepth: number;
  readonly drops: readonly Drop[];
  readonly reason: string | null;
};

/** Queue wait is measured only when a consumer supplies its clock; overdue frames are dropped. */
export function takeFrame<Frame>(run: LiveRun<Frame>, nowMs: number): TakeResult<Frame> {
  if (!Number.isFinite(nowMs) || (run.queue.at(-1) !== undefined && nowMs < run.queue[run.queue.length - 1]!.arrivalMs)) {
    throw new RangeError('Consumer time must be finite and no earlier than queued arrivals');
  }
  const queue = [...run.queue];
  const drops: Drop[] = [];
  while (queue[0] !== undefined && nowMs - queue[0].arrivalMs > run.maxQueueWaitMs) {
    queue.shift();
    drops.push({ reason: 'latency-exceeded', detail: 'Queued frame exceeded the configured wait limit.' });
  }
  const delivered = queue.shift();
  const updated = recordDrops({ ...run, queue }, drops);
  return { run: updated, frame: delivered === undefined ? null : delivered.frame,
    queueWaitMs: delivered === undefined ? null : nowMs - delivered.arrivalMs,
    queueDepth: queue.length, drops, reason: delivered === undefined ? 'No frame is ready in the queue.' : null };
}

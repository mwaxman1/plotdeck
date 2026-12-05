import type { Fix } from '../db/library';
import { currentCommandFix, parseLocalIntent } from './localIntent';

export const CONFIRMATION_WINDOW_MS = 15_000;

export type PendingLocalCommand = {
  readonly phrase: string;
  readonly kind: 'catch' | 'spot' | 'status';
  readonly issuedAtMs: number;
  readonly fixAtRequest: Fix | null;
  readonly argumentHash: string;
};

export type PreviewResult = { readonly kind: 'rejected'; readonly reason: string } |
  { readonly kind: 'pending'; readonly command: PendingLocalCommand };

function argumentHash(phrase: string, kind: PendingLocalCommand['kind'], fix: Fix | null): string {
  const argument = JSON.stringify([phrase, kind, fix]);
  let hash = 2166136261;
  for (let i = 0; i < argument.length; i++) hash = Math.imul(hash ^ argument.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}

/** Preview is inert: the phone may transcribe, but only an exact subsequent tap can write data. */
export function previewLocalCommand(phrase: string, fix: Fix | null, now: number): PreviewResult {
  const intent = parseLocalIntent(phrase);
  if (intent.kind === 'unavailable') return { kind: 'rejected', reason: intent.reason };
  if (!Number.isFinite(now)) return { kind: 'rejected', reason: 'Clock is unavailable.' };
  const fresh = currentCommandFix(fix, now);
  if (intent.kind === 'spot' && fresh === null) {
    return { kind: 'rejected', reason: 'Spot not saved: a fresh position fix is required.' };
  }
  return { kind: 'pending', command: { phrase, kind: intent.kind, issuedAtMs: now, fixAtRequest: fresh, argumentHash: argumentHash(phrase, intent.kind, fresh) } };
}

export function confirmationProblem(pending: PendingLocalCommand, visiblePhrase: string, now: number): string | null {
  if (pending.phrase !== visiblePhrase || pending.argumentHash !== argumentHash(visiblePhrase, pending.kind, pending.fixAtRequest)) {
    return 'Command changed after preview. Review it again.';
  }
  if (!Number.isFinite(now) || now < pending.issuedAtMs || now - pending.issuedAtMs > CONFIRMATION_WINDOW_MS) {
    return 'Confirmation expired. Review the command again.';
  }
  if (pending.kind === 'spot' && pending.fixAtRequest === null) return 'A fresh position fix is required.';
  return null;
}


/** Whole seconds left to confirm a preview (shown on the confirm button); 0 once expired. */
export function secondsLeft(pending: PendingLocalCommand, now: number): number {
  return Math.max(0, Math.ceil((CONFIRMATION_WINDOW_MS - (now - pending.issuedAtMs)) / 1000));
}

/** NWS alert lifecycle: an alert that stops being active is shown as ended, never silently dropped. */
import type { CoastalAlert } from './nws';
import type { Section } from './types';

/** App policy: an ended (expired, canceled or dropped-and-expired) alert stays listed this long. */
export const ALERT_ENDED_VISIBLE_MS = 6 * 3_600_000;

export type AlertState = 'active' | 'canceled' | 'expired' | 'no longer returned';
export interface AlertEntry { readonly alert: CoastalAlert; readonly state: AlertState }

export type AlertSummary = {
  readonly kind: 'unknown' | 'stale' | 'none returned' | 'alerts';
  readonly text: string;
  /** listed even when the response is stale, so a relevant alert never vanishes */
  readonly entries: readonly AlertEntry[];
};

function stateOf(a: CoastalAlert, all: readonly CoastalAlert[], nowMs: number): AlertState {
  const canceledBy = all.some((c) => c.messageType === 'Cancel' && (c.references ?? []).includes(a.id));
  if (a.messageType === 'Cancel' || canceledBy) return 'canceled';
  if (a.expiresAt !== null && Date.parse(a.expiresAt) <= nowMs) return 'expired';
  return a.droppedAt === undefined ? 'active' : 'no longer returned';
}

/**
 * Alerts the previous response returned but the next one did not are carried into the next
 * section, marked dropped, until ALERT_ENDED_VISIBLE_MS past their expiry (or past the drop
 * when NWS gave no expiry). NWS removing an alert is not proof it ended.
 */
export function carryDroppedAlerts(prev: Section<readonly CoastalAlert[]>, next: Section<readonly CoastalAlert[]>, at: string): Section<readonly CoastalAlert[]> {
  if (!prev.ok || !next.ok) return next;
  const atMs = Date.parse(at);
  const ids = new Set(next.data.map((a) => a.id));
  const carried = prev.data.filter((a) => !ids.has(a.id)).map((a) => ({ ...a, droppedAt: a.droppedAt ?? at }))
    .filter((a) => Date.parse(a.expiresAt ?? a.droppedAt) + ALERT_ENDED_VISIBLE_MS > atMs);
  return carried.length === 0 ? next : { ...next, data: [...next.data, ...carried] };
}

/** There is deliberately no "all clear" outcome: an empty response is only NO ALERTS RETURNED. */
export function alertSummary(section: Section<readonly CoastalAlert[]>, nowMs: number): AlertSummary {
  if (!section.ok) return { kind: 'unknown', entries: [], text: `Alert feed unavailable (${section.reason}); alert status unknown. Do not assume all-clear.` };
  const entries = section.data.map((alert) => ({ alert, state: stateOf(alert, section.data, nowMs) }));
  if (Date.parse(section.provenance.validUntil!) <= nowMs) {
    return { kind: 'stale', entries, text: `Alert response retrieved ${section.provenance.retrievedAt} is stale; refresh. Alert status unknown.` };
  }
  if (entries.length === 0) return { kind: 'none returned', entries, text: 'NO ALERTS RETURNED at retrieval time. This is not an all-clear.' };
  const count = (s: AlertState) => entries.filter((e) => e.state === s).length;
  return { kind: 'alerts', entries,
    text: `${count('active')} active, ${count('no longer returned')} no longer returned, ${count('expired')} expired, ${count('canceled')} canceled.${count('active') === 0 ? ' This is not an all-clear.' : ''}` };
}

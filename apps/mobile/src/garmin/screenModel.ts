import type { TierEvidence } from './discovery';
import { LIVE_SONAR_DISABLED_REASON } from '../sonar/live';

/** Shown while the probe runs (docs/ux 05 Garmin, state S12). */
export const DISCOVERY_RUNNING_LINE = 'Listening for advertised services…';

/** The Live sonar / side-scan ledger row keeps its reason sentence here (decision D5). */
export const LIVE_SONAR_ROW_LABEL = 'Live sonar / side-scan';
export const LIVE_SONAR_REASON = LIVE_SONAR_DISABLED_REASON;
export const LIVE_SONAR_NEEDS =
  'Before this row can change, a stream endpoint and a decoded channel must be found on the plotter, then frame timing, latency and drops measured on a real run.';

/** A tier's per-run observation: a separate fact from the tier's feature maturity (rule R12). */
export const observedText = (t: TierEvidence): 'Yes' | 'Unknown' => (t.observed ? 'Yes' : 'Unknown');

export type GarminPrimary = 'backup' | 'discovery' | 'none';

/**
 * The one filled action on the screen: `I have backed up the plotter` once every checklist
 * item is ticked (until it is confirmed), otherwise `Start discovery` while the probe is idle.
 */
export function garminPrimary(i: { readonly scanning: boolean; readonly ticked: number; readonly total: number; readonly acknowledged: boolean }): GarminPrimary {
  if (!i.acknowledged && i.total > 0 && i.ticked >= i.total) return 'backup';
  return i.scanning ? 'none' : 'discovery';
}

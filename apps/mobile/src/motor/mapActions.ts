/**
 * Motor actions offered from the chart (the place card and a route). Data and a pure check only:
 * nothing here sends, pairs, arms or opens a connection, and there is no sender to call.
 *
 * Every action stays unavailable until each gate below is recorded as passed. The gates follow
 * docs/build/13 and docs/safety.md: attended control only, no timed or background control, and
 * the first non-handshake byte to the motor needs the owner's first-write approval (WP-06c),
 * which is deferred until the WP-06b listen-only run decodes prop state.
 */
export const MAP_MOTOR_ACTIONS = ['goto', 'spotlock', 'follow-route'] as const;
export type MapMotorAction = (typeof MAP_MOTOR_ACTIONS)[number];

export const MAP_MOTOR_LABELS: Readonly<Record<MapMotorAction, string>> = {
  goto: 'Drive motor here',
  spotlock: 'Spot-Lock here',
  'follow-route': 'Follow this route with the motor',
};

export interface MotorGate {
  readonly id: string;
  readonly passed: boolean;
  /** why the gate is closed, said to the user */
  readonly reason: string;
}

/** The recorded gate state. Each line changes only with a recorded hardware result or owner decision. */
export const MAP_MOTOR_GATES: readonly MotorGate[] = [
  { id: 'wp06b-decode', passed: false, reason: 'Prop state is not decoded yet (WP-06b listen-only run not done).' },
  { id: 'wp06c-first-write', passed: false, reason: 'The first motor command write is not approved yet (WP-06c).' },
  { id: 'send-contract', passed: false, reason: 'No verified send, state and stop contract exists.' },
];

/** The motor feature each action rides on (docs/build/13 §4): Spot-Lock and Go-to are WP-07, route following WP-08. */
const STAGE: Readonly<Record<MapMotorAction, string>> = { goto: 'WP-07', spotlock: 'WP-07', 'follow-route': 'WP-08' };

export type MapMotorAvailability =
  | { readonly available: true }
  | { readonly available: false; readonly reasons: readonly string[]; readonly stage: string };

/**
 * One sentence for the chart's disabled motor row (rule R9): the next closed gate, and how many
 * follow it. Null only when every gate has passed.
 */
export function mapMotorBlockedReason(gates: readonly MotorGate[] = MAP_MOTOR_GATES): string | null {
  const closed = gates.filter((g) => !g.passed);
  if (gates.length === 0) return 'No motor gates are recorded.';
  const next = closed[0];
  if (next === undefined) return null;
  const more = closed.length - 1;
  return more === 0 ? next.reason : `${next.reason} ${more} more gate${more === 1 ? '' : 's'} after that.`;
}

/** Available only when every gate has passed; otherwise every closed gate's reason, in order. */
export function mapMotorAvailability(action: MapMotorAction, gates: readonly MotorGate[] = MAP_MOTOR_GATES): MapMotorAvailability {
  const closed = gates.filter((g) => !g.passed);
  if (gates.length > 0 && closed.length === 0) return { available: true };
  return { available: false, reasons: closed.length === 0 ? ['No motor gates are recorded.'] : closed.map((g) => g.reason), stage: STAGE[action] };
}

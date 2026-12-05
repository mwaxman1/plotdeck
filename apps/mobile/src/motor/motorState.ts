/**
 * Read-only motor facts for WP-01/02. This module is deliberately data-only: it has no
 * callable exports, so no actuator interface can exist here without changing the
 * export surface (asserted by test/motor.test.ts).
 */
export const MOTOR_AUTHORITY = 'NONE/UNVERIFIED';
export const PROP_STATE = 'UNKNOWN';
export const MOTOR_TRANSPORT_STATUS =
  'A Bluetooth diagnostic module exists for WP-02, compiled into an EAS Android build. It may inspect bonded devices and open an incoming RFCOMM stream. Outside simulated builds, Motor link diagnostics can also transmit the two fixed session-handshake frames after a confirmed tap; simulated builds cannot transmit. It has no command sender, motor authority, prop control or tested stop.';

/**
 * Copied from the redacted WP-00 profile (docs/test-results/protocol-profile.json,
 * `minnkota-ipilot-bredr-rfcomm/observed-only`). test/motor.test.ts fails if this drifts
 * from the committed profile. Identity codes only: no frame bytes, addresses or payloads.
 */
export const VERIFIED_BUTTON_IDENTITIES: readonly { readonly code: string; readonly label: string }[] = [
  { code: '0x11', label: 'steer_left' },
  { code: '0x22', label: 'steer_right' },
  { code: '0x33', label: 'speed_up' },
  { code: '0x44', label: 'speed_down' },
  { code: '0x55', label: 'prop_toggle' },
  { code: '0x69', label: 'speed_preset' },
  { code: '0x99', label: 'anchor' },
  { code: '0xbb', label: 'heading_n' },
];
export const VERIFIED_IDENTITIES_NOTE =
  'Replay of the audited WP-00 captures: which button identity the vendor app sent for each labelled tap. This shows what was observed on the wire, not that PlotDeck can send it — the profile has no live sender and movement is disabled.';

export interface ReplayTap {
  /** tap label from the capture session; `null` is the silent control tap */
  readonly label: string;
  readonly expectedCode: string | null;
  readonly observedCodes: readonly string[];
  readonly status: 'PASS' | 'FAIL';
}

const tap = (label: string, code: string | null): ReplayTap => ({
  label,
  expectedCode: code,
  observedCodes: code === null ? [] : [code],
  status: 'PASS',
});

/** Tap-for-tap outcome of the PASSing verification report, in capture order. */
export const REPLAY_RUNS: readonly { readonly title: string; readonly taps: readonly ReplayTap[] }[] = [
  {
    title: 'Map run (with silent null control tap)',
    taps: [
      tap('null', null),
      tap('speed_up', '0x33'),
      tap('speed_down', '0x44'),
      tap('steer_left', '0x11'),
      tap('steer_right', '0x22'),
      tap('anchor', '0x99'),
      tap('speed_preset', '0x69'),
      tap('heading_n', '0xbb'),
      tap('prop_toggle', '0x55'),
    ],
  },
  {
    title: 'Verify run (shuffled, independent)',
    taps: [
      tap('prop_toggle', '0x55'),
      tap('anchor', '0x99'),
      tap('steer_right', '0x22'),
      tap('speed_down', '0x44'),
      tap('heading_n', '0xbb'),
      tap('speed_up', '0x33'),
      tap('steer_left', '0x11'),
      tap('speed_preset', '0x69'),
    ],
  },
];

export const MOTOR_STOP_NOTE =
  'Stop control is not implemented in this build. A STOP label would not stop anything, so no stop control is shown.';

export interface DisabledMotorControl {
  readonly action: string;
  readonly icon: string;
  readonly reason: string;
}

export const DISABLED_MOTOR_CONTROLS: readonly DisabledMotorControl[] = [
  {
    action: 'Pair with motor',
    icon: 'bluetooth',
    reason: 'Disabled: PlotDeck does not pair devices. The diagnostic can inspect an already bonded device only after a user tap and Bluetooth permission.',
  },
  {
    action: 'Steer left / steer right',
    icon: 'arrow-back',
    reason: 'Disabled: the diagnostic has no command sender and steering has not been qualified.',
  },
  {
    action: 'Speed up / speed down',
    icon: 'speedometer',
    reason: 'Disabled: the diagnostic has no command sender and speed changes have not been qualified.',
  },
  {
    action: 'Prop on / off',
    icon: 'power',
    reason: 'Disabled: no tested prop transaction exists. PROP STATE stays UNKNOWN until independently observed in a later work package.',
  },
  {
    action: 'Stop motor',
    icon: 'stop-circle',
    reason: 'Not implemented: there is no tested stop transaction in this build. The physical motor remote remains the only stop path.',
  },
];


export const BUILD_VARIANTS = ['development', 'preview-sim', 'preview-live'] as const;
export type BuildVariant = (typeof BUILD_VARIANTS)[number];

export interface BuildModePresentation {
  readonly variant: BuildVariant;
  /** short chip shown in the persistent status region */
  readonly chip: string;
  /** full label shown in the status region on every tab */
  readonly statusLabel: string;
  /** nondismissable banner text; null for non-simulated builds */
  readonly bannerText: string | null;
  /** motor statement shown on the motor panel */
  readonly motorLine: string;
  /**
   * Whether Motor link diagnostics offers the WP-05c session-handshake probe, the only
   * transmitting control in the app. Decision D1 (docs/ux/08-DECISIONS.md, option B): the
   * simulated build never carries it, so its banner and motor line stay literally true.
   */
  readonly handshakeProbe: boolean;
}

const PRESENTATIONS = {
  development: {
    variant: 'development',
    chip: 'DEV',
    statusLabel: 'BUILD: DEV · LOCAL ONLY · MOTOR DISABLED',
    bannerText: null,
    motorLine:
      'LOCAL ONLY · MOTOR DISABLED — diagnostics may connect after your tap and can transmit only the session handshake; no command sender or tested stop exists.',
    handshakeProbe: true,
  },
  'preview-sim': {
    variant: 'preview-sim',
    chip: 'SIM',
    statusLabel: 'BUILD: PREVIEW-SIM · SIMULATED · NO MOTOR CONTROL',
    bannerText: 'SIMULATED — NO MOTOR CONTROL',
    motorLine:
      'SIMULATED — NO MOTOR CONTROL. Read-only diagnostics may connect after your tap; they cannot command the motor.',
    handshakeProbe: false,
  },
  'preview-live': {
    variant: 'preview-live',
    chip: 'LOCAL',
    statusLabel: 'BUILD: PREVIEW-LIVE · LOCAL ONLY · MOTOR DISABLED',
    bannerText: null,
    motorLine:
      'LOCAL ONLY · MOTOR DISABLED — this profile is not proof of a connected or armed motor. Diagnostics may transmit only the session handshake; no command sender or tested stop exists.',
    handshakeProbe: true,
  },
} as const satisfies Record<BuildVariant, BuildModePresentation>;

export function presentBuildMode(variant: BuildVariant): BuildModePresentation {
  return PRESENTATIONS[variant];
}

/**
 * Trust boundary: this value crosses app config -> JS at startup. Anything unknown or
 * missing becomes the conservative simulated default so a misconfigured build can never
 * under-label itself as live.
 */
export function parseBuildVariant(raw: unknown): BuildVariant {
  return typeof raw === 'string' && (BUILD_VARIANTS as readonly string[]).includes(raw)
    ? (raw as BuildVariant)
    : 'preview-sim';
}


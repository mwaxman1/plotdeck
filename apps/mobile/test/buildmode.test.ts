import { describe, expect, it } from 'vitest';
import { BUILD_VARIANTS, parseBuildVariant, presentBuildMode } from '../src/buildmode';
import eas from '../eas.json';

describe('fixed build-mode labels', () => {
  it('labels are pinned exactly; any copy change must be deliberate', () => {
    expect(presentBuildMode('development')).toEqual({
      variant: 'development',
      chip: 'DEV',
      statusLabel: 'BUILD: DEV · LOCAL ONLY · MOTOR DISABLED',
      bannerText: null,
      motorLine:
        'LOCAL ONLY · MOTOR DISABLED — diagnostics may connect after your tap and can transmit only the session handshake; no command sender or tested stop exists.',
      handshakeProbe: true,
    });
    expect(presentBuildMode('preview-sim')).toEqual({
      variant: 'preview-sim',
      chip: 'SIM',
      statusLabel: 'BUILD: PREVIEW-SIM · SIMULATED · NO MOTOR CONTROL',
      bannerText: 'SIMULATED — NO MOTOR CONTROL',
      motorLine:
        'SIMULATED — NO MOTOR CONTROL. Read-only diagnostics may connect after your tap; they cannot command the motor.',
      handshakeProbe: false,
    });
    expect(presentBuildMode('preview-live')).toEqual({
      variant: 'preview-live',
      chip: 'LOCAL',
      statusLabel: 'BUILD: PREVIEW-LIVE · LOCAL ONLY · MOTOR DISABLED',
      bannerText: null,
      motorLine:
        'LOCAL ONLY · MOTOR DISABLED — this profile is not proof of a connected or armed motor. Diagnostics may transmit only the session handshake; no command sender or tested stop exists.',
      handshakeProbe: true,
    });
  });

  it('only the simulated build carries the persistent nondismissable banner', () => {
    expect(presentBuildMode('preview-sim').bannerText).toBe('SIMULATED — NO MOTOR CONTROL');
    expect(presentBuildMode('preview-live').bannerText).toBeNull();
    expect(presentBuildMode('development').bannerText).toBeNull();
  });

  it('every variant pairs its mode with an explicit motor-disabled statement', () => {
    for (const variant of BUILD_VARIANTS) {
      const mode = presentBuildMode(variant);
      const label = `${mode.statusLabel} ${mode.motorLine}`.toUpperCase();
      expect(
        label.includes('MOTOR DISABLED') || label.includes('NO MOTOR CONTROL'),
        `${variant} must state the motor is disabled or not controlled`,
      ).toBe(true);
    }
  });

  it('no variant makes an affirmative motor claim (connected/stopped/ready/armed as fact)', () => {
    for (const variant of BUILD_VARIANTS) {
      const mode = presentBuildMode(variant);
      const text = `${mode.statusLabel} ${mode.motorLine}`.toLowerCase();
      // Affirmative claim phrases that must never appear in a WP-01 label.
      for (const banned of ['motor connected', 'motor stopped', 'motor ready', 'motor armed']) {
        expect(text).not.toContain(banned);
      }
    }
  });

  it('preview-live UI explicitly disclaims connected/armed status per the spec', () => {
    const mode = presentBuildMode('preview-live');
    expect(mode.motorLine).toContain('not proof of a connected or armed motor');
  });

  it('unknown or missing config values fall back to the conservative simulated mode', () => {
    expect(parseBuildVariant(undefined)).toBe('preview-sim');
    expect(parseBuildVariant('preview-live')).toBe('preview-live');
    expect(parseBuildVariant('garbage')).toBe('preview-sim');
    expect(parseBuildVariant({ nested: true })).toBe('preview-sim');
  });

  it('each EAS profile explicitly selects the matching on-screen build mode', () => {
    for (const variant of BUILD_VARIANTS) {
      expect(eas.build[variant].env.APP_ENV).toBe(variant);
      expect(eas.build[variant].distribution).toBe('internal');
    }
  });
});


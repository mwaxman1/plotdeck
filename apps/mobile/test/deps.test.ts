import { describe, expect, it } from 'vitest';
import appPkg from '../package.json';

const FORBIDDEN = /bluetooth|ble-|speech|voice|expo-audio|expo-av|garmin|nmea|signalk|secure-store|auth|notifee/i;

/**
 * Negative dependency test: WP-02's local read-only diagnostic module is allowed but
 * third-party motor senders, instrument-network and auth packages are not
 * silently enabled. WP-07 explicitly permits one pinned speech module, whose
 * call site requires on-device recognition. Its no-write boundary is tested in
 * motor-diagnostics.test.ts.
 */
describe('mobile dependency allowlist', () => {
  it('installs no unreviewed motor/speech/audio/instrument/auth native modules', () => {
    const deps = Object.keys(appPkg.dependencies ?? {}) as string[];
    const hits = deps.filter((dep) => FORBIDDEN.test(dep) && !['expo-speech-recognition', 'expo-speech'].includes(dep));
    expect(hits).toEqual([]);
    expect(appPkg.dependencies['expo-speech-recognition']).toBe('57.1.0');
    expect(appPkg.dependencies['expo-speech']).toBe('57.0.3');
  });

  it('allows exactly one pinned photo picker and no media-library access (slice 9)', () => {
    const deps = Object.keys(appPkg.dependencies ?? {}) as string[];
    expect(appPkg.dependencies['expo-image-picker']).toBe('57.0.20');
    expect(deps.filter((d) => /image|media|photo|camera|picker/i.test(d))).toEqual(['expo-image-picker']);
  });

  it('depends on the runtime modules WP-01 actually needs', () => {
    const deps = Object.keys(appPkg.dependencies ?? {}) as string[];
    for (const required of ['expo', 'expo-router', 'expo-sqlite', 'expo-battery', 'react-native-safe-area-context', '@maplibre/maplibre-react-native', 'expo-location']) {
      expect(deps).toContain(required);
    }
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const base = join(__dirname, '../modules/plotdeck-motor-diagnostics');
const android = readFileSync(join(base, 'android/src/main/java/app/plotdeck/motor/PlotdeckMotorDiagnosticsModule.kt'), 'utf8');
const ios = readFileSync(join(base, 'ios/PlotdeckMotorDiagnosticsModule.swift'), 'utf8');
const manifest = readFileSync(join(base, 'android/src/main/AndroidManifest.xml'), 'utf8');
const config = JSON.parse(readFileSync(join(base, 'expo-module.config.json'), 'utf8')) as Record<string, unknown>;

describe('native motor diagnostic source boundary', () => {
  it('autolinks Android and iOS capability code', () => {
    expect(JSON.stringify(config)).toContain('PlotdeckMotorDiagnosticsModule');
    expect(android).toContain('Name("PlotdeckMotorDiagnostics")');
    expect(ios).toContain('Name("PlotdeckMotorDiagnostics")');
  });

  it('has no output-stream accessor, raw sender or movement-enable surface; the single write is the template-only handshake', () => {
    for (const source of [android, ios]) {
      expect(source).not.toMatch(/sendBytes|sendCommand|propToggle|movementEnabled"\s+to\s+true/);
      expect(source).toContain('connectDiagnostic');
      expect(source).toContain('disconnect');
    }
    expect(ios).not.toMatch(/OutputStream|outputStream|\.write\s*\(/);
    // The ONLY write in the module happens inside sendHandshake, on the fixed templates.
    const writes = [...android.matchAll(/\.write\s*\(/g)];
    expect(writes).toHaveLength(1);
    expect(android.slice(android.indexOf('fun sendHandshake'), writes[0]!.index)).toContain('sendHandshake');
    // No way to hand the stream or an arbitrary buffer to a caller.
    expect(android).not.toMatch(/fun\s+\w+\s*\([^)]*\bByte\b|return\s+.*OutputStream|outputStream\s*[:,]|\bOutputStream\)/);
    expect(android).toContain('sendSessionHandshake');
    expect(android).toContain('digestHex: String?');
    // The digest is validated as exactly 20 hex bytes and never derived.
    expect(android).toContain('^[0-9A-Fa-f]{40}$');
    expect(android).not.toMatch(/MessageDigest|javax\.crypto|SecureRandom|Random\(/);
    // One-shot per epoch, refused not queued, and Frame B only after Frame A.
    expect(android).toContain('frameAEpoch != thisEpoch');
    expect(android).toContain('frameBEpoch != thisEpoch');
    expect(android).toContain('frameAEpoch == thisEpoch');
  });

  it('embeds no challenge or response byte from the committed replay table (the table is the source of truth, loaded not copied)', () => {
    const table = JSON.parse(readFileSync(join(__dirname, '../../../docs/test-results/protocol-replay-table.json'), 'utf8')) as {
      pairs: { challenge_hex: string; response_hex: string }[];
    };
    expect(table.pairs.length).toBeGreaterThan(0);
    for (const pair of table.pairs) {
      expect(android).not.toContain(pair.response_hex);
      expect(android).not.toContain(pair.challenge_hex.slice(0, 32).toUpperCase());
    }
    // The digest bytes reach the module only through the validated digestHex parameter.
    expect(android).toMatch(/chunked\(2\)\.map \{ it\.toInt\(16\)\.toByte\(\) \}/);
  });

  it('never emits a button frame or the 15 f1 poll body (mutation guard in Kotlin)', () => {
    expect(android).toContain('assertHandshakeTemplate(frame, frameName)');
    expect(android).toContain('CONTROL_FOLLOW_BYTES = byteArrayOf(0x11, 0x22, 0x33, 0x44, 0x55, 0x69.toByte(), 0x99.toByte(), 0xbb.toByte(), 0xf1.toByte())');
    expect(android).toContain('A button/poll body sequence');
  });

  it('requires an explicit Android Bluetooth Connect permission and bonded selection', () => {
    expect(manifest).toContain('android.permission.BLUETOOTH_CONNECT');
    expect(android).toContain('hasConnectPermission()');
    expect(android).toContain('adapter.bondedDevices.firstOrNull');
    expect(android).toContain('Selected service was not advertised');
    expect(android).toContain('OnActivityEntersBackground');
  });

  it('iOS does not pretend SPP or a motor connection is supported', () => {
    expect(ios).toContain('ExternalAccessory');
    expect(ios).toContain('"unsupported"');
    expect(ios).toContain('"movementEnabled": false');
  });
});


describe('slice 19 deeper Android session state', () => {
  const wrapper = readFileSync(join(base, 'index.ts'), 'utf8');

  it('the JS wrapper exports only inspect/connect/handshake-send/status/disconnect/listen', () => {
    const exported = [...wrapper.matchAll(/export (?:async )?function (\w+)/g)].map((m) => m[1]).sort();
    expect(exported).toEqual([
      'addMotorDiagnosticListener',
      'connectMotorDiagnostic',
      'disconnectMotorDiagnostic',
      'inspectIphoneCapability',
      'inspectMotorPlatform',
      'motorDiagnosticStatus',
      'sendMotorSessionHandshake',
    ]);
    // The handshake send is the ONLY send surface, and its only non-id parameter is the
    // optional recorded-digest hex string: no arbitrary-byte API exists.
    expect(wrapper).not.toMatch(/sendBytes|sendBuffer|sendCommand|writeBytes|outputStream|Uint8Array|ArrayBuffer|\bwrite\w*\s*\(/i);
    expect(wrapper).toMatch(/export async function sendMotorSessionHandshake\(address: string, service: string, digestHex: string \| null\)/);
    expect(wrapper).toContain('/^([0-9a-f]{40})$/i');
  });

  it('native events are lifecycle, received bytes and echoed template sends only, tagged with epoch and address', () => {
    expect(android).toContain('Events(EVENT)');
    const events = [...android.matchAll(/sendEvent\(EVENT, mapOf\(\s*"kind" to "(\w+)"/g)].map((m) => m[1]).sort();
    expect(events).toEqual(['chunk', 'phase', 'sent']);
    expect(android).toContain('current.inputStream.read(buffer)');
    expect(android).toMatch(/"epoch" to currentEpoch,\s*"address" to from/);
  });

  it('connect is cancellable and every teardown names its reason', () => {
    for (const reason of ['operator canceled connect', 'operator disconnected', 'app backgrounded', 'remote closed the stream', 'read failed:', 'connect failed:']) {
      expect(android).toContain(reason);
    }
    expect(android).toContain('emitPhase(sessionEpoch, from, "teardown", reason)');
    expect(android).toContain('if (socket !== session || epoch != sessionEpoch) return false');
  });

  it('service inspection reports the cached SDP record without pairing or a fresh query', () => {
    expect(android).toContain('"serviceSource" to "cached-sdp"');
    expect(android).toContain('"auditedServices"');
    expect(android).not.toMatch(/createBond|setPin|setPairingConfirmation|fetchUuidsWithSdp|listenUsingRfcomm/);
  });
});

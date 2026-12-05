import { requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';
import { parseIphoneCapability, uniformCapability, type IphoneCapability } from '../../src/motor/iphoneCapability';
import type { NativeDiagnosticEvent } from '../../src/motor/observations';

export interface BondedDevice {
  readonly name: string;
  readonly address: string;
  readonly services: readonly string[];
  /** Android only: the SDP record cached at bonding, the audited subset, and link facts. */
  readonly serviceSource?: 'cached-sdp';
  readonly auditedServices?: readonly string[];
  readonly deviceType?: 'classic' | 'le' | 'dual' | 'unknown';
  readonly classOfDevice?: string;
  readonly bondState?: 'bonded' | 'not-bonded';
}

export interface MotorInspection {
  readonly platform: string;
  readonly status: string;
  readonly reason: string;
  readonly devices: readonly BondedDevice[];
}

export interface DiagnosticStatus {
  readonly platform: string;
  readonly phase: string;
  readonly epoch?: number;
  readonly bytesReceived?: number;
  /** WP-05b: handshake bytes native actually transmitted (two templates at most per epoch). */
  readonly bytesSent?: number;
  readonly handshakeFrameA?: boolean;
  readonly handshakeFrameB?: boolean;
  readonly lastReceiveMonotonicMs?: number | null;
  readonly address?: string | null;
  readonly teardownReason?: string | null;
  readonly reason?: string;
  readonly movementEnabled: false;
  readonly propState: 'unknown';
}

interface NativeDiagnostics {
  inspect(): Promise<MotorInspection>;
  inspectCapability?(): Promise<unknown>;
  connectDiagnostic(address: string, service: string): Promise<DiagnosticStatus>;
  /** Android only: WP-05b bounded handshake. digestHex null → Frame A; recorded digest → Frame B. */
  sendSessionHandshake?(address: string, service: string, digestHex: string | null): Promise<DiagnosticStatus>;
  status(): Promise<DiagnosticStatus>;
  disconnect(): Promise<DiagnosticStatus>;
  addListener(event: 'onDiagnosticEvent', listener: (event: NativeDiagnosticEvent) => void): { remove(): void };
}

const native = requireOptionalNativeModule('PlotdeckMotorDiagnostics') as NativeDiagnostics | null;

/** Called only after the operator taps Inspect. No permission is requested at launch. */
export async function inspectMotorPlatform(): Promise<MotorInspection> {
  if (native === null) return { platform: Platform.OS, status: 'unavailable', reason: 'Native diagnostic build is not installed.', devices: [] };
  if (Platform.OS === 'android' && Number(Platform.Version) >= 31) {
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      return { platform: 'android', status: 'permission-denied', reason: 'Bluetooth Connect permission was denied.', devices: [] };
    }
  }
  return native.inspect();
}

/** iPhone only, after a tap: three independent read-only checks. Requests no permission. */
export async function inspectIphoneCapability(): Promise<IphoneCapability> {
  if (native?.inspectCapability === undefined) return uniformCapability('unavailable', 'Native iOS inspector is not installed in this build.');
  try {
    return parseIphoneCapability(await native.inspectCapability());
  } catch (error) {
    return uniformCapability('unexpected', `Inspector failed: ${error instanceof Error ? error.message : String(error)}`, new Date().toISOString());
  }
}

export async function connectMotorDiagnostic(address: string, service: string): Promise<DiagnosticStatus> {
  if (native === null) throw new Error('Native diagnostic build is not installed.');
  return native.connectDiagnostic(address, service);
}

/**
 * WP-05b — the only send path in this build. `digestHex` must be null (Frame A, the empty
 * handshake 50 04 00 00) or one of the eight recorded 20-byte digests from the committed
 * replay table (Frame B); the native module assembles the bytes from fixed templates and
 * refuses all else. There is no function here that accepts arbitrary bytes — the only
 * parameter beyond address and service ids is this optional hex digest string.
 */
export async function sendMotorSessionHandshake(address: string, service: string, digestHex: string | null): Promise<DiagnosticStatus> {
  if (digestHex !== null && !/^([0-9a-f]{40})$/i.test(digestHex)) {
    throw new Error('The response digest must be exactly 20 hex bytes from the committed replay table.');
  }
  if (native === null) throw new Error('Native diagnostic build is not installed.');
  if (native.sendSessionHandshake === undefined) {
    throw new Error('The session-handshake probe is not built into this native diagnostic (Android only).');
  }
  return native.sendSessionHandshake(address, service, digestHex);
}

export async function motorDiagnosticStatus(): Promise<DiagnosticStatus> {
  if (native === null) return { platform: Platform.OS, phase: 'unavailable', movementEnabled: false, propState: 'unknown' };
  return native.status();
}

/** Ends the session, or cancels a connect that is still in progress. */
export async function disconnectMotorDiagnostic(): Promise<DiagnosticStatus> {
  if (native === null) return { platform: Platform.OS, phase: 'unavailable', movementEnabled: false, propState: 'unknown' };
  return native.disconnect();
}

/** Read-only lifecycle and received-byte events; returns an unsubscribe function. */
export function addMotorDiagnosticListener(listener: (event: NativeDiagnosticEvent) => void): () => void {
  if (native === null) return () => undefined;
  const subscription = native.addListener('onDiagnosticEvent', listener);
  return () => subscription.remove();
}

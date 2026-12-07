import { requireOptionalNativeModule } from 'expo';
import type { EventSubscription } from 'expo-modules-core';
import type { DiscoveryEvent } from '../../src/garmin/discovery';

interface NativeDiscovery {
  start(): Promise<void>;
  stop(): Promise<void>;
  addListener(name: 'onDiscovery', listener: (event: DiscoveryEvent) => void): EventSubscription;
}
const native = requireOptionalNativeModule<NativeDiscovery>('PlotdeckNetworkDiagnostics');

export function observeDiscovery(listener: (event: DiscoveryEvent) => void): EventSubscription | null {
  return native?.addListener('onDiscovery', listener) ?? null;
}
export async function startDiscovery(): Promise<void> {
  if (native === null) throw new Error('Native network diagnostic build is not installed.');
  await native.start();
}
export async function stopDiscovery(): Promise<void> {
  await native?.stop();
}

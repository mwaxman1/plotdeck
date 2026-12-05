import { usePowerState } from 'expo-battery';
import { useEffect, useSyncExternalStore } from 'react';
import { createSampleLog, phonePower, type PowerSample } from '../power';
import { useNow, usePosition } from './Position';

/** One log per JS runtime, so the runtime range keeps accumulating while any tab is open (F-PWR-01). */
export const powerLog = createSampleLog();

/** Takes a reading once a minute and on any level, charge or workload change. Renders nothing. */
export function PowerSampler(): null {
  const phone = phonePower(usePowerState());
  const { state } = usePosition();
  const workload = `position ${state.kind === 'on' ? 'on' : 'off'}`;
  const now = useNow(60_000);
  useEffect(() => {
    powerLog.push({ atMs: Date.now(), level: phone.level, charge: phone.charge, thermal: phone.thermal, workload });
  }, [now, phone.level, phone.charge, phone.thermal, workload]);
  return null;
}

export function usePowerSamples(): readonly PowerSample[] {
  return useSyncExternalStore(powerLog.subscribe, powerLog.get);
}

import React, { createContext, useContext, useMemo, useState } from 'react';

/** A position being published to a crew session: what leaves, at what precision, until when. */
export interface SharingActivity {
  readonly precision: 'exact' | 'approximate' | 'delayed';
  /** consent expiry, epoch ms */
  readonly untilMs: number;
}

/**
 * App-wide activities that the status rail must show while they last (docs/ux 03 §5
 * escalation rule). Screens that start an activity set it and clear it when it stops;
 * nothing here starts one.
 */
interface ActivityValue {
  readonly sharing: SharingActivity | null;
  setSharing(sharing: SharingActivity | null): void;
  /** the microphone is open for an on-device command */
  readonly listening: boolean;
  setListening(listening: boolean): void;
  /** the user chose the UNDERWAY density mode; never restored across launches (rule R20) */
  readonly underway: boolean;
  setUnderway(underway: boolean): void;
}

const ActivityContext = createContext<ActivityValue | null>(null);

export function ActivityProvider({ children }: { children: React.ReactNode }) {
  const [sharing, setSharing] = useState<SharingActivity | null>(null);
  const [listening, setListening] = useState(false);
  const [underway, setUnderway] = useState(false);
  const value = useMemo<ActivityValue>(
    () => ({ sharing, setSharing, listening, setListening, underway, setUnderway }),
    [sharing, listening, underway],
  );
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}

export function useActivity(): ActivityValue {
  const ctx = useContext(ActivityContext);
  if (ctx === null) throw new Error('useActivity used outside ActivityProvider');
  return ctx;
}

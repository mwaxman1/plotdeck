import type { CapabilityStatus, LinkState } from '../status/capability';

export interface InstrumentSource {
  readonly id: string;
  readonly label: string;
  readonly transport: 'pasted-json' | 'nmea-2000';
  readonly status: CapabilityStatus;
  readonly link: LinkState;
  readonly evidence: string;
  readonly at: string | null;
}

/** Declared inputs only. No live boat adapter or bus is installed. */
export const INSTRUMENT_SOURCES: readonly InstrumentSource[] = [
  { id: 'signal-k', label: 'Signal K delta', transport: 'pasted-json', status: 'NOT BUILT', link: 'not connected', evidence: 'Local parser only; no live feed', at: null },
  { id: 'nmea-2000', label: 'NMEA 2000 bus', transport: 'nmea-2000', status: 'NOT BUILT', link: 'not connected', evidence: 'No bus connected', at: null },
];

/** Every pasted or parsed item carries this (docs/ux 05 Instrument sources). It is not the simulated-build word. */
export const FIXTURE_LABEL = 'FIXTURE · not from the boat';

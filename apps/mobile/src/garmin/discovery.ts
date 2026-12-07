/** D0 observations. An advertisement and a protocol response are distinct evidence. */
export type DiscoveryEvent =
  | { kind: 'reset' }
  | { kind: 'association'; connected: boolean; at: string; evidence: string }
  | { kind: 'advertised'; id: string; name: string; serviceType: string; at: string; evidence: string }
  | { kind: 'response'; id: string; at: string; evidence: string }
  | { kind: 'error'; at: string; evidence: string };

export interface TierEvidence { observed: boolean; at: string | null; evidence: string }
export interface DiscoveryResult {
  association: TierEvidence;
  reachability: TierEvidence;
  data: TierEvidence;
  sonar: TierEvidence;
  services: readonly Extract<DiscoveryEvent, { kind: 'advertised' }>[];
  error: string | null;
}
const unknown: TierEvidence = { observed: false, at: null, evidence: 'Unknown — no observation' };
export const initialDiscovery: DiscoveryResult = {
  association: unknown, reachability: unknown,
  data: { ...unknown, evidence: 'NOT BUILT — no documented decoder' },
  sonar: { ...unknown, evidence: 'NOT BUILT — no measured live stream or decoder' },
  services: [], error: null,
};

export function reduceDiscovery(state: DiscoveryResult, event: DiscoveryEvent): DiscoveryResult {
  switch (event.kind) {
    case 'reset': return initialDiscovery;
    case 'association': return { ...state, association: { observed: event.connected, at: event.at, evidence: event.evidence } };
    case 'advertised': return {
      ...state,
      services: [...state.services.filter(service => service.id !== event.id), event],
    };
    case 'response': {
      const service = state.services.find(item => item.id === event.id);
      return service === undefined ? state : {
        ...state,
        reachability: { observed: true, at: event.at, evidence: `${service.name} · ${service.serviceType} · ${event.evidence}` },
      };
    }
    case 'error': return { ...state, error: event.evidence };
  }
}

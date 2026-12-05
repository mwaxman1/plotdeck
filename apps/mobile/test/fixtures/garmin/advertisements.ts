import type { DiscoveryEvent } from '../../../src/garmin/discovery';

export const at = '2026-09-28T12:00:00.000Z';
export const wifi: DiscoveryEvent = { kind: 'association', connected: true, at, evidence: 'Wi-Fi transport available' };
export const advertised: DiscoveryEvent = { kind: 'advertised', id: 'garmin-http', name: 'ECHOMAP UHD2', serviceType: '_http._tcp.', at, evidence: 'DNS-SD advertisement' };
export const answered: DiscoveryEvent = { kind: 'response', id: 'garmin-http', at, evidence: 'HTTP status line from advertised service' };

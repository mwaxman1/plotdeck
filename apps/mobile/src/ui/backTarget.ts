import type { Href } from 'expo-router';

/** Screen names the back row can show, with the route used when there is no history. */
export const BACK_TARGETS = {
  Chart: '/chart',
  Trips: '/trips',
  Library: '/library',
  Crew: '/crew',
  Boat: '/boat',
  'Motor panel': '/boat/motor',
} as const satisfies Record<string, Href>;
export type BackTarget = keyof typeof BACK_TARGETS;

/** Route names (Expo Router file names) to the name the user sees for that screen. */
const ROUTE_NAMES: Readonly<Record<string, string>> = {
  chart: 'Chart',
  trips: 'Trips',
  library: 'Library',
  crew: 'Crew',
  boat: 'Boat',
  review: 'Restart review',
  command: 'Local commands',
  import: 'Import GPX',
  weather: 'Coastal conditions',
  'boat/motor': 'Motor panel',
  'boat/motor-diagnostics': 'Motor link diagnostics',
  'boat/settings': 'Boat settings',
  'boat/garmin': 'Garmin',
  'boat/instruments': 'Instrument sources',
  'boat/sonar': 'Recorded sonar',
  'chart/packs': 'Chart packs',
  'chart/search': 'Chart search',
  'chart/clearance': 'Route clearance',
  'chart/feature/[fid]': 'Chart object',
  'route/[id]': 'Route editor',
  'route/guidance/[id]': 'Route advice',
  'trip/[id]': 'Trip',
  'catch/[id]': 'Catch',
  'mark/[id]': 'Mark',
  'mark/new': 'New mark',
  'replay/[id]': 'Trip replay',
  'crew/connection': 'Crew connection',
};

interface NavRoute {
  readonly name: string;
  readonly state?: NavState | undefined;
}
interface NavState {
  readonly index?: number | undefined;
  readonly routes: readonly NavRoute[];
}

/**
 * The name of the screen one step back in the stack, so the back row says where it
 * really returns (a Catch can be opened from Trips, Chart or Library). A tab group
 * resolves to its focused tab. Unknown or missing history falls back to the screen's
 * canonical parent.
 */
export function backLabel(state: NavState | undefined, fallback: BackTarget): string {
  if (state === undefined) return fallback;
  const index = state.index ?? state.routes.length - 1;
  let route = state.routes[index - 1];
  // A group route (the tab navigator) names the tab that was focused inside it.
  while (route?.state !== undefined) route = route.state.routes[route.state.index ?? route.state.routes.length - 1];
  return route === undefined ? fallback : (ROUTE_NAMES[route.name] ?? fallback);
}

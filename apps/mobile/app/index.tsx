import { Redirect } from 'expo-router';
import { rootDestination } from '../src/bootflow';
import { useApp } from '../src/state/AppState';

/**
 * A bare cold start (`plotdeck:///`, no path) resolves to `/`. Expo Router has no
 * implicit root: without this file the release bundle booted into "Unmatched Route".
 * Redirect replaces this entry, so back never returns here and the boot flow is
 * consulted exactly once per process — no redirect loop.
 */
export default function Index() {
  const { flow } = useApp();
  return <Redirect href={rootDestination(flow)} />;
}

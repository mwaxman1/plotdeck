import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const APP_DIR = fileURLToPath(new URL('../app', import.meta.url));
const TABS_DIR = join(APP_DIR, '(tabs)');

/**
 * Enumerate the route files Expo Router auto-registers as tab-bar destinations:
 * every file under app/(tabs) except _layout. This is the router's real input, so a
 * stray detail screen under the tabs group shows up here exactly as it does in the
 * bottom bar. The WP-01R artifact shipped seven tabs this way (boat/motor,
 * boat/settings rendered as truncated path labels) while the layout declared five.
 */
function tabRoutes(dir = TABS_DIR, prefix = ''): string[] {
  const routes: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('_')) continue;
    if (entry.isDirectory()) {
      routes.push(...tabRoutes(join(dir, entry.name), `${prefix}${entry.name}/`));
    } else if (entry.name.endsWith('.tsx')) {
      routes.push(prefix + entry.name.replace(/\.tsx$/, ''));
    }
  }
  return routes.sort();
}

/** Tab-bar order comes from the order of Tabs.Screen declarations in the layout. */
function declaredTabOrder(): string[] {
  const layout = readFileSync(join(TABS_DIR, '_layout.tsx'), 'utf8');
  const order: string[] = [];
  for (const match of layout.matchAll(/<Tabs\.Screen name="([^"]+)"/g)) {
    const name = match[1];
    if (name !== undefined) order.push(name);
  }
  return order;
}

const FIVE_TABS = ['boat', 'chart', 'crew', 'library', 'trips'];

describe('bottom tab manifest', () => {
  it('auto-registered routes under (tabs) are exactly the five real tabs', () => {
    // Fails on any detail screen left under the tabs group, even though the layout
    // declares only five Tabs.Screens — that artifact rendered seven tabs.
    expect(tabRoutes()).toEqual(FIVE_TABS);
  });

  it('the tab bar declares exactly five tabs in the Chart/Trips/Library/Crew/Boat order', () => {
    expect(declaredTabOrder()).toEqual(['chart', 'trips', 'library', 'crew', 'boat']);
  });

  it('Boat detail screens live under the root stack, outside the tab bar', () => {
    // Reachable from Boat via its buttons; back must return to the Boat tab.
    for (const detail of ['motor', 'settings']) {
      const path = join(APP_DIR, 'boat', `${detail}.tsx`);
      expect(existsSync(path), `${path} must exist as a root-stack route`).toBe(true);
      expect(existsSync(join(TABS_DIR, 'boat', `${detail}.tsx`))).toBe(false);
    }
  });
});

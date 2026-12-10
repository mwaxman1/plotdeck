import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Text, useWindowDimensions, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../src/state/AppState';
import { FONT, PALETTES, TAB_ICONS, TAB_LABEL_FONT_SIZE, TAB_LABEL_LINE_HEIGHT, TAB_LABEL_MIN_FIT, tabBarHeight } from '../../src/theme/palette';

/**
 * Focused tabs swap to the FILLED glyph so selection is visible without relying on
 * tint alone (color is not a sufficient cue in marine glare). The vendored tab bar
 * cross-fades an active and an inactive icon layer, both rendered through here.
 */
const tabIcon = (tab: keyof typeof TAB_ICONS) => ({ focused, color, size }: { focused: boolean; color: ColorValue; size: number }) => (
  <Ionicons
    name={focused ? TAB_ICONS[tab].focused : TAB_ICONS[tab].inactive}
    size={size}
    color={color as string}
  />
);

/**
 * The tab label. Font scale is never capped (03 §3); at large scale a word that does not fit its
 * tab's width shrinks to fit (down to TAB_LABEL_MIN_FIT of its scaled size) instead of being cut
 * to `Cha…`.
 */
const tabLabel = ({ color, children }: { color: ColorValue; children: string }) => (
  <Text
    numberOfLines={1}
    adjustsFontSizeToFit
    minimumFontScale={TAB_LABEL_MIN_FIT}
    style={{ color, fontFamily: FONT.label, fontSize: TAB_LABEL_FONT_SIZE, lineHeight: TAB_LABEL_LINE_HEIGHT, textAlign: 'center' }}
  >
    {children}
  </Text>
);

export default function TabsLayout() {
  const { settings } = useApp();
  const palette = PALETTES[settings.palette];
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const height = tabBarHeight(fontScale, insets.bottom);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: palette.canvas },
        tabBarStyle: { backgroundColor: palette.panel, borderTopColor: palette.panel, borderTopWidth: 1, ...(height === undefined ? {} : { height }) },
        tabBarLabel: tabLabel,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.secondary,
        tabBarLabelStyle: {
          fontFamily: FONT.label,
          fontSize: TAB_LABEL_FONT_SIZE,
          lineHeight: TAB_LABEL_LINE_HEIGHT,
        },
      }}
    >
      <Tabs.Screen name="chart" options={{ title: 'Chart', tabBarIcon: tabIcon('chart') }} />
      <Tabs.Screen name="trips" options={{ title: 'Trips', tabBarIcon: tabIcon('trips') }} />
      <Tabs.Screen name="library" options={{ title: 'Library', tabBarIcon: tabIcon('library') }} />
      <Tabs.Screen name="crew" options={{ title: 'Crew', tabBarIcon: tabIcon('crew') }} />
      <Tabs.Screen name="boat" options={{ title: 'Boat', tabBarIcon: tabIcon('boat') }} />
    </Tabs>
  );
}

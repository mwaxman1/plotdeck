import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { Palette } from '../theme/palette';

/** Hairline between groups inside one panel; a panel is never nested in a panel (docs/ux 03 §2). */
export function Divider({ palette }: { palette: Palette }) {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: StyleSheet.hairlineWidth, backgroundColor: palette.secondary }} />;
}

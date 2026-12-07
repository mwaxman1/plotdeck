import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FONT, SPACE, type Palette } from '../theme/palette';

/** Persistent, nondismissable simulated-mode banner. There is no close affordance by design. */
export function Banner({ text, palette }: { text: string; palette: Palette }) {
  return (
    <View
      style={[styles.banner, { backgroundColor: palette.bannerBg }]}
      accessibilityRole="alert"
      accessibilityLabel={text}
    >
      <Ionicons name="alert-circle" size={SPACE.s20} color={palette.bannerText} />
      <Text style={[styles.text, { color: palette.bannerText }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.s8,
    minHeight: SPACE.s48,
    paddingHorizontal: SPACE.s16,
  },
  text: { fontFamily: FONT.labelSemibold, fontSize: 14, lineHeight: 20, textAlign: 'center' },
});

import { Ionicons } from '@expo/vector-icons';
import { router, useNavigation } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { FONT, SPACE, TOUCH_TARGET, type Palette } from '../theme/palette';
import { BACK_TARGETS, backLabel, type BackTarget } from './backTarget';

/**
 * The 48dp row at the top of every stack screen (docs/ux 00-CANON §2): a chevron and the
 * name of where it returns. Headers are hidden app-wide, so without it a stack screen has
 * no visible way back (gap G7). `to` is the canonical parent, used when there is no
 * history (a cold deep link) or the previous screen is unknown.
 */
export function BackRow({ to, palette }: { to: BackTarget; palette: Palette }) {
  const navigation = useNavigation();
  const name = backLabel(navigation.getState(), to);
  return (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.dismissTo(BACK_TARGETS[to]))}
      accessibilityRole="button"
      accessibilityLabel={`Back to ${name}`}
      hitSlop={SPACE.s8}
      style={({ pressed }) => [styles.back, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name="chevron-back" size={SPACE.s20} color={palette.accent} />
      <Text style={[styles.label, { color: palette.accent }]}>{name}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: { minHeight: TOUCH_TARGET, flexDirection: 'row', alignItems: 'center', gap: SPACE.s4, alignSelf: 'flex-start', paddingRight: SPACE.s16 },
  label: { fontFamily: FONT.labelSemibold, fontSize: 15, lineHeight: 22 },
});

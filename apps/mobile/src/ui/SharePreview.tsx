import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT, GUTTER, RADIUS, SCRIM, SPACE, TOUCH_TARGET, type Palette } from '../theme/palette';
import { AppButton } from './Blocks';
import { useReducedMotion } from './motion';

/** Everything a share preview must state before anything leaves the phone (rule R14). */
export interface ShareContent {
  /** who receives it, or where the file goes */
  readonly audience: string;
  /** each field that leaves, with the exact value sent */
  readonly leaving: readonly { readonly label: string; readonly value: string }[];
  /** each field that stays on this phone */
  readonly withheld: readonly string[];
  /** how precise any position in it is */
  readonly precision: string;
  /** the share action, named for what it does */
  readonly action: string;
}

/**
 * The share preview sheet (docs/ux 03 §5): recipient or destination, each field leaving,
 * each field withheld, the position precision, and two buttons — the share action and
 * `Cancel`. One sheet at a time; it closes by Cancel, the scrim, or system back.
 */
export function SharePreview({
  content,
  onConfirm,
  onCancel,
  palette,
}: {
  content: ShareContent | null;
  onConfirm: () => void;
  onCancel: () => void;
  palette: Palette;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  return (
    <Modal visible={content !== null} transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={onCancel}>
      <View style={styles.modal}>
        <Pressable style={styles.scrim} onPress={onCancel} accessibilityRole="button" accessibilityLabel="Cancel share" />
        {content === null ? null : (
          <View style={[styles.sheet, { backgroundColor: palette.panel, paddingBottom: Math.max(insets.bottom, SPACE.s16) }]} accessibilityViewIsModal>
            <Text style={[styles.title, { color: palette.text }]} accessibilityRole="header">
              What leaves this phone
            </Text>
            <ScrollView contentContainerStyle={styles.list}>
              <Text style={[styles.eyebrow, { color: palette.secondary }]}>TO</Text>
              <Text style={[styles.body, { color: palette.text }]}>{content.audience}</Text>
              <Text style={[styles.eyebrow, { color: palette.secondary }]}>SENT</Text>
              {content.leaving.map((f) => (
                <View key={f.label} style={[styles.row, { borderBottomColor: palette.canvas }]} accessible accessibilityLabel={`Sent: ${f.label}: ${f.value}`}>
                  <Text style={[styles.label, { color: palette.secondary }]}>{f.label}</Text>
                  <Text style={[styles.value, { color: palette.text }]}>{f.value}</Text>
                </View>
              ))}
              <Text style={[styles.eyebrow, { color: palette.secondary }]}>POSITION PRECISION</Text>
              <Text style={[styles.body, { color: palette.text }]}>{content.precision}</Text>
              <Text style={[styles.eyebrow, { color: palette.secondary }]}>STAYS ON THIS PHONE</Text>
              <Text style={[styles.body, { color: palette.text }]}>{content.withheld.length === 0 ? 'Nothing else is attached.' : content.withheld.join(' · ')}</Text>
            </ScrollView>
            <AppButton label={content.action} onPress={onConfirm} palette={palette} tone="primary" />
            <AppButton label="Cancel" onPress={onCancel} palette={palette} />
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modal: { flex: 1, justifyContent: 'flex-end', backgroundColor: SCRIM },
  scrim: { flex: 1 },
  sheet: { maxHeight: '85%', borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, paddingTop: SPACE.s16, paddingHorizontal: GUTTER, gap: SPACE.s8 },
  title: { fontFamily: FONT.labelSemibold, fontSize: 20, lineHeight: 26 },
  list: { gap: SPACE.s8, paddingBottom: SPACE.s16 },
  eyebrow: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.8, paddingTop: SPACE.s8 },
  body: { fontFamily: FONT.label, fontSize: 15, lineHeight: 22 },
  row: { minHeight: TOUCH_TARGET, borderBottomWidth: StyleSheet.hairlineWidth, justifyContent: 'center', gap: 2 },
  label: { fontFamily: FONT.labelSemibold, fontSize: 13, lineHeight: 18 },
  value: { fontFamily: FONT.monoMedium, fontSize: 14, lineHeight: 20 },
});

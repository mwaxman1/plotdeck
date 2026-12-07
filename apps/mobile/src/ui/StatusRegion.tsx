import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BuildModePresentation } from '../buildmode';
import { buildStatusItems, compactStatus, type StatusInputs } from '../status/statusModel';
import { FONT, GUTTER, SCRIM, SPACE, STATUS_FONT_SIZE, TOUCH_TARGET, type Palette } from '../theme/palette';
import { useDensity } from './density';
import { useReducedMotion } from './motion';

/** Compact, accessible rail. Full source/unknown values are in a one-tap detail sheet. */
export function StatusRegion({
  mode,
  inputs,
  palette,
  underway,
  onUnderway,
}: {
  mode: BuildModePresentation;
  inputs: StatusInputs;
  palette: Palette;
  /** the user chose UNDERWAY controls (decision D7, option A: manual only) */
  underway?: boolean;
  onUnderway?: (on: boolean) => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  // A density mode never changes while a sheet is open (docs/ux 03 §9): the choice is held
  // here and applied as the sheet closes.
  const [wantUnderway, setWantUnderway] = useState<boolean | null>(null);
  const close = () => {
    setDetailsOpen(false);
    if (wantUnderway !== null && wantUnderway !== underway) onUnderway?.(wantUnderway);
    setWantUnderway(null);
  };
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const d = useDensity();
  // FISHING shows the rail's values larger; the slots and their order never change (R16).
  const big = d.mode === 'PLANNING' ? null : { fontSize: d.mode === 'FISHING' ? 18 : 20, lineHeight: 24 };
  const go = (href: NonNullable<(typeof items)[number]['home']> | '/review') => {
    close();
    router.push(href);
  };
  const nextUnderway = wantUnderway ?? underway === true;
  const summary = compactStatus(mode, inputs);
  const items = buildStatusItems(mode, inputs);
  const positionProblem = summary.position === 'unknown' || summary.position === 'denied' || /^(STALE|FAILED)/.test(summary.position);

  return (
    <>
      <Pressable
        onPress={() => setDetailsOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={summary.spoken}
        accessibilityHint="Opens build, position, motor and connectivity details"
        style={({ pressed }) => [
          styles.rail,
          { backgroundColor: palette.panel, borderBottomColor: palette.canvas },
          pressed && { opacity: 0.8 },
        ]}
      >
        <View style={styles.railGroup}>
          <Ionicons name={mode.variant === 'preview-sim' ? 'alert-circle' : 'information-circle'} size={16} color={palette.warning} />
          <Text style={[styles.build, big, { color: palette.text }]}>{summary.build}</Text>
        </View>
        <View style={styles.railGroup}>
          <Text style={[styles.label, big, { color: palette.secondary }]}>POS</Text>
          <Text style={[styles.value, big, { color: positionProblem ? palette.warning : palette.text }]}>{summary.position}</Text>
        </View>
        <Text style={[styles.motor, big, { color: palette.secondary }]}>{summary.motor}</Text>
        {summary.escalation === null ? null : (
          // UNDERWAY puts the escalation slot on a second row; the three fixed slots keep row 1.
          <View style={[styles.railGroup, d.mode === 'UNDERWAY' && styles.secondRow]}>
            <Ionicons name="alert-circle" size={16} color={palette.warning} />
            <Text style={[styles.value, big, { color: palette.warning }]}>{summary.escalation}</Text>
          </View>
        )}
        <Ionicons name="chevron-down" size={16} color={palette.secondary} />
      </Pressable>
      <Modal visible={detailsOpen} transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={close}>
        <View style={styles.modal}>
          <Pressable style={styles.scrim} onPress={close} accessibilityRole="button" accessibilityLabel="Close status details" />
          <View
            style={[styles.sheet, { backgroundColor: palette.panel, paddingBottom: Math.max(insets.bottom, SPACE.s16) }]}
            accessibilityViewIsModal
          >
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: palette.text }]}>Current status</Text>
              <Pressable
                onPress={close}
                accessibilityRole="button"
                accessibilityLabel="Close status details"
                style={styles.close}
              >
                <Ionicons name="close" size={24} color={palette.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.detailList}>
              {items.map((item) => {
                const home = item.home;
                const row = (
                  <>
                    <Text style={[styles.detailLabel, { color: palette.secondary }]}>{item.shortLabel}</Text>
                    <View style={styles.detailEnd}>
                      <Text style={[styles.detailValue, { color: palette.text }]}>{item.value}</Text>
                      {home === undefined ? null : <Ionicons name="chevron-forward" size={16} color={palette.secondary} />}
                    </View>
                  </>
                );
                return home === undefined ? (
                  <View key={item.id} style={[styles.detailRow, { borderBottomColor: palette.canvas }]} accessible accessibilityLabel={item.spoken}>
                    {row}
                  </View>
                ) : (
                  <Pressable
                    key={item.id}
                    onPress={() => go(home)}
                    accessibilityRole="button"
                    accessibilityLabel={item.spoken}
                    accessibilityHint="Opens the screen this comes from"
                    style={({ pressed }) => [styles.detailRow, { borderBottomColor: palette.canvas }, pressed && { opacity: 0.7 }]}
                  >
                    {row}
                  </Pressable>
                );
              })}
              {onUnderway === undefined ? null : (
                <Pressable
                  onPress={() => setWantUnderway(!nextUnderway)}
                  accessibilityRole="button"
                  accessibilityLabel={nextUnderway ? 'Use standard controls' : 'Use underway controls'}
                  accessibilityHint="Applies when this sheet closes"
                  style={({ pressed }) => [styles.detailRow, { borderBottomColor: palette.canvas }, pressed && { opacity: 0.7 }]}
                >
                  <Text style={[styles.detailLabel, { color: palette.accent }]}>{nextUnderway ? 'Use standard controls' : 'Use underway controls'}</Text>
                  <Text style={[styles.detailValue, { color: palette.secondary }]}>
                    {wantUnderway !== null && wantUnderway !== underway ? 'applies when this sheet closes' : nextUnderway ? 'underway on' : 'larger controls, less text'}
                  </Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => go('/review')}
                accessibilityRole="button"
                accessibilityLabel="Review last session"
                style={({ pressed }) => [styles.detailRow, { borderBottomColor: palette.canvas }, pressed && { opacity: 0.7 }]}
              >
                <Text style={[styles.detailLabel, { color: palette.accent }]}>Review last session</Text>
                <Ionicons name="chevron-forward" size={16} color={palette.secondary} />
              </Pressable>
              <Text style={[styles.footnote, { color: palette.secondary }]}>Unknown means no measured source is connected. This screen cannot control the motor.</Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  rail: {
    minHeight: TOUCH_TARGET,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: GUTTER,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACE.s8,
  },
  railGroup: { flexDirection: 'row', alignItems: 'center', gap: SPACE.s4 },
  build: { fontFamily: FONT.labelSemibold, fontSize: STATUS_FONT_SIZE, lineHeight: 16 },
  label: { fontFamily: FONT.labelSemibold, fontSize: STATUS_FONT_SIZE, lineHeight: 16 },
  value: { fontFamily: FONT.monoMedium, fontSize: STATUS_FONT_SIZE, lineHeight: 16 },
  motor: { fontFamily: FONT.labelSemibold, fontSize: STATUS_FONT_SIZE, lineHeight: 16 },
  modal: { flex: 1, justifyContent: 'flex-end', backgroundColor: SCRIM },
  secondRow: { flexBasis: '100%' },
  detailEnd: { flexDirection: 'row', alignItems: 'center', gap: SPACE.s4, flexShrink: 1 },
  scrim: { flex: 1 },
  sheet: { maxHeight: '75%', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: SPACE.s8, paddingHorizontal: GUTTER },
  sheetHead: { minHeight: TOUCH_TARGET, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontFamily: FONT.labelSemibold, fontSize: 20, lineHeight: 28 },
  close: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  detailList: { paddingBottom: SPACE.s24 },
  detailRow: { minHeight: TOUCH_TARGET, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACE.s16, borderBottomWidth: StyleSheet.hairlineWidth },
  detailLabel: { fontFamily: FONT.labelSemibold, fontSize: 13, lineHeight: 20 },
  detailValue: { fontFamily: FONT.monoMedium, fontSize: 13, lineHeight: 20, flexShrink: 1, textAlign: 'right' },
  footnote: { fontFamily: FONT.label, fontSize: 14, lineHeight: 20, paddingTop: SPACE.s16 },
});

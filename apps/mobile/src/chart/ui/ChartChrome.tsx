import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT, GUTTER, RADIUS, SCRIM, SPACE, type Palette } from '../../theme/palette';
import { Ionicons } from '@expo/vector-icons';
import { AppButton, ToolButton, type IconName } from '../../ui/Blocks';
import { columnFits, type LegendItem, type ListedEntry, type PackStripKind, type SymbolId } from '../chartUi';
import type { WeatherSheetModel } from '../weatherSheet';

/**
 * The line above the map: at least 32dp, and a 48dp hit area that reaches into the map. Opens the
 * pack screen. It grows to two lines at large font scale instead of cutting the text (R23).
 */
export function PackStrip({
  kind,
  text,
  label,
  onPress,
  palette,
}: {
  kind: PackStripKind;
  text: string;
  label: string;
  onPress: () => void;
  palette: Palette;
}) {
  const color = kind === 'problem' ? palette.error : kind === 'overzoom' || kind === 'base' ? palette.warning : palette.text;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ bottom: SPACE.s16 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens chart packs."
      style={[styles.strip, { backgroundColor: palette.panel }]}
    >
      <Text numberOfLines={2} style={[styles.stripText, { color }]}>
        {text}
      </Text>
    </Pressable>
  );
}

export interface ColumnItem {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
  readonly selectedIcon?: IconName;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}

/**
 * Tools over the map's trailing edge, vertically centred (03 §4). Nothing else floats. The native
 * compass and scale bar sit at the corners; the column stays clear of them by being centred.
 */
export function ToolColumn({ items, palette }: { items: readonly ColumnItem[]; palette: Palette }) {
  // A short map (large font scale, landscape) must not push tools over the pack strip's hit area
  // or the context bar: the column stays inside its box and scrolls only when the tools overflow.
  // When they fit it stays a plain box-none View, so the map still pans between the tools.
  const [box, setBox] = useState<number | null>(null);
  const tools = items.map((t) => (
    <ToolButton
      key={t.id}
      label={t.label}
      icon={t.icon}
      {...(t.selectedIcon === undefined ? {} : { selectedIcon: t.selectedIcon })}
      {...(t.selected === undefined ? {} : { selected: t.selected })}
      disabled={t.disabled === true}
      onPress={t.onPress}
      palette={palette}
    />
  ));
  return (
    <View style={styles.column} pointerEvents="box-none" onLayout={(e) => setBox(e.nativeEvent.layout.height)}>
      {box !== null && !columnFits(items.length, box) ? (
        <ScrollView contentContainerStyle={styles.columnBody} showsVerticalScrollIndicator={false}>
          {tools}
        </ScrollView>
      ) : (
        <View style={[styles.flex, styles.columnBody]} pointerEvents="box-none">
          {tools}
        </View>
      )}
    </View>
  );
}

/** The legend tool at the map's leading bottom corner. */
/**
 * The search box over the map's top edge (the Google Maps pattern). It is a button: the search
 * itself opens on its own screen with the keyboard up. It stops short of the tool column.
 */
/** The search box's bottom edge inside the map, plus 8dp: where the native scale bar moves to. */
export const SEARCH_BOX_CLEARANCE = SPACE.s16 + SPACE.s8 + SPACE.s48 + SPACE.s8;

export function SearchPill({ onPress, palette }: { onPress: () => void; palette: Palette }) {
  return (
    <View style={styles.searchBox} pointerEvents="box-none">
      <Pressable
        onPress={onPress}
        accessibilityRole="search"
        accessibilityLabel="Search places, marks, routes and positions"
        style={({ pressed }) => [styles.searchPill, { backgroundColor: palette.panel, borderColor: palette.secondary, opacity: pressed ? 0.85 : 1 }]}
      >
        <Ionicons name="search" size={20} color={palette.secondary} />
        <Text numberOfLines={1} style={[styles.line, styles.flex, { color: palette.secondary }]}>
          Search places, marks, positions
        </Text>
      </Pressable>
    </View>
  );
}

export function LegendTool({ open, onPress, palette }: { open: boolean; onPress: () => void; palette: Palette }) {
  return (
    <View style={styles.legendTool} pointerEvents="box-none">
      <ToolButton label="Legend" icon="list-outline" selectedIcon="list" selected={open} onPress={onPress} palette={palette} />
    </View>
  );
}

/** A small drawing of the symbol, from the same circle and line shapes the map uses. */
export function Swatch({ id, palette }: { id: SymbolId; palette: Palette }) {
  const ring = (size: number, width: number, color: string, fill?: string) => ({
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: width,
    borderColor: color,
    backgroundColor: fill ?? 'transparent',
  });
  const line = (width: number, color: string) => <View style={{ width: 28, height: width, backgroundColor: color }} />;
  let glyph: React.ReactNode;
  switch (id) {
    case 'ownship':
      glyph = <View style={ring(20, 4, palette.text, palette.panel)} />;
      break;
    case 'ownship-stale':
      glyph = <View style={ring(20, 2, palette.warning, palette.panel)} />;
      break;
    case 'accuracy':
      glyph = <View style={ring(24, 1.5, palette.text)} />;
      break;
    case 'route':
      glyph = line(3, palette.accent);
      break;
    case 'draft':
      glyph = <View style={{ padding: 1, backgroundColor: palette.panel }}>{line(3, palette.warning)}</View>;
      break;
    case 'track':
      glyph = line(1.5, palette.secondary);
      break;
    case 'mark':
      glyph = <View style={ring(14, 0, palette.text, palette.text)} />;
      break;
    case 'nogo':
      glyph = (
        <View style={[ring(22, 2, palette.error), styles.center]}>
          <View style={ring(14, 0, palette.error, palette.error)} />
        </View>
      );
      break;
    case 'catch':
      glyph = (
        <View style={[ring(16, 2, palette.accent), styles.center]}>
          <View style={ring(6, 0, palette.accent, palette.accent)} />
        </View>
      );
      break;
    case 'crew':
      glyph = (
        <View style={[ring(18, 2, palette.accent, palette.panel), styles.center]}>
          <View style={ring(6, 0, palette.accent, palette.accent)} />
        </View>
      );
      break;
    case 'crew-stale':
      glyph = <View style={ring(18, 2, palette.warning, palette.panel)} />;
      break;
    case 'coverage':
      glyph = line(2, palette.warning);
      break;
    case 'rings':
      glyph = <View style={ring(22, 1.5, palette.secondary)} />;
      break;
    case 'measure':
      glyph = line(2, palette.text);
      break;
    case 'preview':
      glyph = <View style={ring(18, 3, palette.warning, palette.panel)} />;
      break;
    case 'pin':
      glyph = (
        <View style={[ring(24, 4, palette.warning, palette.panel), styles.center]}>
          <View style={ring(8, 0, palette.text, palette.text)} />
        </View>
      );
      break;
  }
  return (
    <View style={styles.swatch} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {glyph}
    </View>
  );
}

/**
 * The legend sheet: every symbol on the map now, with its word, then the accessible list of the
 * same items. A sheet is the one transient choice surface; it closes before anything else opens.
 */
export function LegendSheet({
  visible,
  items,
  list,
  chartLines,
  reducedMotion,
  onClose,
  palette,
}: {
  visible: boolean;
  items: readonly LegendItem[];
  list: readonly ListedEntry[];
  chartLines: readonly string[];
  reducedMotion: boolean;
  onClose: () => void;
  palette: Palette;
}) {
  // The sheet's last control (Close) must clear the system navigation bar.
  const insets = useSafeAreaInsets();
  return (
    <Modal
      transparent
      visible={visible}
      animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
      // Edge-to-edge from its first frame like the app window, so the sheet does not draw high and
      // then drop when the window insets arrive (S22 2026-11-27, reduced motion). The sheet pads
      // its bottom by the inset itself.
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.scrim}>
        <Pressable style={styles.flex} onPress={onClose} accessibilityLabel="Close legend" accessibilityRole="button" />
        <View style={[styles.sheet, { backgroundColor: palette.panel }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.sheetBody, { paddingBottom: GUTTER + insets.bottom }]}>
            <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
              Legend
            </Text>
            {items.length === 0 ? (
              <Text style={[styles.line, { color: palette.secondary }]}>Nothing is plotted on the sheet yet.</Text>
            ) : (
              items.map((it) => (
                <View key={it.id} style={styles.item} accessible accessibilityLabel={`${it.word}: ${it.shape}`}>
                  <Swatch id={it.id} palette={palette} />
                  <View style={styles.flex}>
                    <Text style={[styles.itemWord, { color: palette.text }]}>{it.word}</Text>
                    <Text style={[styles.small, { color: palette.secondary }]}>{it.shape}</Text>
                  </View>
                </View>
              ))
            )}
            {chartLines.map((l) => (
              <Text key={l} style={[styles.small, { color: palette.secondary }]}>
                {l}
              </Text>
            ))}
            <Text accessibilityRole="header" style={[styles.eyebrow, { color: palette.secondary }]}>
              ON THE MAP, BY KIND
            </Text>
            {list.length === 0 ? (
              <Text style={[styles.line, { color: palette.secondary }]}>No marks, catches, routes or position to list.</Text>
            ) : (
              list.map((e) => (
                <Text key={e.key} style={[styles.line, { color: palette.text }]}>
                  {e.text}
                </Text>
              ))
            )}
            <AppButton label="Close" onPress={onClose} palette={palette} tone="primary" />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** The two context-bar entries: Local commands (opens the screen only) and the weather sheet. */
export function ContextTools({
  title,
  onMic,
  onWeather,
  weatherOpen,
  more,
  palette,
}: {
  title: string;
  onMic: () => void;
  onWeather: () => void;
  weatherOpen: boolean;
  /** Present on the short position and trip bars: shows or hides the rest of the bar. */
  more?: { readonly expanded: boolean; readonly onToggle: () => void } | undefined;
  palette: Palette;
}) {
  return (
    <View style={styles.contextHead}>
      <Text style={[styles.headTitle, styles.flex, { color: palette.secondary }]}>{title}</Text>
      <ToolButton label="Local commands" icon="mic-outline" onPress={onMic} palette={palette} />
      <ToolButton label="Coastal conditions" icon="partly-sunny-outline" selectedIcon="partly-sunny" selected={weatherOpen} onPress={onWeather} palette={palette} />
      {more === undefined ? null : (
        <ToolButton
          label={more.expanded ? 'Show less' : 'Show more'}
          icon={more.expanded ? 'chevron-down' : 'chevron-up'}
          onPress={more.onToggle}
          palette={palette}
        />
      )}
    </View>
  );
}

/**
 * The weather sheet: cached conditions only, each line with its age, alerts first. It never fetches;
 * `Open conditions` goes to the Coastal conditions screen, where refreshing lives.
 */
export function WeatherSheet({
  visible,
  model,
  reducedMotion,
  onOpenConditions,
  onClose,
  palette,
}: {
  visible: boolean;
  model: WeatherSheetModel;
  reducedMotion: boolean;
  onOpenConditions: () => void;
  onClose: () => void;
  palette: Palette;
}) {
  const insets = useSafeAreaInsets();
  const block = (heading: string, lines: readonly string[]) => (
    <>
      <Text accessibilityRole="header" style={[styles.eyebrow, { color: palette.secondary }]}>
        {heading}
      </Text>
      {lines.map((l, i) => (
        <Text key={`${i}-${l}`} style={[styles.line, { color: palette.text }]}>
          {l}
        </Text>
      ))}
    </>
  );
  return (
    <Modal
      transparent
      visible={visible}
      animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
      // Edge-to-edge from its first frame like the app window, so the sheet does not draw high and
      // then drop when the window insets arrive (S22 2026-11-27, reduced motion). The sheet pads
      // its bottom by the inset itself.
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.scrim}>
        <Pressable style={styles.flex} onPress={onClose} accessibilityLabel="Close conditions" accessibilityRole="button" />
        <View style={[styles.sheet, { backgroundColor: palette.panel }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.sheetBody, { paddingBottom: GUTTER + insets.bottom }]}>
            <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
              Coastal conditions
            </Text>
            {model.empty !== null ? (
              <Text style={[styles.line, { color: palette.text }]}>{model.empty}</Text>
            ) : (
              <>
                {model.alerts === null ? null : block('ALERTS', [model.alerts.text, ...model.alerts.entries])}
                {block('MARINE ZONE', model.zone)}
                {block('CURRENT VALUES', model.conditions)}
                {block('NEXT TIDES', model.tides)}
              </>
            )}
            <Text style={[styles.small, { color: palette.secondary }]}>Cached data with its age. Planning information only; this sheet never refreshes.</Text>
            <AppButton label="Open conditions" onPress={onOpenConditions} palette={palette} tone="primary" />
            <AppButton label="Close" onPress={onClose} palette={palette} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  contextHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.s8 },
  headTitle: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.8 },
  center: { alignItems: 'center', justifyContent: 'center' },
  strip: { minHeight: 32, justifyContent: 'center', paddingHorizontal: GUTTER, zIndex: 2 },
  stripText: { fontFamily: FONT.labelSemibold, fontSize: 13, lineHeight: 18 },
  column: { position: 'absolute', top: SPACE.s16 + SPACE.s8, bottom: SPACE.s8, right: SPACE.s8 },
  columnBody: { flexGrow: 1, justifyContent: 'center', gap: SPACE.s8 },
  legendTool: { position: 'absolute', left: SPACE.s8, bottom: SPACE.s8 },
  // Below the pack strip's 16dp hit-slop like the column; leaves the trailing 64dp to the column.
  searchBox: { position: 'absolute', top: SPACE.s16 + SPACE.s8, left: SPACE.s8, right: SPACE.s64 },
  searchPill: { minHeight: SPACE.s48, borderRadius: SPACE.s48 / 2, borderWidth: 1, paddingHorizontal: SPACE.s16, flexDirection: 'row', alignItems: 'center', gap: SPACE.s8 },
  scrim: { flex: 1, backgroundColor: SCRIM, justifyContent: 'flex-end' },
  sheet: { maxHeight: '75%', borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet },
  sheetBody: { padding: GUTTER, gap: SPACE.s8 },
  heading: { fontFamily: FONT.labelSemibold, fontSize: 17, lineHeight: 24 },
  eyebrow: { fontFamily: FONT.labelSemibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.8, marginTop: SPACE.s16 },
  item: { flexDirection: 'row', alignItems: 'center', gap: SPACE.s12, minHeight: SPACE.s48 },
  swatch: { width: 40, alignItems: 'center', justifyContent: 'center' },
  itemWord: { fontFamily: FONT.labelSemibold, fontSize: 14, lineHeight: 20 },
  line: { fontFamily: FONT.label, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: FONT.label, fontSize: 12, lineHeight: 16 },
});

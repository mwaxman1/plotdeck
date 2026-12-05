import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { capabilityBadge, type CapabilityStatus, type LinkState } from '../status/capability';
import { CONTROL_GAP, FONT, GUTTER, RADIUS, SPACE, TOUCH_TARGET, ZONE_GAP, type Palette } from '../theme/palette';
import { useDensity } from './density';
import { chipStacks, rowStacks } from './rowLayout';
import { uxStateColor, uxStateText, type UxState } from './uxState';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * Scrollable screen content: 16dp gutters, 24dp gaps between zones, extra bottom padding.
 * `footer` is a fixed region under the scroll for the screen's one primary action, so it
 * never sits below a long list (gap G17). It holds only its controls (no fixed height).
 */
export function Screen({ children, bottomInset = 0, footer }: { children: React.ReactNode; bottomInset?: number; footer?: React.ReactNode }) {
  const scroll = (
    <ScrollView
      style={styles.flex}
      // Without this the first tap on a button while the keyboard is up only dismisses it.
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingHorizontal: GUTTER,
        paddingTop: SPACE.s20,
        paddingBottom: SPACE.s32 + bottomInset,
        gap: ZONE_GAP,
      }}
    >
      {children}
    </ScrollView>
  );
  if (footer === undefined || footer === null) return scroll;
  return (
    <View style={styles.flex}>
      {scroll}
      <View style={styles.footer}>{footer}</View>
    </View>
  );
}

/** Content zone card. Palette-backed when used by the refreshed screens. */
export function Panel({ children, style, palette }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; palette?: Palette }) {
  return <View style={[styles.panel, palette !== undefined && { backgroundColor: palette.panel, borderColor: palette.canvas }, style]}>{children}</View>;
}

export function Heading({ children, palette }: { children: React.ReactNode; palette: Palette }) {
  return <Text style={[styles.heading, { color: palette.text }]}>{children}</Text>;
}

export function Body({ children, palette }: { children: React.ReactNode; palette: Palette }) {
  const d = useDensity();
  // UNDERWAY: one line of body text; the full sentence stays in the accessibility label.
  const oneLine = d.mode === 'UNDERWAY';
  return (
    <Text style={[styles.body, d.body, { color: palette.text }]} numberOfLines={oneLine ? 1 : undefined}>
      {children}
    </Text>
  );
}

/** Section heading inside a screen (17/24 semibold); replaces body text used as a heading. */
export function Section({ children, palette }: { children: React.ReactNode; palette: Palette }) {
  return (
    <Text style={[styles.section, { color: palette.text }]} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function SecondaryText({ children, palette }: { children: React.ReactNode; palette: Palette }) {
  return <Text style={[styles.body, { color: palette.secondary }]}>{children}</Text>;
}

/** Label + measured value pair; values use JetBrains Mono. A UxState value renders its honest label and color. */
export function Row({
  label,
  value: raw,
  palette,
  valueColor: color,
  valueFont,
}: {
  label: string;
  value: string | UxState;
  palette: Palette;
  valueColor?: string;
  valueFont?: string;
}) {
  const d = useDensity();
  const value = typeof raw === 'string' ? raw : uxStateText(raw);
  const valueColor = typeof raw === 'string' ? color : uxStateColor(raw, palette);
  const { fontScale } = useWindowDimensions();
  // A long value, or any value at large font scale, stacks under its label instead of being
  // squeezed or breaking the label mid-word (03 §3).
  const stacked = rowStacks(value, fontScale);
  return (
    <View style={stacked ? styles.rowStacked : styles.row}>
      <Text style={[styles.rowLabel, { color: palette.secondary }]}>{label}</Text>
      <Text
        style={[styles.rowValue, d.mode !== 'PLANNING' && d.data, { color: valueColor ?? palette.text }, valueFont !== undefined && { fontFamily: valueFont }, stacked && { textAlign: 'left' }]}
        accessibilityLabel={`${label}: ${value}`}
      >
        {value}
      </Text>
    </View>
  );
}

/**
 * Capability ledger row (rule R12, decision D9): the capability, its maturity (one of the six
 * 09 §1 words, coloured and weighted by capabilityBadge) and, separately, its link state.
 * The two are never merged into one verdict.
 */
export function CapabilityStatusRow({ label, status, link, palette }: { label: string; status: CapabilityStatus; link: LinkState; palette: Palette }) {
  const badge = capabilityBadge(status);
  return (
    <View style={styles.ledgerRow} accessible accessibilityLabel={`${label}: maturity ${status}; link ${link}`}>
      <Text style={[styles.rowLabel, { color: palette.text }]}>{label}</Text>
      <View style={styles.ledgerValues}>
        <Text style={[styles.ledgerValue, { color: palette[badge.color], fontFamily: badge.weight === 'medium' ? FONT.monoMedium : FONT.mono }]}>{status}</Text>
        <Text style={[styles.ledgerValue, { color: palette.secondary }]}>{link}</Text>
      </View>
    </View>
  );
}

/** Empty / not-yet-enabled state: named icon + explicit copy, never color-only. */
export function EmptyState({
  icon,
  heading,
  body,
  palette,
  action,
}: {
  icon: IconName;
  heading: string;
  body: string;
  palette: Palette;
  /** the one thing that would fill it, when the user can do it from here */
  action?: { readonly label: string; readonly onPress: () => void } | undefined;
}) {
  return (
    <View style={styles.center}>
      <Ionicons name={icon} size={SPACE.s40} color={palette.secondary} aria-label={heading} />
      <Text style={[styles.emptyHeading, { color: palette.text }]}>{heading}</Text>
      <Text style={[styles.body, { color: palette.secondary, textAlign: 'center' }]}>{body}</Text>
      {action === undefined ? null : <AppButton label={action.label} onPress={action.onPress} palette={palette} />}
    </View>
  );
}

/**
 * Full-width control; at least 48dp tall (`large`: 64dp for one-action capture).
 * A disabled button must sit next to plain text saying why.
 */
export function AppButton({
  label,
  onPress,
  palette,
  icon,
  accessibilityHint,
  disabled = false,
  large = false,
  tone = 'default',
}: {
  label: string;
  onPress: () => void;
  palette: Palette;
  icon?: IconName;
  accessibilityHint?: string;
  disabled?: boolean;
  large?: boolean;
  tone?: 'default' | 'danger' | 'primary';
}) {
  const d = useDensity();
  // UNDERWAY shows no destructive action (docs/ux 03 §9); nothing else about a button changes.
  if (tone === 'danger' && d.mode === 'UNDERWAY') return null;
  const primary = tone === 'primary' && !disabled;
  const edge = disabled ? palette.secondary : tone === 'danger' ? palette.error : palette.accent;
  // `large` (one-action capture) is 64dp in every mode; density only raises the floor.
  const minHeight = Math.max(d.minTarget, tone === 'primary' ? d.primaryHeight : 0, large ? SPACE.s64 : 0);
  const ink = primary ? palette.accentText : disabled ? palette.secondary : palette.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button,
        { minHeight, backgroundColor: primary ? palette.accent : palette.panel, borderColor: edge, borderStyle: disabled ? 'dashed' : 'solid' },
        pressed && { opacity: 0.7 },
      ]}
    >
      {icon !== undefined ? <Ionicons name={icon} size={large ? SPACE.s24 : SPACE.s20} color={primary ? palette.accentText : edge} /> : null}
      <Text style={[styles.buttonLabel, { color: ink }, large && { fontSize: 18 }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Compact square-ish toolbar control (undo, reorder...). Still 48×48dp minimum. */
export function ToolButton({
  label,
  icon,
  onPress,
  palette,
  disabled = false,
  selected,
  selectedIcon,
}: {
  label: string;
  icon: IconName;
  onPress: () => void;
  palette: Palette;
  disabled?: boolean;
  /** a tool that toggles a panel or mode; when set it is announced and drawn as selected */
  selected?: boolean;
  /** filled glyph for the selected state, so selection is never colour-only */
  selectedIcon?: IconName;
}) {
  const d = useDensity();
  const on = selected === true && !disabled;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? { disabled } : { disabled, selected: on }}
      style={({ pressed }) => [
        styles.tool,
        { minHeight: d.minTarget, minWidth: d.minTarget },
        on
          ? { backgroundColor: palette.panel, borderColor: palette.accent, borderWidth: 2 }
          : { backgroundColor: palette.panel, borderColor: disabled ? palette.secondary : palette.accent, borderStyle: disabled ? 'dashed' : 'solid' },
        pressed && { opacity: 0.7 },
      ]}
    >
      {on ? <View style={[styles.toolSelected, { backgroundColor: palette.accent }]} /> : null}
      <Ionicons name={on && selectedIcon !== undefined ? selectedIcon : icon} size={SPACE.s20} color={disabled ? palette.secondary : palette.accent} />
    </Pressable>
  );
}

/** Labelled single-line text input, 48dp tall. */
export function Field({
  label,
  value,
  onChangeText,
  palette,
  placeholder,
  keyboardType,
  multiline = false,
  hint,
  error,
  secureTextEntry,
  autoFocus,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  palette: Palette;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  /** accepted formats, shown before the user types */
  hint?: string | undefined;
  /** validation message for this field, shown under it */
  error?: string | null | undefined;
  secureTextEntry?: boolean;
  autoFocus?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const invalid = error !== undefined && error !== null && error !== '';
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: palette.secondary }]}>{label}</Text>
      {hint === undefined ? null : <Text style={[styles.fieldNote, { color: palette.secondary }]}>{hint}</Text>}
      <TextInput
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        secureTextEntry={secureTextEntry}
        autoFocus={autoFocus}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.secondary}
        accessibilityLabel={label}
        keyboardType={keyboardType}
        multiline={multiline}
        style={[
          styles.input,
          { color: palette.text, borderColor: invalid ? palette.error : focused ? palette.accent : palette.secondary },
          focused && { borderWidth: 2 },
          multiline && { minHeight: SPACE.s64 * 1.5 },
        ]}
      />
      {invalid ? <Text style={[styles.fieldNote, { color: palette.error }]}>{error}</Text> : null}
    </View>
  );
}

/** Tappable list entry: title, secondary line and chevron; at least 48dp tall. */
export function ListRow({
  title,
  subtitle,
  onPress,
  palette,
  icon,
  thumbUri,
  stale,
}: {
  title: string;
  subtitle: string;
  onPress: () => void;
  palette: Palette;
  icon?: IconName;
  /** a small preview file only; lists never render original photos */
  thumbUri?: string | undefined;
  /** a state word for the row's data, e.g. `STALE 4m`; shown as a word, never colour alone */
  stale?: string | undefined;
}) {
  const d = useDensity();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${stale === undefined ? '' : `${stale}. `}${subtitle}`}
      style={({ pressed }) => [styles.listRow, { minHeight: d.listRow, borderBottomColor: palette.canvas }, pressed && { opacity: 0.7 }]}
    >
      {thumbUri !== undefined ? (
        <Image source={{ uri: thumbUri }} style={styles.listThumb} accessibilityIgnoresInvertColors />
      ) : icon !== undefined ? (
        <Ionicons name={icon} size={SPACE.s20} color={palette.secondary} />
      ) : null}
      <View style={styles.flex}>
        <Text style={[styles.listTitle, { color: palette.text }]}>{title}</Text>
        {stale === undefined ? null : <Text style={[styles.listStale, { color: palette.warning }]}>{stale}</Text>}
        <Text style={[styles.listSubtitle, { color: palette.secondary }]}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={SPACE.s20} color={palette.secondary} />
    </Pressable>
  );
}

const STATE_ICONS: Record<UxState['kind'], IconName> = {
  loading: 'hourglass-outline',
  unavailable: 'remove-circle-outline',
  stale: 'time-outline',
  failed: 'alert-circle-outline',
  simulated: 'flask-outline',
};

/**
 * Warning / problem text: icon + words, never color alone. A UxState picks its own icon
 * and color; a failed state with a retry gets a Retry control.
 */
export function Notice({ text: raw, palette, tone = 'warning' }: { text: string | UxState; palette: Palette; tone?: 'warning' | 'info' }) {
  const text = typeof raw === 'string' ? raw : uxStateText(raw);
  const icon = typeof raw === 'string' ? (tone === 'warning' ? 'warning-outline' : 'information-circle-outline') : STATE_ICONS[raw.kind];
  const color = typeof raw === 'string' ? (tone === 'warning' ? palette.warning : palette.secondary) : uxStateColor(raw, palette);
  const retry = typeof raw !== 'string' && raw.kind === 'failed' ? raw.retry : undefined;
  const notice = (
    <View style={styles.notice} accessible accessibilityLabel={text}>
      <Ionicons name={icon} size={SPACE.s20} color={color} />
      <Text style={[styles.noticeText, { color: typeof raw === 'string' ? palette.text : color }]}>{text}</Text>
    </View>
  );
  if (retry === undefined) return notice;
  return (
    <View style={styles.noticeGroup}>
      {notice}
      <AppButton label="Retry" icon="refresh" onPress={retry} palette={palette} />
    </View>
  );
}

/** Selectable option (unit choice, palette choice); at least 48dp tall, icon+text cue. */
export function OptionButton({
  label,
  selected,
  onPress,
  palette,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  palette: Palette;
}) {
  const d = useDensity();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={[
        styles.option,
        {
          minHeight: d.minTarget,
          backgroundColor: palette.panel,
          borderColor: selected ? palette.accent : palette.secondary,
        },
        selected && { borderWidth: 2 },
      ]}
    >
      <Ionicons
        name={selected ? 'checkmark' : 'ellipse-outline'}
        size={SPACE.s20}
        color={selected ? palette.accent : palette.secondary}
      />
      <Text style={[styles.optionLabel, { color: selected ? palette.text : palette.secondary }]}>{label}</Text>
    </Pressable>
  );
}

/** A control that must never look operative: plain row with icon, NOT AVAILABLE cue and reason. */
export function DisabledRow({
  action,
  reason,
  icon,
  palette,
}: {
  action: string;
  reason: string;
  icon: IconName;
  palette: Palette;
}) {
  const { fontScale } = useWindowDimensions();
  const chipBelow = chipStacks(fontScale);
  const chip = (
    <Text style={[styles.notAvailable, { color: palette.secondary, borderColor: palette.secondary }]}>
      NOT AVAILABLE
    </Text>
  );
  return (
    <View style={styles.disabledRow}>
      <View style={styles.disabledHead}>
        <Ionicons name={icon} size={SPACE.s20} color={palette.secondary} />
        <Text style={[styles.disabledAction, { color: palette.secondary }]}>{action}</Text>
        {chipBelow ? null : chip}
      </View>
      {chipBelow ? <View style={styles.chipBelow}>{chip}</View> : null}
      <Text style={[styles.disabledReason, { color: palette.secondary }]}>{reason}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  panel: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: SPACE.s16, gap: CONTROL_GAP },
  heading: { fontFamily: FONT.labelSemibold, fontSize: 20, lineHeight: 26 },
  section: { fontFamily: FONT.labelSemibold, fontSize: 17, lineHeight: 24 },
  footer: { paddingHorizontal: GUTTER, paddingVertical: SPACE.s12, gap: CONTROL_GAP },
  rowStacked: { gap: SPACE.s4 },
  ledgerRow: { minHeight: TOUCH_TARGET, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: CONTROL_GAP, flexWrap: 'wrap' },
  ledgerValues: { alignItems: 'flex-end', gap: 2, flexShrink: 1 },
  ledgerValue: { fontFamily: FONT.mono, fontSize: 13, lineHeight: 18, textAlign: 'right' },
  toolSelected: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0.12, borderRadius: RADIUS.control - 2 },
  fieldNote: { fontFamily: FONT.label, fontSize: 13, lineHeight: 18 },
  listStale: { fontFamily: FONT.monoMedium, fontSize: 12, lineHeight: 16 },
  body: { fontFamily: FONT.label, fontSize: 15, lineHeight: 22 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: CONTROL_GAP },
  rowLabel: { fontFamily: FONT.label, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  rowValue: { fontFamily: FONT.monoMedium, fontSize: 14, lineHeight: 20 },
  center: { alignItems: 'center', gap: CONTROL_GAP, paddingVertical: SPACE.s24 },
  emptyHeading: { fontFamily: FONT.labelSemibold, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  button: {
    minHeight: TOUCH_TARGET,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: CONTROL_GAP,
    paddingHorizontal: SPACE.s16,
  },
  buttonLabel: { fontFamily: FONT.labelSemibold, fontSize: 16, lineHeight: 22 },
  option: {
    minHeight: TOUCH_TARGET,
    flexBasis: 0,
    flexGrow: 1,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.s4,
    paddingHorizontal: SPACE.s12,
  },
  optionLabel: { fontFamily: FONT.label, fontSize: 13, lineHeight: 18 },
  disabledRow: { gap: SPACE.s4 },
  disabledHead: { flexDirection: 'row', alignItems: 'center', gap: CONTROL_GAP },
  chipBelow: { flexDirection: 'row' },
  disabledAction: { fontFamily: FONT.labelSemibold, fontSize: 15, lineHeight: 20, flexShrink: 1 },
  notAvailable: {
    fontFamily: FONT.mono,
    fontSize: 12,
    lineHeight: 16,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
  disabledReason: { fontFamily: FONT.label, fontSize: 13, lineHeight: 18 },
  tool: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: { gap: SPACE.s4 },
  fieldLabel: { fontFamily: FONT.labelSemibold, fontSize: 13, lineHeight: 18 },
  input: {
    minHeight: TOUCH_TARGET,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: SPACE.s16,
    fontFamily: FONT.label,
    fontSize: 16,
  },
  listRow: {
    minHeight: SPACE.s64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.s12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: SPACE.s8,
  },
  listThumb: { width: SPACE.s48, aspectRatio: 1 },
  listTitle: { fontFamily: FONT.labelSemibold, fontSize: 15, lineHeight: 20 },
  listSubtitle: { fontFamily: FONT.label, fontSize: 13, lineHeight: 18 },
  noticeGroup: { gap: CONTROL_GAP },
  notice: { flexDirection: 'row', gap: SPACE.s8, alignItems: 'flex-start' },
  noticeText: { fontFamily: FONT.label, fontSize: 14, lineHeight: 20, flexShrink: 1 },
});

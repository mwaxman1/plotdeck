/** Values longer than this stack under their label instead of sharing its line (03 §3). */
export const ROW_STACK_CHARS = 28;
/** From this OS font scale, label and value no longer share a 328dp line without breaking words. */
export const ROW_STACK_FONT_SCALE = 1.5;

/**
 * Whether a label-value row stacks. A long value always does; at large font scale every row does,
 * so a label is never broken mid-word beside its value (S22 200%: `Mo/tor/aut/hori…`, 2026-11-27).
 */
export function rowStacks(value: string, fontScale: number): boolean {
  return value.length > ROW_STACK_CHARS || fontScale >= ROW_STACK_FONT_SCALE;
}

/**
 * Whether a disabled control row puts its NOT AVAILABLE chip under the action label. Beside the
 * label at large font scale, the chip leaves too little width and labels break mid-word
 * (S22 200% Motor panel: `Ste/er left`, `Stop mot/or`, 2026-11-27).
 */
export function chipStacks(fontScale: number): boolean {
  return fontScale >= ROW_STACK_FONT_SCALE;
}

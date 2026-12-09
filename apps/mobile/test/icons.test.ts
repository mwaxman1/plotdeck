import glyphmap from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';
import { describe, expect, it } from 'vitest';
import { presentBuildMode } from '../src/buildmode';
import { DISABLED_MOTOR_CONTROLS } from '../src/motor/motorState';
import { TAB_ICONS } from '../src/theme/palette';

const GLYPHS = glyphmap as Record<string, number>;

const UI_ICONS = [
  'map-outline',
  'flag-outline',
  'folder-open-outline',
  'people-outline',
  'boat-outline',
  'settings-outline',
  'speedometer-outline',
  'alert-circle',
  'checkmark',
  'ellipse-outline',
  // UX-state Notice icons and the Retry control (src/ui/Blocks.tsx)
  'hourglass-outline',
  'remove-circle-outline',
  'time-outline',
  'alert-circle-outline',
  'flask-outline',
  'refresh',
  // Chart controls (app/(tabs)/chart.tsx)
  'eye-outline',
  'resize-outline',
  'radio-button-off-outline',
  'keypad-outline',
  'compass-outline',
  'navigate-circle-outline',
  'locate',
  'locate-outline',
  'close',
  'open-outline',
  'download-outline',
  'layers-outline',
  'layers',
  'compass',
  'construct-outline',
  'construct',
  'list-outline',
  'list',
  'water-outline',
  'fish-outline',
  'arrow-undo',
  'trash-outline',
  // Route editor (app/route/[id].tsx)
  'add-circle-outline',
  'copy-outline',
] as const;

describe('every icon used in the UI exists in the installed Ionicons glyphmap', () => {
  it('static UI icon names resolve', () => {
    for (const name of UI_ICONS) {
      expect(GLYPHS[name], `missing Ionicons glyph: ${name}`).toBeDefined();
    }
  });

  it('every tab has a distinct FILLED focused glyph and OUTLINE inactive glyph, both resolving', () => {
    expect(Object.keys(TAB_ICONS).sort()).toEqual(['boat', 'chart', 'crew', 'library', 'trips']);
    for (const [tab, pair] of Object.entries(TAB_ICONS)) {
      expect(GLYPHS[pair.focused], `missing Ionicons glyph: ${pair.focused} (${tab} focused)`).toBeDefined();
      expect(GLYPHS[pair.inactive], `missing Ionicons glyph: ${pair.inactive} (${tab} inactive)`).toBeDefined();
      expect(pair.focused, `${tab} focused/inactive glyphs must differ`).not.toBe(pair.inactive);
      expect(pair.inactive, `${tab} inactive glyph must be the outline variant`).toMatch(/-outline$/);
      expect(pair.focused, `${tab} focused glyph must be the filled variant`).not.toMatch(/-outline$/);
    }
  });

  it('disabled control row icons resolve', () => {
    for (const control of DISABLED_MOTOR_CONTROLS) {
      expect(GLYPHS[control.icon], `missing Ionicons glyph: ${control.icon}`).toBeDefined();
    }
  });
});

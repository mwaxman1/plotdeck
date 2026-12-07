import { AccessibilityInfo } from 'react-native';

/**
 * Speak a result to the screen reader (docs/ux 03 §8 Feedback): save, capture, import,
 * export and share outcomes are announced, not only shown. Says only what the screen shows.
 */
export function announce(text: string): void {
  AccessibilityInfo.announceForAccessibility(text);
}

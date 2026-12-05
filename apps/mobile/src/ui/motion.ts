import { createContext, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Conserving power (F-PWR-02, PWR-02): set app-wide while the phone reserve alert is on.
 * Optional work goes first — map and sheet animation, crew upload frequency — and nothing
 * essential (position, capture, warnings) is reduced.
 */
export const ConserveContext = createContext(false);
export function useConserve(): boolean {
  return useContext(ConserveContext);
}

/**
 * True when motion should be cut: the OS reduce-motion setting (gap G18), kept current, or
 * conserving power (F-PWR-02). False until the OS answers.
 */
export function useReducedMotion(): boolean {
  const conserve = useConserve();
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => {
        if (live) setReduced(on);
      })
      .catch(() => {
        /* no answer: keep motion */
      });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduced || conserve;
}

/** A camera or sheet duration: a jump (0 ms) when reduced motion is on. */
export function motionMs(ms: number, reduced: boolean): number {
  return reduced ? 0 : ms;
}

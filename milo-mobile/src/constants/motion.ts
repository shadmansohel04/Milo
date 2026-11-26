import { Easing } from 'react-native-reanimated';

/**
 * Centralized motion tokens for crisp, responsive native feel (150-250ms).
 */
export const PRESS_SCALE = 0.97;
export const PRESS_SCALE_SUBTLE = 0.985;

export const SPRING_SNAPPY = {
  damping: 20,
  stiffness: 380,
  mass: 0.7,
} as const;

export const SPRING_SOFT = {
  damping: 18,
  stiffness: 220,
  mass: 0.85,
} as const;

export const TIMING_FAST = 150;
export const TIMING_NORMAL = 220;
export const TIMING_EMPHASIS = 280;
export const STAGGER_MS = 35;

export const EASING_OUT = Easing.out(Easing.cubic);
export const EASING_IN_OUT = Easing.inOut(Easing.quad);

import React from 'react';
import {
  Pressable,
  PressableProps,
  StyleProp,
  ViewStyle,
  type GestureResponderEvent,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { PRESS_SCALE, SPRING_SNAPPY, TIMING_FAST } from '@/constants/motion';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type HapticPreset = 'none' | 'light' | 'medium' | 'selection';

interface Props extends Omit<PressableProps, 'style' | 'children'> {
  scale?: number;
  pressedOpacity?: number;
  haptic?: HapticPreset;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

function triggerHaptic(preset: HapticPreset) {
  if (preset === 'light') void lightHaptic();
  else if (preset === 'medium') void mediumHaptic();
  else if (preset === 'selection') void selectionHaptic();
}

export default function PressableScale({
  scale = PRESS_SCALE,
  pressedOpacity = 0.92,
  haptic = 'none',
  style,
  children,
  disabled,
  onPress,
  onPressIn,
  onPressOut,
  ...rest
}: Props) {
  const animScale = useSharedValue(1);
  const animOpacity = useSharedValue(1);

  const handlePressIn = (e: GestureResponderEvent) => {
    if (!disabled) {
      animScale.value = withSpring(scale, SPRING_SNAPPY);
      if (pressedOpacity < 1) {
        animOpacity.value = withTiming(pressedOpacity, { duration: TIMING_FAST });
      }
    }
    onPressIn?.(e);
  };

  const handlePressOut = (e: GestureResponderEvent) => {
    animScale.value = withSpring(1, SPRING_SNAPPY);
    if (pressedOpacity < 1) {
      animOpacity.value = withTiming(1, { duration: TIMING_FAST });
    }
    onPressOut?.(e);
  };

  const handlePress = (e: GestureResponderEvent) => {
    if (!disabled && haptic !== 'none') {
      triggerHaptic(haptic);
    }
    onPress?.(e);
  };

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: animScale.value }],
    opacity: animOpacity.value,
  }));

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      style={[style, animatedStyle]}
    >
      {children}
    </AnimatedPressable>
  );
}

import React, { type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  FadeInRight,
  FadeInLeft,
  FadeOutLeft,
  FadeOutRight,
} from 'react-native-reanimated';
import type { AnimationDirection } from '../types';

interface Props {
  children: ReactNode;
  stepKey: string;
  direction?: AnimationDirection;
}

export default function AnimatedStepWrapper({ children, stepKey, direction = 'forward' }: Props) {
  const isForward = direction === 'forward';

  const entering = isForward
    ? FadeInRight.springify().damping(16).stiffness(150).mass(0.8)
    : FadeInLeft.springify().damping(16).stiffness(150).mass(0.8);

  const exiting = isForward
    ? FadeOutLeft.springify().damping(16).stiffness(150).mass(0.8)
    : FadeOutRight.springify().damping(16).stiffness(150).mass(0.8);

  return (
    <Animated.View
      key={stepKey}
      entering={entering}
      exiting={exiting}
      style={styles.container}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    justifyContent: 'space-between',
  },
});

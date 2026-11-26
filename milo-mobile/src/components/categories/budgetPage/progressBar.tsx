import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { borderRadius, type ThemeColors } from '@/constants/theme';
import { EASING_OUT, TIMING_EMPHASIS } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  value: number; // 0-100
  height?: number;
  color?: string;
};

export default function ProgressBar({ value, height = 5, color }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const fillColor = color ?? colors.primary;

  const clamped = Math.min(100, Math.max(0, value));
  const animatedValue = useSharedValue(clamped);

  useEffect(() => {
    animatedValue.value = withTiming(clamped, {
      duration: TIMING_EMPHASIS,
      easing: EASING_OUT,
    });
  }, [animatedValue, clamped]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${animatedValue.value}%`,
  }));

  return (
    <View style={[styles.track, { height }]}>
      <Animated.View
        style={[
          styles.fill,
          { backgroundColor: fillColor },
          fillStyle,
        ]}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    track: {
      width: '100%',
      backgroundColor: colors.surfaceContainerHighest,
      borderRadius: borderRadius.full,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: borderRadius.full,
    },
  });

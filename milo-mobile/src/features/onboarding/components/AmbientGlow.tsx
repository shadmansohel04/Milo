import React, { useEffect, useMemo } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const AnimatedView = Animated.createAnimatedComponent(View);

export default function AmbientGlow() {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const pulseScale = useSharedValue(1);
  const driftY = useSharedValue(0);
  const opacity = useSharedValue(isDark ? 0.65 : 0.36);

  useEffect(() => {
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.18, { duration: 4500, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.92, { duration: 4500, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    driftY.value = withRepeat(
      withSequence(
        withTiming(28, { duration: 6000, easing: Easing.inOut(Easing.quad) }),
        withTiming(-18, { duration: 6000, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );

    opacity.value = withRepeat(
      withSequence(
        withTiming(isDark ? 0.8 : 0.45, { duration: 3500, easing: Easing.inOut(Easing.ease) }),
        withTiming(isDark ? 0.5 : 0.25, { duration: 3500, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );
  }, [driftY, isDark, opacity, pulseScale]);

  const animatedOrbStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: driftY.value }, { scale: pulseScale.value }],
    opacity: opacity.value,
  }));

  const animatedOrb2Style = useAnimatedStyle(() => ({
    transform: [{ translateY: -driftY.value * 0.7 }, { scale: 1.08 / pulseScale.value }],
    opacity: isDark ? 0.85 - opacity.value * 0.4 : 0.45 - opacity.value * 0.25,
  }));

  return (
    <View style={styles.container} pointerEvents="none">
      <View style={styles.baseColor} />

      <AnimatedView style={[styles.orb1, animatedOrbStyle]}>
        <Svg height="100%" width="100%" viewBox="0 0 300 300">
          <Defs>
            <RadialGradient id="grad1" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={colors.primary} stopOpacity={isDark ? 0.3 : 0.16} />
              <Stop offset="50%" stopColor={colors.primaryContainer} stopOpacity={isDark ? 0.14 : 0.07} />
              <Stop offset="100%" stopColor={colors.surface} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="300" height="300" fill="url(#grad1)" />
        </Svg>
      </AnimatedView>

      <AnimatedView style={[styles.orb2, animatedOrb2Style]}>
        <Svg height="100%" width="100%" viewBox="0 0 340 340">
          <Defs>
            <RadialGradient id="grad2" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={colors.accentCyan} stopOpacity={isDark ? 0.24 : 0.14} />
              <Stop offset="60%" stopColor={colors.tertiary} stopOpacity={isDark ? 0.08 : 0.05} />
              <Stop offset="100%" stopColor={colors.surface} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="340" height="340" fill="url(#grad2)" />
        </Svg>
      </AnimatedView>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      ...StyleSheet.absoluteFill,
      overflow: 'hidden',
    },
    baseColor: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.surface,
    },
    orb1: {
      position: 'absolute',
      top: -50,
      right: -70,
      width: SCREEN_WIDTH * 0.95,
      height: SCREEN_WIDTH * 0.95,
    },
    orb2: {
      position: 'absolute',
      bottom: SCREEN_HEIGHT * 0.12,
      left: -90,
      width: SCREEN_WIDTH * 1.05,
      height: SCREEN_WIDTH * 1.05,
    },
  });

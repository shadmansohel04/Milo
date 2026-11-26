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

export default function ChatAmbientBackground() {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const orb1Scale = useSharedValue(1);
  const orb1DriftY = useSharedValue(0);
  const orb1DriftX = useSharedValue(0);
  const orb1Opacity = useSharedValue(isDark ? 0.5 : 0.35);

  const orb2Scale = useSharedValue(1);
  const orb2DriftY = useSharedValue(0);
  const orb2Opacity = useSharedValue(isDark ? 0.36 : 0.25);

  useEffect(() => {
    orb1Scale.value = withRepeat(
      withSequence(
        withTiming(1.2, { duration: 5200, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.95, { duration: 5200, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    orb1DriftY.value = withRepeat(
      withSequence(
        withTiming(24, { duration: 6500, easing: Easing.inOut(Easing.quad) }),
        withTiming(-18, { duration: 6500, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );

    orb1DriftX.value = withRepeat(
      withSequence(
        withTiming(-14, { duration: 7200, easing: Easing.inOut(Easing.quad) }),
        withTiming(18, { duration: 7200, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );

    orb1Opacity.value = withRepeat(
      withSequence(
        withTiming(isDark ? 0.68 : 0.42, { duration: 4200, easing: Easing.inOut(Easing.ease) }),
        withTiming(isDark ? 0.42 : 0.24, { duration: 4200, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    orb2Scale.value = withRepeat(
      withSequence(
        withTiming(1.16, { duration: 6000, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.92, { duration: 6000, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    orb2DriftY.value = withRepeat(
      withSequence(
        withTiming(-28, { duration: 7500, easing: Easing.inOut(Easing.quad) }),
        withTiming(22, { duration: 7500, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );

    orb2Opacity.value = withRepeat(
      withSequence(
        withTiming(isDark ? 0.5 : 0.3, { duration: 5000, easing: Easing.inOut(Easing.ease) }),
        withTiming(isDark ? 0.28 : 0.16, { duration: 5000, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );
  }, [isDark, orb1Scale, orb1DriftY, orb1DriftX, orb1Opacity, orb2Scale, orb2DriftY, orb2Opacity]);

  const styleOrb1 = useAnimatedStyle(() => ({
    transform: [
      { translateX: orb1DriftX.value },
      { translateY: orb1DriftY.value },
      { scale: orb1Scale.value },
    ],
    opacity: orb1Opacity.value,
  }));

  const styleOrb2 = useAnimatedStyle(() => ({
    transform: [
      { translateY: orb2DriftY.value },
      { scale: orb2Scale.value },
    ],
    opacity: orb2Opacity.value,
  }));

  return (
    <View style={styles.container} pointerEvents="none">
      <View style={styles.baseColor} />

      <AnimatedView style={[styles.orb1, styleOrb1]}>
        <Svg height="100%" width="100%" viewBox="0 0 320 320">
          <Defs>
            <RadialGradient id="chatAura1" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={colors.primary} stopOpacity={isDark ? 0.3 : 0.18} />
              <Stop offset="50%" stopColor={colors.primaryContainer} stopOpacity={isDark ? 0.14 : 0.08} />
              <Stop offset="100%" stopColor={colors.surface} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="320" height="320" fill="url(#chatAura1)" />
        </Svg>
      </AnimatedView>

      <AnimatedView style={[styles.orb2, styleOrb2]}>
        <Svg height="100%" width="100%" viewBox="0 0 340 340">
          <Defs>
            <RadialGradient id="chatAura2" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={colors.accentCyan} stopOpacity={isDark ? 0.24 : 0.14} />
              <Stop offset="55%" stopColor={colors.tertiary} stopOpacity={isDark ? 0.1 : 0.06} />
              <Stop offset="100%" stopColor={colors.surface} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="340" height="340" fill="url(#chatAura2)" />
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
      top: -SCREEN_WIDTH * 0.25,
      right: -SCREEN_WIDTH * 0.25,
      width: SCREEN_WIDTH * 1.1,
      height: SCREEN_WIDTH * 1.1,
    },
    orb2: {
      position: 'absolute',
      bottom: SCREEN_HEIGHT * 0.08,
      left: -SCREEN_WIDTH * 0.3,
      width: SCREEN_WIDTH * 1.2,
      height: SCREEN_WIDTH * 1.2,
    },
  });

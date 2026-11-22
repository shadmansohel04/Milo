import React, { useEffect } from 'react';
import { StyleSheet, View, Dimensions } from 'react-native';
import Svg, { Defs, RadialGradient, Stop, Rect } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { colors } from '@/constants/theme';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const AnimatedView = Animated.createAnimatedComponent(View);

export default function ChatAmbientBackground() {
  const orb1Scale = useSharedValue(1);
  const orb1DriftY = useSharedValue(0);
  const orb1DriftX = useSharedValue(0);
  const orb1Opacity = useSharedValue(0.55);

  const orb2Scale = useSharedValue(1);
  const orb2DriftY = useSharedValue(0);
  const orb2Opacity = useSharedValue(0.4);

  useEffect(() => {
    // Top-right emerald aura oscillation
    orb1Scale.value = withRepeat(
      withSequence(
        withTiming(1.22, { duration: 5200, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.95, { duration: 5200, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    orb1DriftY.value = withRepeat(
      withSequence(
        withTiming(25, { duration: 6500, easing: Easing.inOut(Easing.quad) }),
        withTiming(-20, { duration: 6500, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );

    orb1DriftX.value = withRepeat(
      withSequence(
        withTiming(-15, { duration: 7200, easing: Easing.inOut(Easing.quad) }),
        withTiming(20, { duration: 7200, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );

    orb1Opacity.value = withRepeat(
      withSequence(
        withTiming(0.75, { duration: 4200, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.45, { duration: 4200, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    // Bottom-left teal aura oscillation
    orb2Scale.value = withRepeat(
      withSequence(
        withTiming(1.18, { duration: 6000, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.92, { duration: 6000, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    orb2DriftY.value = withRepeat(
      withSequence(
        withTiming(-30, { duration: 7500, easing: Easing.inOut(Easing.quad) }),
        withTiming(25, { duration: 7500, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );

    orb2Opacity.value = withRepeat(
      withSequence(
        withTiming(0.55, { duration: 5000, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.3, { duration: 5000, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );
  }, [orb1Scale, orb1DriftY, orb1DriftX, orb1Opacity, orb2Scale, orb2DriftY, orb2Opacity]);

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

  const orbSize = SCREEN_WIDTH * 1.05;

  return (
    <View style={styles.container} pointerEvents="none">
      {/* Deep foundation canvas */}
      <View style={styles.baseColor} />

      {/* Top right primary emerald glow */}
      <AnimatedView style={[styles.orb1, styleOrb1]}>
        <Svg height="100%" width="100%" viewBox="0 0 320 320">
          <Defs>
            <RadialGradient id="chatAura1" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#4edea3" stopOpacity={0.35} />
              <Stop offset="45%" stopColor="#10b981" stopOpacity={0.16} />
              <Stop offset="80%" stopColor="#0b513d" stopOpacity={0.05} />
              <Stop offset="100%" stopColor="#101418" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="320" height="320" fill="url(#chatAura1)" />
        </Svg>
      </AnimatedView>

      {/* Center-lower deep oceanic teal glow */}
      <AnimatedView style={[styles.orb2, styleOrb2]}>
        <Svg height="100%" width="100%" viewBox="0 0 340 340">
          <Defs>
            <RadialGradient id="chatAura2" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#00b982" stopOpacity={0.28} />
              <Stop offset="50%" stopColor="#065f46" stopOpacity={0.12} />
              <Stop offset="85%" stopColor="#101418" stopOpacity={0.02} />
              <Stop offset="100%" stopColor="#101418" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="340" height="340" fill="url(#chatAura2)" />
        </Svg>
      </AnimatedView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  baseColor: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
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

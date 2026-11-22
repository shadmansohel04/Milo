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

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const AnimatedView = Animated.createAnimatedComponent(View);

export default function AmbientGlow() {
  const pulseScale = useSharedValue(1);
  const driftY = useSharedValue(0);
  const opacity = useSharedValue(0.7);

  useEffect(() => {
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.2, { duration: 4500, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.9, { duration: 4500, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );

    driftY.value = withRepeat(
      withSequence(
        withTiming(30, { duration: 6000, easing: Easing.inOut(Easing.quad) }),
        withTiming(-20, { duration: 6000, easing: Easing.inOut(Easing.quad) })
      ),
      -1,
      true
    );

    opacity.value = withRepeat(
      withSequence(
        withTiming(0.85, { duration: 3500, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.55, { duration: 3500, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, [driftY, opacity, pulseScale]);

  const animatedOrbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: driftY.value },
      { scale: pulseScale.value },
    ],
    opacity: opacity.value,
  }));

  const animatedOrb2Style = useAnimatedStyle(() => ({
    transform: [
      { translateY: -driftY.value * 0.7 },
      { scale: 1.1 / pulseScale.value },
    ],
    opacity: 0.9 - opacity.value * 0.4,
  }));

  return (
    <View style={styles.container} pointerEvents="none">
      {/* Background base */}
      <View style={styles.baseColor} />

      {/* Top right primary emerald glow */}
      <AnimatedView style={[styles.orb1, animatedOrbStyle]}>
        <Svg height="100%" width="100%" viewBox="0 0 300 300">
          <Defs>
            <RadialGradient id="grad1" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#4edea3" stopOpacity="0.32" />
              <Stop offset="50%" stopColor="#10b981" stopOpacity="0.14" />
              <Stop offset="100%" stopColor="#101418" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="300" height="300" fill="url(#grad1)" />
        </Svg>
      </AnimatedView>

      {/* Bottom left secondary teal glow */}
      <AnimatedView style={[styles.orb2, animatedOrb2Style]}>
        <Svg height="100%" width="100%" viewBox="0 0 340 340">
          <Defs>
            <RadialGradient id="grad2" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#00b982" stopOpacity="0.25" />
              <Stop offset="60%" stopColor="#0b513d" stopOpacity="0.08" />
              <Stop offset="100%" stopColor="#101418" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="340" height="340" fill="url(#grad2)" />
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
    backgroundColor: '#101418',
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

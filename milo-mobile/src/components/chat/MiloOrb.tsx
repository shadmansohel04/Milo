import React, { useEffect } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
  withSpring,
} from 'react-native-reanimated';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Stop,
  Circle,
} from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { colors } from '@/constants/theme';

interface MiloOrbProps {
  size?: number;
  state?: 'idle' | 'thinking' | 'speaking';
  onPress?: () => void;
  showIcon?: boolean;
}

export default function MiloOrb({
  size = 80,
  state = 'idle',
  onPress,
  showIcon = true,
}: MiloOrbProps) {
  // Shared animation values
  const pulse = useSharedValue(1);
  const outerGlowScale = useSharedValue(1);
  const outerGlowOpacity = useSharedValue(0.4);
  const rotation = useSharedValue(0);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    if (state === 'thinking') {
      // Faster, rhythmic breathing and rotating energy when processing
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.12, { duration: 550, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.92, { duration: 550, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      outerGlowScale.value = withRepeat(
        withSequence(
          withTiming(1.35, { duration: 650, easing: Easing.out(Easing.ease) }),
          withTiming(1.05, { duration: 650, easing: Easing.in(Easing.ease) }),
        ),
        -1,
        true,
      );
      outerGlowOpacity.value = withRepeat(
        withSequence(
          withTiming(0.75, { duration: 650 }),
          withTiming(0.25, { duration: 650 }),
        ),
        -1,
        true,
      );
      rotation.value = withRepeat(
        withTiming(360, { duration: 4000, easing: Easing.linear }),
        -1,
        false,
      );
    } else {
      // Gentle, calm ambient respiration when idle
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.06, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.96, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      );
      outerGlowScale.value = withRepeat(
        withSequence(
          withTiming(1.22, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
          withTiming(1.0, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      );
      outerGlowOpacity.value = withRepeat(
        withSequence(
          withTiming(0.5, { duration: 2400 }),
          withTiming(0.2, { duration: 2400 }),
        ),
        -1,
        true,
      );
      rotation.value = withRepeat(
        withTiming(360, { duration: 18000, easing: Easing.linear }),
        -1,
        false,
      );
    }
  }, [state, pulse, outerGlowScale, outerGlowOpacity, rotation]);

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    pressScale.value = withSequence(
      withSpring(0.9, { damping: 10, stiffness: 400 }),
      withSpring(1, { damping: 12, stiffness: 300 }),
    );
    onPress?.();
  };

  const animatedOuterGlowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: outerGlowScale.value }],
    opacity: outerGlowOpacity.value,
  }));

  const animatedCoreStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: pulse.value * pressScale.value },
      { rotate: `${rotation.value}deg` },
    ],
  }));

  const halfSize = size / 2;
  const glowSize = size * 1.5;
  const iconSize = Math.max(12, Math.round(size * 0.42));
  const glowRadius = (size * 1.35) / 2;

  return (
    <Pressable
      onPress={handlePress}
      disabled={!onPress}
      style={[styles.container, { width: glowSize, height: glowSize }]}
      accessibilityRole="image"
      accessibilityLabel="Milo AI interactive orb"
    >
      {/* Outer ambient aura (rendered with SVG for universal native support) */}
      <Animated.View
        style={[
          styles.glowLayer,
          {
            width: size * 1.35,
            height: size * 1.35,
            borderRadius: glowRadius,
          },
          animatedOuterGlowStyle,
        ]}
      >
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="miloOuterGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#4edea3" stopOpacity={0.5} />
              <Stop offset="55%" stopColor="#10b981" stopOpacity={0.2} />
              <Stop offset="100%" stopColor="#10b981" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx="50%" cy="50%" r="50%" fill="url(#miloOuterGlow)" />
        </Svg>
      </Animated.View>

      {/* Middle rotating organic core */}
      <Animated.View
        style={[
          styles.coreOrb,
          {
            width: size,
            height: size,
            borderRadius: halfSize,
          },
          animatedCoreStyle,
        ]}
      >
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <SvgLinearGradient id="miloCoreGrad" x1="15%" y1="10%" x2="85%" y2="95%">
              <Stop offset="0%" stopColor="#6ffbbe" />
              <Stop offset="50%" stopColor="#10b981" />
              <Stop offset="100%" stopColor="#065f46" />
            </SvgLinearGradient>
          </Defs>
          <Circle cx="50%" cy="50%" r="50%" fill="url(#miloCoreGrad)" />
        </Svg>

        {/* Inner specular highlight */}
        <View
          style={[
            styles.specularLight,
            {
              width: size * 0.45,
              height: size * 0.25,
              borderRadius: size * 0.25,
              top: size * 0.1,
              left: size * 0.15,
            },
          ]}
        />

        {showIcon && (
          <View style={styles.iconContainer}>
            <Ionicons
              name={state === 'thinking' ? 'sparkles' : 'sparkles-outline'}
              size={iconSize}
              color="#ffffff"
            />
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  glowLayer: {
    position: 'absolute',
    overflow: 'hidden',
  },
  coreOrb: {
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 8,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  specularLight: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
    transform: [{ rotate: '-25deg' }],
  },
  iconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
});

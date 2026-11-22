import React, { useId, useEffect } from 'react';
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
  Ellipse,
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
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');

  const pulse = useSharedValue(1);
  const outerGlowScale = useSharedValue(1);
  const outerGlowOpacity = useSharedValue(0.4);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    if (state === 'thinking') {
      // Rhythmic breathing pulse when Milo is actively thinking / processing
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.15, { duration: 500, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.92, { duration: 500, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      outerGlowScale.value = withRepeat(
        withSequence(
          withTiming(1.4, { duration: 500, easing: Easing.out(Easing.ease) }),
          withTiming(1.05, { duration: 500, easing: Easing.in(Easing.ease) }),
        ),
        -1,
        true,
      );
      outerGlowOpacity.value = withRepeat(
        withSequence(
          withTiming(0.85, { duration: 500 }),
          withTiming(0.2, { duration: 500 }),
        ),
        -1,
        true,
      );
    } else {
      // Serene, steady resting state when idle (no spinning, no clipping)
      pulse.value = withTiming(1, { duration: 300 });
      outerGlowScale.value = withTiming(1.08, { duration: 300 });
      outerGlowOpacity.value = withTiming(0.35, { duration: 300 });
    }
  }, [state, pulse, outerGlowScale, outerGlowOpacity]);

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
    transform: [{ scale: pulse.value * pressScale.value }],
  }));

  // Geometric calculations: everything centered in a single proportional canvas
  const canvasSize = Math.round(size * 1.5);
  const center = canvasSize / 2;
  const coreRadius = Math.round(size / 2);
  const glowRadius = Math.round(center * 0.92);
  const iconSize = Math.max(12, Math.round(size * 0.42));

  // Specular highlight geometry inside the core circle (top-left quadrant, strictly contained)
  const specCenterX = center - coreRadius * 0.22;
  const specCenterY = center - coreRadius * 0.26;
  const specRadiusX = Math.round(coreRadius * 0.42);
  const specRadiusY = Math.round(coreRadius * 0.22);

  return (
    <Pressable
      onPress={handlePress}
      disabled={!onPress}
      style={[styles.container, { width: canvasSize, height: canvasSize }]}
      accessibilityRole="image"
      accessibilityLabel="Milo AI interactive orb"
    >
      {/* Layer 1: Ambient Outer Glow (Concentric SVG, zero box clipping) */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.centeredLayer,
          animatedOuterGlowStyle,
        ]}
        pointerEvents="none"
      >
        <Svg width={canvasSize} height={canvasSize}>
          <Defs>
            <RadialGradient id={`${uid}_outerGlow`} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#4edea3" stopOpacity={0.45} />
              <Stop offset="55%" stopColor="#10b981" stopOpacity={0.18} />
              <Stop offset="100%" stopColor="#10b981" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={center} cy={center} r={glowRadius} fill={`url(#${uid}_outerGlow)`} />
        </Svg>
      </Animated.View>

      {/* Layer 2 & 3: Core Orb + Inner Specular Highlight (Unified Vector, no overflow seams) */}
      <Animated.View
        style={[
          styles.coreLayer,
          { width: canvasSize, height: canvasSize },
          animatedCoreStyle,
        ]}
      >
        <Svg width={canvasSize} height={canvasSize}>
          <Defs>
            {/* Core gradient */}
            <SvgLinearGradient id={`${uid}_coreGrad`} x1="15%" y1="10%" x2="85%" y2="95%">
              <Stop offset="0%" stopColor="#6ffbbe" />
              <Stop offset="48%" stopColor="#10b981" />
              <Stop offset="100%" stopColor="#065f46" />
            </SvgLinearGradient>

            {/* Specular highlight gradient (smooth feather, no hard edges) */}
            <RadialGradient id={`${uid}_specularGrad`} cx="40%" cy="40%" r="60%">
              <Stop offset="0%" stopColor="#ffffff" stopOpacity={0.45} />
              <Stop offset="65%" stopColor="#ffffff" stopOpacity={0.15} />
              <Stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
            </RadialGradient>
          </Defs>

          {/* Core circle */}
          <Circle
            cx={center}
            cy={center}
            r={coreRadius}
            fill={`url(#${uid}_coreGrad)`}
          />

          {/* Integrated vector specular highlight (never overflows or clips top-left) */}
          <Ellipse
            cx={specCenterX}
            cy={specCenterY}
            rx={specRadiusX}
            ry={specRadiusY}
            transform={`rotate(-28, ${specCenterX}, ${specCenterY})`}
            fill={`url(#${uid}_specularGrad)`}
          />
        </Svg>

        {/* Center Sparkle Icon */}
        {showIcon && (
          <View style={styles.iconOverlay}>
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
  centeredLayer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  coreLayer: {
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  iconOverlay: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
});

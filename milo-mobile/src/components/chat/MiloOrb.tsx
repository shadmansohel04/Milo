import React, { useEffect, useId, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { lightHaptic } from '@/utils/haptics';
import MiloGlyph from '@/components/shared/MiloGlyph';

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
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');

  const pulse = useSharedValue(1);
  const outerGlowScale = useSharedValue(1);
  const outerGlowOpacity = useSharedValue(0.4);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    if (state === 'thinking') {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.12, { duration: 480, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.94, { duration: 480, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      outerGlowScale.value = withRepeat(
        withSequence(
          withTiming(1.36, { duration: 480, easing: Easing.out(Easing.ease) }),
          withTiming(1.06, { duration: 480, easing: Easing.in(Easing.ease) }),
        ),
        -1,
        true,
      );
      outerGlowOpacity.value = withRepeat(
        withSequence(
          withTiming(0.8, { duration: 480 }),
          withTiming(0.24, { duration: 480 }),
        ),
        -1,
        true,
      );
    } else if (state === 'speaking') {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.08, { duration: 320, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.97, { duration: 320, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      outerGlowScale.value = withTiming(1.18, { duration: 240 });
      outerGlowOpacity.value = withTiming(0.55, { duration: 240 });
    } else {
      pulse.value = withTiming(1, { duration: 260 });
      outerGlowScale.value = withTiming(1.06, { duration: 260 });
      outerGlowOpacity.value = withTiming(0.35, { duration: 260 });
    }
  }, [state, pulse, outerGlowScale, outerGlowOpacity]);

  const handlePress = () => {
    void lightHaptic();
    pressScale.value = withSequence(
      withSpring(0.9, { damping: 12, stiffness: 400 }),
      withSpring(1, { damping: 14, stiffness: 300 }),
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

  const canvasSize = Math.round(size * 1.45);
  const center = canvasSize / 2;
  const coreRadius = Math.round(size / 2);
  const glowRadius = Math.round(center * 0.92);
  const glyphSize = Math.max(16, Math.round(size * 0.56));

  const specCenterX = center - coreRadius * 0.22;
  const specCenterY = center - coreRadius * 0.28;
  const specRadiusX = Math.round(coreRadius * 0.42);
  const specRadiusY = Math.round(coreRadius * 0.2);

  return (
    <Pressable
      onPress={handlePress}
      disabled={!onPress}
      style={[styles.container, { width: canvasSize, height: canvasSize }]}
      accessibilityRole="image"
      accessibilityLabel="Milo alien orb"
    >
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
              <Stop offset="0%" stopColor="#4edea3" stopOpacity={0.42} />
              <Stop offset="55%" stopColor="#10b981" stopOpacity={0.16} />
              <Stop offset="100%" stopColor="#10b981" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={center} cy={center} r={glowRadius} fill={`url(#${uid}_outerGlow)`} />
        </Svg>
      </Animated.View>

      <Animated.View
        style={[
          styles.coreLayer,
          { width: canvasSize, height: canvasSize },
          animatedCoreStyle,
        ]}
      >
        <Svg width={canvasSize} height={canvasSize}>
          <Defs>
            <SvgLinearGradient id={`${uid}_coreGrad`} x1="15%" y1="10%" x2="85%" y2="95%">
              <Stop offset="0%" stopColor="#6ffbbe" />
              <Stop offset="50%" stopColor="#10b981" />
              <Stop offset="100%" stopColor="#064e3b" />
            </SvgLinearGradient>

            <RadialGradient id={`${uid}_specularGrad`} cx="40%" cy="40%" r="60%">
              <Stop offset="0%" stopColor="#ffffff" stopOpacity={0.42} />
              <Stop offset="65%" stopColor="#ffffff" stopOpacity={0.12} />
              <Stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
            </RadialGradient>
          </Defs>

          <Circle
            cx={center}
            cy={center}
            r={coreRadius}
            fill={`url(#${uid}_coreGrad)`}
          />

          <Ellipse
            cx={specCenterX}
            cy={specCenterY}
            rx={specRadiusX}
            ry={specRadiusY}
            transform={`rotate(-28, ${specCenterX}, ${specCenterY})`}
            fill={`url(#${uid}_specularGrad)`}
          />
        </Svg>

        {showIcon && (
          <View style={styles.iconOverlay}>
            <MiloGlyph
              size={glyphSize}
              variant="face"
              color="#042f24"
              shellColor="#6ffbbe"
              mood={state}
            />
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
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
      shadowOpacity: 0.25,
      shadowRadius: 8,
      elevation: 5,
    },
    iconOverlay: {
      position: 'absolute',
      justifyContent: 'center',
      alignItems: 'center',
    },
  });

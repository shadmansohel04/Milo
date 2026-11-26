import React, { useEffect, useId, useMemo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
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
  G,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { lightHaptic } from '@/utils/haptics';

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

  const isThinking = state === 'thinking';
  const isSpeaking = state === 'speaking';

  const grad1Color0 = isThinking ? '#5eead4' : isSpeaking ? '#6ffbbe' : '#34d399';
  const grad1Color50 = isThinking ? '#14b8a6' : isSpeaking ? '#10b981' : '#059669';
  const grad1Color100 = isThinking ? '#0f766e' : isSpeaking ? '#047857' : '#064e3b';

  const grad2Color0 = isThinking ? '#fde68a' : isSpeaking ? '#38bdf8' : '#6ee7b7';
  const grad2Color50 = isThinking ? '#2dd4bf' : isSpeaking ? '#0ea5e9' : '#10b981';

  const specCenterX = center - coreRadius * 0.24;
  const specCenterY = center - coreRadius * 0.3;
  const specRadiusX = Math.round(coreRadius * 0.36);
  const specRadiusY = Math.round(coreRadius * 0.2);

  return (
    <Pressable
      onPress={handlePress}
      disabled={!onPress}
      style={[styles.container, { width: canvasSize, height: canvasSize }]}
      accessibilityRole="image"
      accessibilityLabel="Milo orb"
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
              <Stop offset="0%" stopColor={isThinking ? '#5eead4' : '#4edea3'} stopOpacity={0.45} />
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
            <RadialGradient id={`${uid}_coreGrad`} cx="38%" cy="36%" r="64%">
              <Stop offset="0%" stopColor="#ffffff" stopOpacity={0.82} />
              <Stop offset="26%" stopColor={grad1Color0} stopOpacity={0.96} />
              <Stop offset="66%" stopColor={grad1Color50} stopOpacity={0.92} />
              <Stop offset="100%" stopColor={grad1Color100} stopOpacity={0.85} />
            </RadialGradient>

            <RadialGradient id={`${uid}_lobeGrad`} cx="65%" cy="60%" r="65%">
              <Stop offset="0%" stopColor="#ecfdf5" stopOpacity={0.72} />
              <Stop offset="32%" stopColor={grad2Color0} stopOpacity={0.72} />
              <Stop offset="72%" stopColor={grad2Color50} stopOpacity={0.56} />
              <Stop offset="100%" stopColor="transparent" stopOpacity={0} />
            </RadialGradient>

            <SvgLinearGradient id={`${uid}_specRing`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#ffffff" stopOpacity={0.5} />
              <Stop offset="55%" stopColor="#ffffff" stopOpacity={0.05} />
              <Stop offset="100%" stopColor="transparent" stopOpacity={0} />
            </SvgLinearGradient>
          </Defs>

          <Circle
            cx={center}
            cy={center}
            r={coreRadius}
            fill={`url(#${uid}_coreGrad)`}
          />

          <G transform={`translate(${center}, ${center})`}>
            <Ellipse
              cx={coreRadius * 0.16}
              cy={-coreRadius * 0.12}
              rx={coreRadius * 0.88}
              ry={coreRadius * 0.74}
              fill={`url(#${uid}_lobeGrad)`}
            />
            <Ellipse
              cx={-coreRadius * 0.14}
              cy={coreRadius * 0.16}
              rx={coreRadius * 0.8}
              ry={coreRadius * 0.9}
              fill={`url(#${uid}_lobeGrad)`}
            />
          </G>

          <Circle
            cx={center}
            cy={center}
            r={coreRadius * 0.91}
            stroke={`url(#${uid}_specRing)`}
            strokeWidth={1.6}
            fill="none"
          />

          <Ellipse
            cx={specCenterX}
            cy={specCenterY}
            rx={specRadiusX}
            ry={specRadiusY}
            transform={`rotate(-26, ${specCenterX}, ${specCenterY})`}
            fill="#ffffff"
            opacity={0.38}
          />
        </Svg>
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
  });

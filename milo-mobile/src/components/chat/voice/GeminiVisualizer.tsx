import React, { useEffect, useId } from 'react';
import { StyleSheet, View, Pressable, Dimensions } from 'react-native';
import Svg, {
  Defs,
  RadialGradient,
  LinearGradient,
  Stop,
  Circle,
  Ellipse,
  G,
} from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  withSpring,
  Easing,
} from 'react-native-reanimated';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { VoiceState } from '@/services/voice-api';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const VISUALIZER_SIZE = Math.min(SCREEN_WIDTH * 0.65, 260);
const CENTER = VISUALIZER_SIZE / 2;

interface GeminiVisualizerProps {
  voiceState: VoiceState;
  meteringDb?: number;
  isUserSpeaking?: boolean;
  isMuted?: boolean;
  onPress?: () => void;
}

export default function GeminiVisualizer({
  voiceState,
  meteringDb = -160,
  isUserSpeaking = false,
  isMuted = false,
  onPress,
}: GeminiVisualizerProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');

  // Animation Shared Values
  const coreScale = useSharedValue(1);
  const coreRotation = useSharedValue(0);
  const lobe1Rotation = useSharedValue(0);
  const lobe2Rotation = useSharedValue(0);
  const lobe1Scale = useSharedValue(1);
  const lobe2Scale = useSharedValue(1);

  // Audio-reactive ripple rings
  const ripple1Scale = useSharedValue(1);
  const ripple1Opacity = useSharedValue(0);
  const ripple2Scale = useSharedValue(1);
  const ripple2Opacity = useSharedValue(0);

  // Glow halo intensity
  const glowScale = useSharedValue(1);
  const glowOpacity = useSharedValue(0.5);

  // Tap compression
  const tapScale = useSharedValue(1);

  // Continuous subtle orbital rotation of the multi-lobed plasma body
  useEffect(() => {
    coreRotation.value = withRepeat(
      withTiming(360, { duration: 24000, easing: Easing.linear }),
      -1,
      false,
    );
    lobe1Rotation.value = withRepeat(
      withTiming(360, { duration: 16000, easing: Easing.linear }),
      -1,
      false,
    );
    lobe2Rotation.value = withRepeat(
      withTiming(-360, { duration: 19000, easing: Easing.linear }),
      -1,
      false,
    );
  }, [coreRotation, lobe1Rotation, lobe2Rotation]);

  // Handle state-based continuous animations
  useEffect(() => {
    if (isMuted) {
      coreScale.value = withTiming(0.85, { duration: 400 });
      glowScale.value = withTiming(0.9, { duration: 400 });
      glowOpacity.value = withTiming(0.2, { duration: 400 });
      ripple1Opacity.value = withTiming(0, { duration: 200 });
      ripple2Opacity.value = withTiming(0, { duration: 200 });
      return;
    }

    if (voiceState === 'thinking') {
      // Faster, mesmerizing swirl during AI inference
      coreScale.value = withRepeat(
        withSequence(
          withTiming(1.15, { duration: 800, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.9, { duration: 800, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        true,
      );
      glowScale.value = withRepeat(
        withSequence(
          withTiming(1.3, { duration: 800, easing: Easing.inOut(Easing.quad) }),
          withTiming(1.0, { duration: 800, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        true,
      );
      glowOpacity.value = withRepeat(
        withSequence(withTiming(0.85, { duration: 800 }), withTiming(0.4, { duration: 800 })),
        -1,
        true,
      );
      lobe1Scale.value = withRepeat(
        withSequence(
          withTiming(1.2, { duration: 600, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.85, { duration: 600, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      );
      lobe2Scale.value = withRepeat(
        withSequence(
          withTiming(0.88, { duration: 700, easing: Easing.inOut(Easing.sin) }),
          withTiming(1.18, { duration: 700, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      );
    } else if (voiceState === 'speaking') {
      // Harmonic voice pulsations when Milo is speaking
      coreScale.value = withRepeat(
        withSequence(
          withTiming(1.14, { duration: 320, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.96, { duration: 320, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      glowScale.value = withTiming(1.35, { duration: 300 });
      glowOpacity.value = withTiming(0.75, { duration: 300 });

      // Outward sonic shockwaves
      ripple1Scale.value = withRepeat(
        withTiming(1.8, { duration: 1100, easing: Easing.out(Easing.ease) }),
        -1,
        false,
      );
      ripple1Opacity.value = withRepeat(
        withSequence(withTiming(0.5, { duration: 200 }), withTiming(0, { duration: 900 })),
        -1,
        false,
      );
      ripple2Scale.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 400 }),
          withTiming(1.9, { duration: 1100, easing: Easing.out(Easing.ease) }),
        ),
        -1,
        false,
      );
      ripple2Opacity.value = withRepeat(
        withSequence(
          withTiming(0, { duration: 400 }),
          withTiming(0.4, { duration: 200 }),
          withTiming(0, { duration: 900 }),
        ),
        -1,
        false,
      );
    } else if (voiceState === 'listening' && !isUserSpeaking) {
      // Calm, living presence breathing
      coreScale.value = withRepeat(
        withSequence(
          withTiming(1.05, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.97, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      glowScale.value = withTiming(1.1, { duration: 600 });
      glowOpacity.value = withTiming(0.45, { duration: 600 });
      ripple1Opacity.value = withTiming(0, { duration: 300 });
      ripple2Opacity.value = withTiming(0, { duration: 300 });
      lobe1Scale.value = withTiming(1, { duration: 500 });
      lobe2Scale.value = withTiming(1, { duration: 500 });
    }
  }, [voiceState, isMuted, isUserSpeaking, coreScale, glowScale, glowOpacity, ripple1Scale, ripple1Opacity, ripple2Scale, ripple2Opacity, lobe1Scale, lobe2Scale]);

  // Real-time audio reactive response to user vocal input
  useEffect(() => {
    if (voiceState === 'listening' && isUserSpeaking && !isMuted) {
      // Normalize metering: -50dB (quiet) to -10dB (loud peak) -> [0, 1]
      const normalized = Math.min(Math.max((meteringDb + 50) / 38, 0), 1);

      coreScale.value = withSpring(1.05 + normalized * 0.42, {
        damping: 12,
        stiffness: 220,
      });
      glowScale.value = withSpring(1.15 + normalized * 0.5, {
        damping: 14,
        stiffness: 180,
      });
      glowOpacity.value = withTiming(0.5 + normalized * 0.45, { duration: 80 });

      // Trigger ripple waves on voice bursts
      if (normalized > 0.35) {
        ripple1Scale.value = withTiming(1.65, { duration: 450, easing: Easing.out(Easing.ease) });
        ripple1Opacity.value = withSequence(
          withTiming(0.6, { duration: 100 }),
          withTiming(0, { duration: 350 }),
        );
      }
    }
  }, [meteringDb, isUserSpeaking, voiceState, isMuted, coreScale, glowScale, glowOpacity, ripple1Scale, ripple1Opacity]);

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    tapScale.value = withSequence(
      withSpring(0.92, { damping: 12, stiffness: 400 }),
      withSpring(1, { damping: 14, stiffness: 300 }),
    );
    onPress?.();
  };

  // Reanimated Animated Styles
  const animatedCoreStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: coreScale.value * tapScale.value },
      { rotate: `${coreRotation.value}deg` },
    ],
  }));

  const animatedGlowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: glowScale.value }],
    opacity: glowOpacity.value,
  }));

  const animatedLobe1Style = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${lobe1Rotation.value}deg` },
      { scale: lobe1Scale.value },
    ],
  }));

  const animatedLobe2Style = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${lobe2Rotation.value}deg` },
      { scale: lobe2Scale.value },
    ],
  }));

  const animatedRipple1Style = useAnimatedStyle(() => ({
    transform: [{ scale: ripple1Scale.value }],
    opacity: ripple1Opacity.value,
  }));

  const animatedRipple2Style = useAnimatedStyle(() => ({
    transform: [{ scale: ripple2Scale.value }],
    opacity: ripple2Opacity.value,
  }));

  // Dynamic gradient palettes for Gemini Live hybrid mode
  const isThinking = voiceState === 'thinking';
  const isSpeaking = voiceState === 'speaking';

  // Gradient 1: Primary organic body
  const grad1Color0 = isThinking ? '#818cf8' : isSpeaking ? '#38bdf8' : '#34d399';
  const grad1Color50 = isThinking ? '#6366f1' : isSpeaking ? '#0ea5e9' : '#10b981';
  const grad1Color100 = isThinking ? '#4338ca' : isSpeaking ? '#0369a1' : '#047857';

  // Gradient 2: Secondary counter-lobe
  const grad2Color0 = isThinking ? '#c084fc' : isSpeaking ? '#67e8f9' : '#6ee7b7';
  const grad2Color50 = isThinking ? '#a855f7' : isSpeaking ? '#06b6d4' : '#059669';

  return (
    <View style={styles.container}>
      {/* Outer Resonant Harmonic Ripples */}
      <Animated.View
        pointerEvents="none"
        style={[styles.rippleRing, animatedRipple1Style]}
      />
      <Animated.View
        pointerEvents="none"
        style={[styles.rippleRing, styles.rippleRingSecondary, animatedRipple2Style]}
      />

      {/* Outermost Luminous Glow Halo */}
      <Animated.View pointerEvents="none" style={[styles.glowHalo, animatedGlowStyle]}>
        <Svg width={VISUALIZER_SIZE * 1.5} height={VISUALIZER_SIZE * 1.5} viewBox="0 0 400 400">
          <Defs>
            <RadialGradient id={`halo-${uid}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={isThinking ? '#a855f7' : '#38bdf8'} stopOpacity="0.6" />
              <Stop offset="40%" stopColor={isThinking ? '#6366f1' : '#10b981'} stopOpacity="0.3" />
              <Stop offset="75%" stopColor={isThinking ? '#4338ca' : '#047857'} stopOpacity="0.1" />
              <Stop offset="100%" stopColor="#070a0e" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="200" cy="200" r="190" fill={`url(#halo-${uid})`} />
        </Svg>
      </Animated.View>

      {/* Interactive Core Pressable */}
      <Pressable
        onPress={handlePress}
        hitSlop={20}
        accessibilityLabel="Milo voice visualizer. Tap to interact."
        accessibilityRole="button"
        style={styles.pressableTarget}
      >
        <Animated.View style={[styles.visualizerBody, animatedCoreStyle]}>
          <Svg width={VISUALIZER_SIZE} height={VISUALIZER_SIZE} viewBox="0 0 260 260">
            <Defs>
              {/* Primary Fluid Radial Gradient */}
              <RadialGradient id={`grad1-${uid}`} cx="38%" cy="36%" r="62%">
                <Stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
                <Stop offset="25%" stopColor={grad1Color0} stopOpacity="0.95" />
                <Stop offset="65%" stopColor={grad1Color50} stopOpacity="0.9" />
                <Stop offset="100%" stopColor={grad1Color100} stopOpacity="0.75" />
              </RadialGradient>

              {/* Secondary Fluid Radial Gradient for Lobes */}
              <RadialGradient id={`grad2-${uid}`} cx="65%" cy="60%" r="65%">
                <Stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.8" />
                <Stop offset="30%" stopColor={grad2Color0} stopOpacity="0.75" />
                <Stop offset="70%" stopColor={grad2Color50} stopOpacity="0.6" />
                <Stop offset="100%" stopColor="transparent" stopOpacity="0" />
              </RadialGradient>

              {/* Specular Highlight Gradient */}
              <LinearGradient id={`specular-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
                <Stop offset="50%" stopColor="#ffffff" stopOpacity="0.05" />
                <Stop offset="100%" stopColor="transparent" stopOpacity="0" />
              </LinearGradient>
            </Defs>

            {/* Base Core Sphere */}
            <Circle cx={CENTER} cy={CENTER} r={CENTER * 0.68} fill={`url(#grad1-${uid})`} />

            {/* Morphing Organic Fluid Lobes */}
            <G transform={`translate(${CENTER}, ${CENTER})`}>
              {/* Lobe 1: Fluid counter-ellipse */}
              <Ellipse
                cx={CENTER * 0.12}
                cy={-CENTER * 0.08}
                rx={CENTER * 0.64}
                ry={CENTER * 0.54}
                fill={`url(#grad2-${uid})`}
              />
              {/* Lobe 2: Transverse fluid aura */}
              <Ellipse
                cx={-CENTER * 0.1}
                cy={CENTER * 0.12}
                rx={CENTER * 0.58}
                ry={CENTER * 0.66}
                fill={`url(#grad2-${uid})`}
              />
            </G>

            {/* Inner Glowing Specular Ring */}
            <Circle
              cx={CENTER}
              cy={CENTER}
              r={CENTER * 0.62}
              stroke={`url(#specular-${uid})`}
              strokeWidth="2.5"
              fill="none"
            />

            {/* Central Specular Light Highlight */}
            <Ellipse
              cx={CENTER * 0.82}
              cy={CENTER * 0.76}
              rx={CENTER * 0.22}
              ry={CENTER * 0.14}
              transform={`rotate(-25 ${CENTER * 0.82} ${CENTER * 0.76})`}
              fill="#ffffff"
              opacity="0.38"
            />
          </Svg>
        </Animated.View>
      </Pressable>

      {/* Muted Badge Indicator if mic is muted */}
      {isMuted && (
        <View style={styles.mutedBadge}>
          <MaterialIcons name="mic-off" size={18} color="#f87171" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    width: VISUALIZER_SIZE * 1.5,
    height: VISUALIZER_SIZE * 1.5,
  },
  glowHalo: {
    position: 'absolute',
    width: VISUALIZER_SIZE * 1.5,
    height: VISUALIZER_SIZE * 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rippleRing: {
    position: 'absolute',
    width: VISUALIZER_SIZE * 0.85,
    height: VISUALIZER_SIZE * 0.85,
    borderRadius: (VISUALIZER_SIZE * 0.85) / 2,
    borderWidth: 2,
    borderColor: '#38bdf8',
  },
  rippleRingSecondary: {
    borderColor: '#34d399',
    borderWidth: 1.5,
  },
  pressableTarget: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  visualizerBody: {
    width: VISUALIZER_SIZE,
    height: VISUALIZER_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#38bdf8',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.65,
    shadowRadius: 36,
    elevation: 16,
  },
  mutedBadge: {
    position: 'absolute',
    bottom: VISUALIZER_SIZE * 0.22,
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.6)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});

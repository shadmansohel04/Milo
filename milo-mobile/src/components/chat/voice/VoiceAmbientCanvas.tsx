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
import type { VoiceState } from '@/services/voice-api';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface VoiceAmbientCanvasProps {
  voiceState: VoiceState;
  isMuted?: boolean;
}

export default function VoiceAmbientCanvas({ voiceState, isMuted = false }: VoiceAmbientCanvasProps) {
  // Orb 1: Upper-center ambient light bloom (Emerald / Cyan)
  const orb1Scale = useSharedValue(1);
  const orb1Opacity = useSharedValue(0.4);
  const orb1DriftX = useSharedValue(0);
  const orb1DriftY = useSharedValue(0);

  // Orb 2: Lower-center ambient light bloom (Cyan / Indigo)
  const orb2Scale = useSharedValue(1);
  const orb2Opacity = useSharedValue(0.3);
  const orb2DriftX = useSharedValue(0);
  const orb2DriftY = useSharedValue(0);

  // Continuous drifting figure-8 motion
  useEffect(() => {
    orb1DriftX.value = withRepeat(
      withSequence(
        withTiming(-25, { duration: 7000, easing: Easing.inOut(Easing.quad) }),
        withTiming(25, { duration: 7000, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );
    orb1DriftY.value = withRepeat(
      withSequence(
        withTiming(-35, { duration: 8500, easing: Easing.inOut(Easing.quad) }),
        withTiming(20, { duration: 8500, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );

    orb2DriftX.value = withRepeat(
      withSequence(
        withTiming(30, { duration: 8000, easing: Easing.inOut(Easing.quad) }),
        withTiming(-30, { duration: 8000, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );
    orb2DriftY.value = withRepeat(
      withSequence(
        withTiming(25, { duration: 9000, easing: Easing.inOut(Easing.quad) }),
        withTiming(-25, { duration: 9000, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );
  }, [orb1DriftX, orb1DriftY, orb2DriftX, orb2DriftY]);

  // State-dependent breathing and intensity
  useEffect(() => {
    if (isMuted) {
      orb1Scale.value = withTiming(0.85, { duration: 600 });
      orb1Opacity.value = withTiming(0.18, { duration: 600 });
      orb2Scale.value = withTiming(0.8, { duration: 600 });
      orb2Opacity.value = withTiming(0.12, { duration: 600 });
      return;
    }

    switch (voiceState) {
      case 'thinking':
        // Mesmerizing pulsing rhythm during AI inference
        orb1Scale.value = withRepeat(
          withSequence(
            withTiming(1.3, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.9, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
          ),
          -1,
          true,
        );
        orb1Opacity.value = withRepeat(
          withSequence(
            withTiming(0.55, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.3, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
          ),
          -1,
          true,
        );
        orb2Scale.value = withRepeat(
          withSequence(
            withTiming(1.2, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.85, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
          ),
          -1,
          true,
        );
        orb2Opacity.value = withRepeat(
          withSequence(
            withTiming(0.45, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.2, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
          ),
          -1,
          true,
        );
        break;

      case 'speaking':
        // Dynamic, high-presence aura when Milo is talking
        orb1Scale.value = withRepeat(
          withSequence(
            withTiming(1.22, { duration: 800, easing: Easing.inOut(Easing.sin) }),
            withTiming(1.02, { duration: 800, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          true,
        );
        orb1Opacity.value = withTiming(0.65, { duration: 400 });
        orb2Scale.value = withRepeat(
          withSequence(
            withTiming(1.15, { duration: 1000, easing: Easing.inOut(Easing.sin) }),
            withTiming(0.95, { duration: 1000, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          true,
        );
        orb2Opacity.value = withTiming(0.45, { duration: 400 });
        break;

      case 'listening':
      default:
        // Calm, serene ambient resting state
        orb1Scale.value = withRepeat(
          withSequence(
            withTiming(1.1, { duration: 3400, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.96, { duration: 3400, easing: Easing.inOut(Easing.ease) }),
          ),
          -1,
          true,
        );
        orb1Opacity.value = withTiming(0.4, { duration: 500 });
        orb2Scale.value = withRepeat(
          withSequence(
            withTiming(1.08, { duration: 3800, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.94, { duration: 3800, easing: Easing.inOut(Easing.ease) }),
          ),
          -1,
          true,
        );
        orb2Opacity.value = withTiming(0.3, { duration: 500 });
        break;
    }
  }, [voiceState, isMuted, orb1Scale, orb1Opacity, orb2Scale, orb2Opacity]);

  const animatedOrb1Style = useAnimatedStyle(() => ({
    transform: [
      { translateX: orb1DriftX.value },
      { translateY: orb1DriftY.value },
      { scale: orb1Scale.value },
    ],
    opacity: orb1Opacity.value,
  }));

  const animatedOrb2Style = useAnimatedStyle(() => ({
    transform: [
      { translateX: orb2DriftX.value },
      { translateY: orb2DriftY.value },
      { scale: orb2Scale.value },
    ],
    opacity: orb2Opacity.value,
  }));

  // Determine gradient colors based on state
  const isThinking = voiceState === 'thinking';
  const colorOrb1Inner = isThinking ? '#6366f1' : '#10b981'; // Indigo vs Emerald
  const colorOrb1Mid = isThinking ? '#8b5cf6' : '#06b6d4'; // Violet vs Cyan
  const colorOrb2Inner = isThinking ? '#3b82f6' : '#0ea5e9'; // Blue vs Sky

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Deep Space Obsidian Base Layer */}
      <View style={styles.darkBase} />

      {/* Upper Ambient Glow */}
      <Animated.View style={[styles.orb1Container, animatedOrb1Style]}>
        <Svg width={SCREEN_WIDTH * 1.3} height={SCREEN_HEIGHT * 0.65} viewBox="0 0 500 500">
          <Defs>
            <RadialGradient id="auroraGlow1" cx="50%" cy="50%" r="50%" fx="50%" fy="50%">
              <Stop offset="0%" stopColor={colorOrb1Inner} stopOpacity="0.8" />
              <Stop offset="45%" stopColor={colorOrb1Mid} stopOpacity="0.4" />
              <Stop offset="75%" stopColor="#047857" stopOpacity="0.1" />
              <Stop offset="100%" stopColor="#070a0e" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="500" height="500" fill="url(#auroraGlow1)" />
        </Svg>
      </Animated.View>

      {/* Lower Ambient Glow */}
      <Animated.View style={[styles.orb2Container, animatedOrb2Style]}>
        <Svg width={SCREEN_WIDTH * 1.2} height={SCREEN_HEIGHT * 0.6} viewBox="0 0 500 500">
          <Defs>
            <RadialGradient id="auroraGlow2" cx="50%" cy="50%" r="50%" fx="50%" fy="50%">
              <Stop offset="0%" stopColor={colorOrb2Inner} stopOpacity="0.75" />
              <Stop offset="50%" stopColor="#818cf8" stopOpacity="0.3" />
              <Stop offset="80%" stopColor="#0c4a6e" stopOpacity="0.08" />
              <Stop offset="100%" stopColor="#070a0e" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="500" height="500" fill="url(#auroraGlow2)" />
        </Svg>
      </Animated.View>

      {/* Vignette Overlay for cinematic edge softness */}
      <View style={styles.vignetteOverlay} />
    </View>
  );
}

const styles = StyleSheet.create({
  darkBase: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#070a0e',
  },
  orb1Container: {
    position: 'absolute',
    top: SCREEN_HEIGHT * 0.12,
    left: -SCREEN_WIDTH * 0.15,
    width: SCREEN_WIDTH * 1.3,
    height: SCREEN_HEIGHT * 0.65,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orb2Container: {
    position: 'absolute',
    bottom: SCREEN_HEIGHT * 0.08,
    right: -SCREEN_WIDTH * 0.1,
    width: SCREEN_WIDTH * 1.2,
    height: SCREEN_HEIGHT * 0.6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vignetteOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(7, 10, 14, 0.35)',
  },
});

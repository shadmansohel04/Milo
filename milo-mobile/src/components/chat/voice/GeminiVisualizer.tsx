import React, { useEffect, useId } from 'react';
import { Dimensions, Pressable, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { MaterialIcons } from '@expo/vector-icons';
import { lightHaptic } from '@/utils/haptics';
import MiloGlyph from '@/components/shared/MiloGlyph';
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

  const coreScale = useSharedValue(1);
  const coreRotation = useSharedValue(0);
  const lobe1Rotation = useSharedValue(0);
  const lobe2Rotation = useSharedValue(0);
  const lobe1Scale = useSharedValue(1);
  const lobe2Scale = useSharedValue(1);

  const ripple1Scale = useSharedValue(1);
  const ripple1Opacity = useSharedValue(0);
  const ripple2Scale = useSharedValue(1);
  const ripple2Opacity = useSharedValue(0);

  const glowScale = useSharedValue(1);
  const glowOpacity = useSharedValue(0.5);

  const tapScale = useSharedValue(1);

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

  useEffect(() => {
    if (isMuted) {
      coreScale.value = withTiming(0.85, { duration: 350 });
      glowScale.value = withTiming(0.9, { duration: 350 });
      glowOpacity.value = withTiming(0.2, { duration: 350 });
      ripple1Opacity.value = withTiming(0, { duration: 200 });
      ripple2Opacity.value = withTiming(0, { duration: 200 });
      return;
    }

    if (voiceState === 'listening' && isUserSpeaking) {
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

      if (normalized > 0.35) {
        ripple1Scale.value = withTiming(1.65, { duration: 450, easing: Easing.out(Easing.ease) });
        ripple1Opacity.value = withSequence(
          withTiming(0.6, { duration: 100 }),
          withTiming(0, { duration: 350 }),
        );
      }
      return;
    }

    if (voiceState === 'thinking') {
      coreScale.value = withRepeat(
        withSequence(
          withTiming(1.14, { duration: 750, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.92, { duration: 750, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        true,
      );
      glowScale.value = withRepeat(
        withSequence(
          withTiming(1.28, { duration: 750, easing: Easing.inOut(Easing.quad) }),
          withTiming(1.0, { duration: 750, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        true,
      );
      glowOpacity.value = withRepeat(
        withSequence(withTiming(0.8, { duration: 750 }), withTiming(0.38, { duration: 750 })),
        -1,
        true,
      );
      lobe1Scale.value = withRepeat(
        withSequence(
          withTiming(1.18, { duration: 600, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.86, { duration: 600, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      );
      lobe2Scale.value = withRepeat(
        withSequence(
          withTiming(0.88, { duration: 700, easing: Easing.inOut(Easing.sin) }),
          withTiming(1.16, { duration: 700, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      );
    } else if (voiceState === 'speaking') {
      coreScale.value = withRepeat(
        withSequence(
          withTiming(1.13, { duration: 320, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.96, { duration: 320, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      glowScale.value = withTiming(1.32, { duration: 300 });
      glowOpacity.value = withTiming(0.72, { duration: 300 });

      ripple1Scale.value = withRepeat(
        withTiming(1.75, { duration: 1100, easing: Easing.out(Easing.ease) }),
        -1,
        false,
      );
      ripple1Opacity.value = withRepeat(
        withSequence(withTiming(0.45, { duration: 200 }), withTiming(0, { duration: 900 })),
        -1,
        false,
      );
      ripple2Scale.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 400 }),
          withTiming(1.85, { duration: 1100, easing: Easing.out(Easing.ease) }),
        ),
        -1,
        false,
      );
      ripple2Opacity.value = withRepeat(
        withSequence(
          withTiming(0, { duration: 400 }),
          withTiming(0.35, { duration: 200 }),
          withTiming(0, { duration: 900 }),
        ),
        -1,
        false,
      );
    } else if (voiceState === 'listening') {
      coreScale.value = withRepeat(
        withSequence(
          withTiming(1.05, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.97, { duration: 2200, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      glowScale.value = withTiming(1.1, { duration: 500 });
      glowOpacity.value = withTiming(0.45, { duration: 500 });
      ripple1Opacity.value = withTiming(0, { duration: 300 });
      ripple2Opacity.value = withTiming(0, { duration: 300 });
      lobe1Scale.value = withTiming(1, { duration: 500 });
      lobe2Scale.value = withTiming(1, { duration: 500 });
    }
  }, [
    voiceState,
    isMuted,
    isUserSpeaking,
    meteringDb,
    coreScale,
    glowScale,
    glowOpacity,
    ripple1Scale,
    ripple1Opacity,
    ripple2Scale,
    ripple2Opacity,
    lobe1Scale,
    lobe2Scale,
  ]);

  const handlePress = () => {
    void lightHaptic();
    tapScale.value = withSequence(
      withSpring(0.92, { damping: 12, stiffness: 400 }),
      withSpring(1, { damping: 14, stiffness: 300 }),
    );
    onPress?.();
  };

  const animatedCoreStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: coreScale.value * tapScale.value },
      { rotate: `${coreRotation.value}deg` },
    ],
  }));

  const animatedFaceStyle = useAnimatedStyle(() => ({
    transform: [{ scale: coreScale.value * tapScale.value }],
  }));

  const animatedGlowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: glowScale.value }],
    opacity: glowOpacity.value,
  }));

  const animatedRipple1Style = useAnimatedStyle(() => ({
    transform: [{ scale: ripple1Scale.value }],
    opacity: ripple1Opacity.value,
  }));

  const animatedRipple2Style = useAnimatedStyle(() => ({
    transform: [{ scale: ripple2Scale.value }],
    opacity: ripple2Opacity.value,
  }));

  const isThinking = voiceState === 'thinking';
  const isSpeaking = voiceState === 'speaking';

  const grad1Color0 = isThinking ? '#5eead4' : isSpeaking ? '#6ffbbe' : '#34d399';
  const grad1Color50 = isThinking ? '#14b8a6' : isSpeaking ? '#10b981' : '#059669';
  const grad1Color100 = isThinking ? '#0f766e' : isSpeaking ? '#047857' : '#064e3b';

  const grad2Color0 = isThinking ? '#fde68a' : isSpeaking ? '#38bdf8' : '#6ee7b7';
  const grad2Color50 = isThinking ? '#2dd4bf' : isSpeaking ? '#0ea5e9' : '#10b981';

  const glyphMood = isThinking ? 'thinking' : isSpeaking ? 'speaking' : 'idle';

  return (
    <View style={styles.container}>
      <Animated.View
        pointerEvents="none"
        style={[styles.rippleRing, animatedRipple1Style]}
      />
      <Animated.View
        pointerEvents="none"
        style={[styles.rippleRing, styles.rippleRingSecondary, animatedRipple2Style]}
      />

      <Animated.View pointerEvents="none" style={[styles.glowHalo, animatedGlowStyle]}>
        <Svg width={VISUALIZER_SIZE * 1.5} height={VISUALIZER_SIZE * 1.5} viewBox="0 0 400 400">
          <Defs>
            <RadialGradient id={`halo-${uid}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={isThinking ? '#5eead4' : '#4edea3'} stopOpacity="0.55" />
              <Stop offset="45%" stopColor={isThinking ? '#0d9488' : '#10b981'} stopOpacity="0.28" />
              <Stop offset="78%" stopColor="#064e3b" stopOpacity="0.08" />
              <Stop offset="100%" stopColor="#070a0e" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="200" cy="200" r="190" fill={`url(#halo-${uid})`} />
        </Svg>
      </Animated.View>

      <Pressable
        onPress={handlePress}
        hitSlop={20}
        accessibilityLabel="Milo voice visualizer. Tap to interact."
        accessibilityRole="button"
        style={styles.pressableTarget}
      >
        <View style={styles.orbStack}>
          <Animated.View style={[styles.visualizerBody, animatedCoreStyle]}>
            <Svg width={VISUALIZER_SIZE} height={VISUALIZER_SIZE} viewBox="0 0 260 260">
              <Defs>
                <RadialGradient id={`grad1-${uid}`} cx="38%" cy="36%" r="62%">
                  <Stop offset="0%" stopColor="#ffffff" stopOpacity="0.82" />
                  <Stop offset="25%" stopColor={grad1Color0} stopOpacity="0.95" />
                  <Stop offset="65%" stopColor={grad1Color50} stopOpacity="0.9" />
                  <Stop offset="100%" stopColor={grad1Color100} stopOpacity="0.8" />
                </RadialGradient>

                <RadialGradient id={`grad2-${uid}`} cx="65%" cy="60%" r="65%">
                  <Stop offset="0%" stopColor="#ecfdf5" stopOpacity="0.72" />
                  <Stop offset="30%" stopColor={grad2Color0} stopOpacity="0.7" />
                  <Stop offset="70%" stopColor={grad2Color50} stopOpacity="0.55" />
                  <Stop offset="100%" stopColor="transparent" stopOpacity="0" />
                </RadialGradient>

                <LinearGradient id={`specular-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor="#ffffff" stopOpacity="0.48" />
                  <Stop offset="50%" stopColor="#ffffff" stopOpacity="0.05" />
                  <Stop offset="100%" stopColor="transparent" stopOpacity="0" />
                </LinearGradient>
              </Defs>

              <Circle cx={CENTER} cy={CENTER} r={CENTER * 0.68} fill={`url(#grad1-${uid})`} />

              <G transform={`translate(${CENTER}, ${CENTER})`}>
                <Ellipse
                  cx={CENTER * 0.12}
                  cy={-CENTER * 0.08}
                  rx={CENTER * 0.64}
                  ry={CENTER * 0.54}
                  fill={`url(#grad2-${uid})`}
                />
                <Ellipse
                  cx={-CENTER * 0.1}
                  cy={CENTER * 0.12}
                  rx={CENTER * 0.58}
                  ry={CENTER * 0.66}
                  fill={`url(#grad2-${uid})`}
                />
              </G>

              <Circle
                cx={CENTER}
                cy={CENTER}
                r={CENTER * 0.62}
                stroke={`url(#specular-${uid})`}
                strokeWidth="2.5"
                fill="none"
              />

              <Ellipse
                cx={CENTER * 0.82}
                cy={CENTER * 0.76}
                rx={CENTER * 0.22}
                ry={CENTER * 0.14}
                transform={`rotate(-25 ${CENTER * 0.82} ${CENTER * 0.76})`}
                fill="#ffffff"
                opacity="0.34"
              />
            </Svg>
          </Animated.View>

          <Animated.View pointerEvents="none" style={[styles.faceOverlay, animatedFaceStyle]}>
            <MiloGlyph
              size={Math.round(VISUALIZER_SIZE * 0.36)}
              variant="face"
              color="#042f24"
              shellColor="#6ffbbe"
              mood={glyphMood}
            />
          </Animated.View>
        </View>
      </Pressable>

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
    borderColor: '#5eead4',
  },
  rippleRingSecondary: {
    borderColor: '#34d399',
    borderWidth: 1.5,
  },
  pressableTarget: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbStack: {
    width: VISUALIZER_SIZE,
    height: VISUALIZER_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  visualizerBody: {
    width: VISUALIZER_SIZE,
    height: VISUALIZER_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#4edea3',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: 12,
  },
  faceOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.82,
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

import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Dimensions, View } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  useAnimatedReaction,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
  type SharedValue,
} from 'react-native-reanimated';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing } from '@/constants/theme';
import { type VoiceState } from '@/services/voice-api';

interface VoiceOrbProps {
  voiceState: VoiceState;
  isUserSpeaking: boolean;
  speakingIntensity?: SharedValue<number>;
  onPress: () => void;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
export const ORB_SIZE = Math.min(SCREEN_WIDTH * 0.45, 180);

export default function VoiceOrb({
  voiceState,
  isUserSpeaking,
  speakingIntensity,
  onPress,
}: VoiceOrbProps) {
  const orbScale = useSharedValue(1);
  const orbGlow = useSharedValue(0.6);
  const rippleScale = useSharedValue(1);
  const rippleOpacity = useSharedValue(0);

  // State-driven pulsing and breathing animations
  useEffect(() => {
    if (voiceState === 'speaking') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.18, { duration: 400, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.92, { duration: 400, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
      orbGlow.value = withTiming(0.9, { duration: 300 });
      rippleScale.value = withRepeat(
        withTiming(1.6, { duration: 1000, easing: Easing.out(Easing.ease) }),
        -1,
        false
      );
      rippleOpacity.value = withRepeat(
        withSequence(withTiming(0.4, { duration: 200 }), withTiming(0, { duration: 800 })),
        -1,
        false
      );
    } else if (voiceState === 'listening') {
      if (!isUserSpeaking) {
        orbScale.value = withRepeat(
          withSequence(
            withTiming(1.06, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.96, { duration: 1200, easing: Easing.inOut(Easing.ease) })
          ),
          -1,
          true
        );
      }
      orbGlow.value = withTiming(0.7, { duration: 300 });
      rippleOpacity.value = withTiming(0, { duration: 300 });
    } else if (voiceState === 'thinking') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.1, { duration: 700, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.9, { duration: 700, easing: Easing.inOut(Easing.quad) })
        ),
        -1,
        true
      );
      orbGlow.value = withTiming(0.8, { duration: 400 });
      rippleOpacity.value = withTiming(0, { duration: 300 });
    } else {
      orbScale.value = withTiming(1, { duration: 400 });
      orbGlow.value = withTiming(0.4, { duration: 400 });
      rippleOpacity.value = withTiming(0, { duration: 300 });
    }
  }, [voiceState, isUserSpeaking, orbScale, orbGlow, rippleScale, rippleOpacity]);

  // Live mic metering feedback during active user speech
  useAnimatedReaction(
    () => speakingIntensity?.value ?? 0,
    (intensity) => {
      if (voiceState === 'listening' && isUserSpeaking) {
        orbScale.value = withTiming(1.0 + intensity * 0.35, { duration: 90 });
      }
    },
    [voiceState, isUserSpeaking]
  );

  const animatedOrbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: orbScale.value }],
    opacity: orbGlow.value,
  }));

  const animatedRippleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: rippleScale.value }],
    opacity: rippleOpacity.value,
  }));

  const getIconName = (): keyof typeof MaterialIcons.glyphMap => {
    if (voiceState === 'thinking') return 'auto-awesome';
    if (voiceState === 'listening') return isUserSpeaking ? 'mic' : 'graphic-eq';
    return 'volume-up';
  };

  return (
    <View style={styles.container}>
      {/* Ripple wave ring */}
      <Animated.View pointerEvents="none" style={[styles.rippleRing, animatedRippleStyle]} />

      {/* Glowing Orb */}
      <Pressable
        onPress={onPress}
        hitSlop={20}
        accessibilityLabel="Tap to speak or interrupt Milo"
        accessibilityRole="button"
        style={styles.orbPressable}
      >
        <Animated.View style={[styles.orb, animatedOrbStyle]}>
          <MaterialIcons name={getIconName()} size={54} color="#FFFFFF" />
        </Animated.View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rippleRing: {
    position: 'absolute',
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: ORB_SIZE / 2,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  orbPressable: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
  },
  orb: {
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: ORB_SIZE / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 28,
    elevation: 12,
  },
});

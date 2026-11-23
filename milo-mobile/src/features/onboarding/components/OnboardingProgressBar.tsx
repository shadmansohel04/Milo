import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import type { OnboardingStep } from '../types';
import { selectionHaptic } from '../utils/haptics';

interface Props {
  currentStep: OnboardingStep;
  isLoginMode: boolean;
  canGoBack: boolean;
  onGoBack: () => void;
}

const STEP_PROGRESS_MAP: Record<OnboardingStep, number> = {
  identity: 0.2,
  password: 0.4,
  bank_link: 0.6,
  budget: 0.8,
  celebration: 1.0,
};

export default function OnboardingProgressBar({
  currentStep,
  isLoginMode,
  canGoBack,
  onGoBack,
}: Props) {
  const targetProgress = isLoginMode ? 0 : STEP_PROGRESS_MAP[currentStep];
  const animatedProgress = useSharedValue(targetProgress);

  useEffect(() => {
    animatedProgress.value = withSpring(targetProgress, {
      damping: 18,
      stiffness: 140,
    });
  }, [animatedProgress, targetProgress]);

  const progressStyle = useAnimatedStyle(() => ({
    width: `${animatedProgress.value * 100}%`,
  }));

  const handleBack = () => {
    void selectionHaptic();
    onGoBack();
  };

  return (
    <View style={styles.headerContainer}>
      <View style={styles.topRow}>
        {/* Left Action: Back Chevron or Spacer */}
        <View style={styles.actionSlot}>
          {canGoBack && !isLoginMode && currentStep !== 'celebration' ? (
            <Pressable
              onPress={handleBack}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
              hitSlop={12}
              accessibilityLabel="Go back"
              accessibilityRole="button"
            >
              <Ionicons name="chevron-back" size={24} color="#e0e3e8" />
            </Pressable>
          ) : (
            <View style={styles.iconButtonPlaceholder} />
          )}
        </View>

        {/* Center: App Badge / Step Indicator */}
        <View style={styles.titleSlot}>
          <Text style={styles.brandTitle}>milo<Text style={styles.brandAccent}>.</Text></Text>
        </View>

        {/* Right Action: Balanced Spacer */}
        <View style={styles.actionSlotRight}>
          <View style={styles.iconButtonPlaceholder} />
        </View>
      </View>

      {/* Animated Step Progress Bar */}
      {!isLoginMode && currentStep !== 'celebration' && (
        <View style={styles.track}>
          <Animated.View style={[styles.fill, progressStyle]}>
            <View style={styles.glowingTip} />
          </Animated.View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    width: '100%',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44,
  },
  actionSlot: {
    width: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  actionSlotRight: {
    width: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  titleSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#e0e3e8',
    letterSpacing: -0.3,
  },
  brandAccent: {
    color: '#4edea3',
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  iconButtonPlaceholder: {
    width: 36,
    height: 36,
  },
  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.96 }],
  },
  track: {
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 2,
    marginTop: 12,
    overflow: 'visible',
    width: '100%',
  },
  fill: {
    height: '100%',
    backgroundColor: '#4edea3',
    borderRadius: 2,
    position: 'relative',
  },
  glowingTip: {
    position: 'absolute',
    right: -3,
    top: -2,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#6ffbbe',
    shadowColor: '#4edea3',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 5,
    elevation: 4,
  },
});

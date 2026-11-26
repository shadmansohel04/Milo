import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { borderRadius, spacing, typography, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import MiloGlyph from '@/components/shared/MiloGlyph';
import type { OnboardingStep } from '../types';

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
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const targetProgress = isLoginMode ? 0 : STEP_PROGRESS_MAP[currentStep];
  const animatedProgress = useSharedValue(targetProgress);

  useEffect(() => {
    animatedProgress.value = withSpring(targetProgress, {
      damping: 18,
      stiffness: 150,
    });
  }, [animatedProgress, targetProgress]);

  const progressStyle = useAnimatedStyle(() => ({
    width: `${animatedProgress.value * 100}%`,
  }));

  return (
    <View style={styles.headerContainer}>
      <View style={styles.topRow}>
        <View style={styles.actionSlot}>
          {canGoBack && !isLoginMode && currentStep !== 'celebration' ? (
            <PressableScale
              onPress={onGoBack}
              haptic="selection"
              scale={0.92}
              style={styles.iconButton}
              hitSlop={8}
              accessibilityLabel="Go back"
              accessibilityRole="button"
            >
              <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
            </PressableScale>
          ) : (
            <View style={styles.iconButtonPlaceholder} />
          )}
        </View>

        <View style={styles.titleSlot}>
          <MiloGlyph
            size={22}
            variant="badge"
            color={colors.onPrimaryContainer}
            shellColor={colors.primaryContainer}
          />
          <Text style={styles.brandTitle}>
            milo<Text style={styles.brandAccent}>.</Text>
          </Text>
        </View>

        <View style={styles.actionSlotRight}>
          <View style={styles.iconButtonPlaceholder} />
        </View>
      </View>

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

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    headerContainer: {
      paddingHorizontal: spacing.margin,
      paddingTop: spacing.smMd,
      paddingBottom: spacing.sm,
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
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    brandTitle: {
      ...typography.headlineSm,
      fontWeight: '700',
      color: colors.onSurface,
      letterSpacing: -0.3,
    },
    brandAccent: {
      color: colors.primary,
    },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    iconButtonPlaceholder: {
      width: 40,
      height: 40,
    },
    track: {
      height: 4,
      backgroundColor: colors.surfaceContainerHighest,
      borderRadius: borderRadius.full,
      marginTop: spacing.smMd,
      overflow: 'visible',
      width: '100%',
    },
    fill: {
      height: '100%',
      backgroundColor: colors.primary,
      borderRadius: borderRadius.full,
      position: 'relative',
    },
    glowingTip: {
      position: 'absolute',
      right: -3,
      top: -2,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primaryFixed,
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.75,
      shadowRadius: 5,
      elevation: 4,
    },
  });

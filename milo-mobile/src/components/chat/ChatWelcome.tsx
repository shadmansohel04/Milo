import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { STAGGER_MS, TIMING_NORMAL } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import MiloOrb from './MiloOrb';

interface ChatWelcomeProps {
  onSelectPrompt: (prompt: string) => void;
}

const PROMPTS = [
  {
    id: '1',
    label: 'Monthly spending so far',
    prompt: 'How much did I spend this month?',
  },
  {
    id: '2',
    label: 'Current net worth',
    prompt: "What's my current net worth?",
  },
  {
    id: '3',
    label: 'Budget status',
    prompt: 'How are my budgets looking?',
  },
  {
    id: '4',
    label: 'Linked bank balances',
    prompt: 'What are my linked bank balances?',
  },
];

export default function ChatWelcome({ onSelectPrompt }: ChatWelcomeProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.container}>
      <Animated.View entering={FadeIn.duration(TIMING_NORMAL)} style={styles.heroSection}>
        <MiloOrb size={90} state="idle" />

        <Animated.View entering={FadeInUp.delay(60).springify().damping(18)} style={styles.textStack}>
          <Text style={styles.heroTitle}>Milo</Text>
          <Text style={styles.heroPrompt}>Ask anything about your ledger</Text>
        </Animated.View>
      </Animated.View>

      <View style={styles.promptsStack}>
        {PROMPTS.map((item, idx) => (
          <Animated.View
            key={item.id}
            entering={FadeInDown.delay(100 + idx * STAGGER_MS).springify().damping(18)}
          >
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`Ask: ${item.label}`}
              onPress={() => onSelectPrompt(item.prompt)}
              haptic="light"
              scale={0.98}
              style={styles.promptPill}
            >
              <Text style={styles.promptText}>{item.label}</Text>
              <Ionicons name="arrow-up-outline" size={15} color={colors.primary} style={styles.arrowIcon} />
            </PressableScale>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.margin,
      paddingBottom: spacing.lg,
      gap: spacing.xl,
    },
    heroSection: {
      alignItems: 'center',
      gap: spacing.sm,
    },
    textStack: {
      alignItems: 'center',
      gap: spacing.xs,
    },
    heroTitle: {
      ...typography.headlineLgMobile,
      color: colors.onSurface,
      letterSpacing: -0.6,
    },
    heroPrompt: {
      ...typography.bodyMd,
      color: colors.onSurfaceVariant,
    },
    promptsStack: {
      width: '100%',
      maxWidth: 340,
      gap: spacing.sm,
    },
    promptPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: withAlpha(colors.surfaceContainerLow, 0.9),
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      borderRadius: borderRadius.xl,
      paddingVertical: 13,
      paddingHorizontal: spacing.md,
      minHeight: 46,
    },
    promptText: {
      ...typography.bodyMd,
      color: colors.onSurface,
      fontWeight: '500',
    },
    arrowIcon: {
      transform: [{ rotate: '45deg' }],
    },
  });

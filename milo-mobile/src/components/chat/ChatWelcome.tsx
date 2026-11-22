import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeInUp,
  FadeInDown,
} from 'react-native-reanimated';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import theme, { colors, spacing, borderRadius, typography } from '@/constants/theme';
import MiloOrb from './MiloOrb';

interface ChatWelcomeProps {
  onSelectPrompt: (prompt: string) => void;
}

const EXAMPLES = [
  {
    id: '1',
    label: 'How much did I spend this month?',
    icon: 'credit-card',
    prompt: 'How much did I spend this month?',
  },
  {
    id: '2',
    label: "What's my current net worth?",
    icon: 'account-balance-wallet',
    prompt: "What's my current net worth?",
  },
  {
    id: '3',
    label: 'How are my budgets looking?',
    icon: 'pie-chart',
    prompt: 'How are my budgets looking?',
  },
  {
    id: '4',
    label: 'What are my bank balances?',
    icon: 'account-balance',
    prompt: 'What are my linked bank balances?',
  },
];

export default function ChatWelcome({ onSelectPrompt }: ChatWelcomeProps) {
  const handleExamplePress = (prompt: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSelectPrompt(prompt);
  };

  return (
    <View style={styles.container}>
      {/* Centered Luminous Milo Hero */}
      <Animated.View entering={FadeIn.duration(600)} style={styles.heroSection}>
        <MiloOrb
          size={84}
          state="idle"
          onPress={() => handleExamplePress(EXAMPLES[0].prompt)}
        />

        <Animated.View entering={FadeInUp.delay(100).springify().damping(15)} style={styles.textStack}>
          <Text style={styles.heroTitle}>How can I help you today?</Text>
        </Animated.View>
      </Animated.View>

      {/* Gemini-Style Example Suggestions on the Page */}
      <Animated.View entering={FadeInDown.delay(250).springify().damping(14)} style={styles.examplesContainer}>
        <View style={styles.examplesGrid}>
          {EXAMPLES.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Ask: ${item.label}`}
              onPress={() => handleExamplePress(item.prompt)}
              style={({ pressed }) => [
                styles.exampleCard,
                pressed && styles.exampleCardPressed,
              ]}
            >
              <View style={styles.exampleIconWrap}>
                <MaterialIcons name={item.icon as any} size={16} color={colors.primary} />
              </View>
              <Text style={styles.exampleText} numberOfLines={2}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.margin,
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
    gap: spacing.xl,
  },
  heroSection: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  textStack: {
    alignItems: 'center',
  },
  heroTitle: {
    ...typography.headlineLg,
    color: colors.onSurface,
    fontWeight: '700',
    letterSpacing: -0.5,
    textAlign: 'center',
    fontSize: 24,
  },
  examplesContainer: {
    width: '100%',
    maxWidth: 390,
  },
  examplesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  exampleCard: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.withAlpha(colors.surfaceContainerHigh, 0.65),
    borderWidth: 1,
    borderColor: theme.withAlpha(colors.outlineVariant, 0.4),
    borderRadius: borderRadius.xl,
    paddingVertical: 12,
    paddingHorizontal: 12,
    minHeight: 56,
  },
  exampleCardPressed: {
    backgroundColor: colors.surfaceContainerHighest,
    borderColor: colors.primary,
    transform: [{ scale: 0.97 }],
  },
  exampleIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.withAlpha(colors.primary, 0.12),
    justifyContent: 'center',
    alignItems: 'center',
  },
  exampleText: {
    ...typography.bodySm,
    color: colors.onSurface,
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
});

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Platform,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeInUp,
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import theme, { colors, spacing, borderRadius, typography } from '@/constants/theme';
import MiloOrb from './MiloOrb';

interface ChatWelcomeProps {
  onSelectPrompt: (prompt: string) => void;
}

const STATIC_PLACEHOLDER = 'Ask Milo anything...';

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

const BORDER_ACTIVE = theme.withAlpha(colors.primary, 0.7);
const BORDER_INACTIVE = theme.withAlpha(colors.outlineVariant, 0.35);

export default function ChatWelcome({ onSelectPrompt }: ChatWelcomeProps) {
  const [inputText, setInputText] = useState('');
  const [isFocused, setIsFocused] = useState(false);

  const sendBtnScale = useSharedValue(1);
  const focusProgress = useSharedValue(0);

  useEffect(() => {
    focusProgress.value = withTiming(isFocused ? 1 : 0, { duration: 250 });
  }, [isFocused, focusProgress]);

  const canSend = inputText.trim().length > 0;

  const handleSend = () => {
    if (!canSend) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sendBtnScale.value = withSpring(0.85, { damping: 10 }, () => {
      sendBtnScale.value = withSpring(1);
    });
    const query = inputText.trim();
    setInputText('');
    onSelectPrompt(query);
  };

  const handleExamplePress = (prompt: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSelectPrompt(prompt);
  };

  const animatedBoxBorder = useAnimatedStyle(() => ({
    borderColor: focusProgress.value > 0.5 ? BORDER_ACTIVE : BORDER_INACTIVE,
  }));

  const animatedSendBtn = useAnimatedStyle(() => ({
    transform: [{ scale: sendBtnScale.value }],
  }));

  return (
    <View style={styles.container}>
      {/* Centered Luminous Milo Hero */}
      <Animated.View entering={FadeIn.duration(800)} style={styles.heroSection}>
        <MiloOrb size={86} state="idle" onPress={() => handleExamplePress(EXAMPLES[0].prompt)} />

        <Animated.View entering={FadeInUp.delay(150).springify().damping(15)} style={styles.textStack}>
          <Text style={styles.heroTitle}>How can I help you today?</Text>
        </Animated.View>
      </Animated.View>

      {/* Prominent On-Page Textbox (Gemini Style) */}
      <Animated.View
        entering={FadeInUp.delay(250).springify().damping(14)}
        style={[styles.onPageInputWrapper, animatedBoxBorder]}
      >
        <TextInput
          accessibilityLabel="Message Milo input field"
          style={styles.textInput}
          placeholder={STATIC_PLACEHOLDER}
          placeholderTextColor={colors.onSurfaceVariant}
          value={inputText}
          onChangeText={setInputText}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onSubmitEditing={handleSend}
          returnKeyType="send"
          multiline={false}
          maxLength={1000}
        />

        <Animated.View style={animatedSendBtn}>
          <Pressable
            accessibilityLabel="Send message to Milo"
            accessibilityRole="button"
            onPress={handleSend}
            disabled={!canSend}
            style={({ pressed }) => [
              styles.sendButton,
              canSend ? styles.sendBtnActive : styles.sendBtnDisabled,
              pressed && canSend && styles.sendBtnPressed,
            ]}
          >
            <MaterialIcons
              name="arrow-upward"
              size={20}
              color={canSend ? colors.onBrand : colors.outline}
            />
          </Pressable>
        </Animated.View>
      </Animated.View>

      {/* Gemini-Style Example Suggestions on the Page */}
      <Animated.View entering={FadeInDown.delay(350).springify().damping(14)} style={styles.examplesContainer}>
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
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg + 4,
  },
  heroSection: {
    alignItems: 'center',
    gap: spacing.md,
  },
  textStack: {
    alignItems: 'center',
    gap: 4,
  },
  heroTitle: {
    ...typography.headlineLg,
    color: colors.onSurface,
    fontWeight: '700',
    letterSpacing: -0.5,
    textAlign: 'center',
    fontSize: 26,
  },
  onPageInputWrapper: {
    width: '100%',
    maxWidth: 390,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.withAlpha(colors.surfaceContainerHighest, 0.75),
    borderWidth: 1.2,
    borderColor: theme.withAlpha(colors.outlineVariant, 0.35),
    borderRadius: 28,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 8 : 4,
    minHeight: 52,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 8,
    gap: spacing.sm,
  },
  textInput: {
    flex: 1,
    ...typography.bodyMd,
    color: colors.onSurface,
    fontSize: 14.5,
    paddingVertical: Platform.OS === 'ios' ? 8 : 8,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnActive: {
    backgroundColor: colors.primaryContainer,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 5,
    elevation: 4,
  },
  sendBtnDisabled: {
    backgroundColor: theme.withAlpha(colors.surfaceContainerLowest, 0.4),
  },
  sendBtnPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.9,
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

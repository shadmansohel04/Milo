import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import MiloGlyph from '@/components/shared/MiloGlyph';
import { errorHaptic, lightHaptic, selectionHaptic } from '../utils/haptics';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';

interface Props {
  name: string;
  email: string;
  onUpdateName: (name: string) => void;
  onUpdateEmail: (email: string) => void;
  onContinue: () => void;
  onSwitchToLogin: () => void;
}

export default function StepIdentity({
  name,
  email,
  onUpdateName,
  onUpdateEmail,
  onContinue,
  onSwitchToLogin,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [nameFocused, setNameFocused] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isKeyboardVisible = useKeyboardVisible();
  const isTyping = isKeyboardVisible || nameFocused || emailFocused;

  const nameInputRef = useRef<TextInput>(null);
  const emailInputRef = useRef<TextInput>(null);

  const shakeOffset = useSharedValue(0);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeOffset.value }],
  }));

  const triggerShake = (msg: string) => {
    void errorHaptic();
    setErrorMessage(msg);
    // eslint-disable-next-line react-hooks/immutability
    shakeOffset.value = withSequence(
      withTiming(-12, { duration: 40 }),
      withTiming(12, { duration: 40 }),
      withTiming(-8, { duration: 40 }),
      withTiming(8, { duration: 40 }),
      withTiming(0, { duration: 40 }),
    );
  };

  const handleContinue = () => {
    setErrorMessage(null);
    if (!name.trim()) {
      triggerShake('Enter your name to continue.');
      return;
    }
    if (!email.trim() || !email.includes('@') || !email.includes('.')) {
      triggerShake('Enter a valid email address.');
      return;
    }

    void lightHaptic();
    onContinue();
  };

  return (
    <View style={[styles.container, isTyping && styles.containerTyping]}>
      <Animated.View style={[styles.content, isTyping && styles.contentTyping, shakeStyle]}>
        <Animated.View entering={FadeInDown.duration(350).springify()}>
          <View style={styles.titleRow}>
            <MiloGlyph size={44} mood="speaking" />
            <View style={styles.titleTextWrap}>
              <Text style={styles.title}>Hey, I’m Milo.</Text>
              <Text style={[styles.subtitle, isTyping && styles.subtitleTyping]}>
                Let’s set up your ledger.
              </Text>
            </View>
          </View>
        </Animated.View>

        <View style={styles.form}>
          <Animated.View
            entering={FadeInDown.delay(90).duration(350).springify()}
            style={[
              styles.inputCard,
              nameFocused && styles.inputCardFocused,
            ]}
          >
            <Text style={[styles.label, nameFocused && styles.labelFocused]}>
              Name
            </Text>
            <View style={styles.inputRow}>
              <TextInput
                ref={nameInputRef}
                style={styles.input}
                placeholder="Alex"
                placeholderTextColor={withAlpha(colors.outline, 0.55)}
                value={name}
                onChangeText={(val) => {
                  setErrorMessage(null);
                  onUpdateName(val);
                }}
                onFocus={() => {
                  void selectionHaptic();
                  setNameFocused(true);
                }}
                onBlur={() => setNameFocused(false)}
                returnKeyType="next"
                onSubmitEditing={() => emailInputRef.current?.focus()}
                autoCapitalize="words"
                autoCorrect={false}
                selectionColor={colors.primary}
              />
              {name.trim().length > 0 && (
                <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
              )}
            </View>
          </Animated.View>

          <Animated.View
            entering={FadeInDown.delay(170).duration(350).springify()}
            style={[
              styles.inputCard,
              emailFocused && styles.inputCardFocused,
            ]}
          >
            <Text style={[styles.label, emailFocused && styles.labelFocused]}>
              Email
            </Text>
            <View style={styles.inputRow}>
              <TextInput
                ref={emailInputRef}
                style={styles.input}
                placeholder="alex@example.com"
                placeholderTextColor={withAlpha(colors.outline, 0.55)}
                value={email}
                onChangeText={(val) => {
                  setErrorMessage(null);
                  onUpdateEmail(val);
                }}
                onFocus={() => {
                  void selectionHaptic();
                  setEmailFocused(true);
                }}
                onBlur={() => setEmailFocused(false)}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={handleContinue}
                selectionColor={colors.primary}
              />
              {email.includes('@') && email.includes('.') && (
                <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
              )}
            </View>
          </Animated.View>
        </View>
      </Animated.View>

      <View style={[styles.bottomSection, isTyping && styles.bottomSectionTyping]}>
        {errorMessage && (
          <Animated.View entering={FadeInDown.duration(180)} style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={16} color={colors.errorText} />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </Animated.View>
        )}

        <PressableScale
          onPress={handleContinue}
          scale={0.97}
          style={styles.continueBtn}
          accessibilityRole="button"
        >
          <Text style={styles.continueBtnText}>Continue</Text>
          <Ionicons name="arrow-forward" size={18} color={colors.onPrimary} />
        </PressableScale>

        {!isTyping && (
          <Pressable
            onPress={() => {
              void selectionHaptic();
              onSwitchToLogin();
            }}
            style={({ pressed }) => [styles.loginLink, pressed && { opacity: 0.7 }]}
            hitSlop={10}
          >
            <Text style={styles.loginLinkText}>
              Already have an account? <Text style={styles.loginLinkHighlight}>Log in</Text>
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      paddingHorizontal: spacing.lg,
      justifyContent: 'space-between',
      paddingBottom: spacing.lg,
    },
    containerTyping: {
      paddingBottom: spacing.sm,
    },
    content: {
      paddingTop: spacing.md,
    },
    contentTyping: {
      paddingTop: spacing.xs,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.smMd,
      marginTop: spacing.xs,
      marginBottom: spacing.lg,
    },
    titleTextWrap: {
      flex: 1,
    },
    title: {
      ...typography.headlineLgMobile,
      fontSize: 28,
      lineHeight: 34,
      color: colors.onSurface,
      marginBottom: 2,
    },
    subtitle: {
      ...typography.bodyLg,
      color: colors.onSurfaceVariant,
    },
    subtitleTyping: {
      marginBottom: 0,
    },
    form: {
      gap: spacing.md,
    },
    inputCard: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.smMd,
      borderWidth: 1.5,
      borderColor: colors.borderSubtle,
    },
    inputCardFocused: {
      borderColor: colors.primary,
      backgroundColor: colors.surfaceContainer,
    },
    label: {
      ...typography.labelSm,
      color: colors.outline,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: 4,
    },
    labelFocused: {
      color: colors.primary,
    },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    input: {
      flex: 1,
      ...typography.bodyLg,
      color: colors.onSurface,
      fontWeight: '500',
      padding: 0,
      height: 36,
      minHeight: 36,
    },
    errorContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.errorMuted,
      borderWidth: 1,
      borderColor: colors.errorBorder,
      width: '100%',
    },
    errorText: {
      ...typography.bodySm,
      color: colors.errorText,
      fontWeight: '600',
      textAlign: 'center',
    },
    bottomSection: {
      gap: spacing.md,
      alignItems: 'center',
      width: '100%',
    },
    bottomSectionTyping: {
      gap: spacing.smMd,
    },
    continueBtn: {
      backgroundColor: colors.primary,
      height: 52,
      borderRadius: borderRadius.full,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      width: '100%',
    },
    continueBtnText: {
      ...typography.titleMd,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    loginLink: {
      minHeight: 36,
      justifyContent: 'center',
    },
    loginLinkText: {
      ...typography.bodyMd,
      color: colors.onSurfaceVariant,
    },
    loginLinkHighlight: {
      color: colors.primary,
      fontWeight: '600',
    },
  });

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { TIMING_NORMAL } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import { errorHaptic, lightHaptic, selectionHaptic } from '../utils/haptics';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';

interface Props {
  name: string;
  email: string;
  password: string;
  isSubmitting: boolean;
  externalError: string | null;
  onUpdatePassword: (password: string) => void;
  onSubmit: () => void;
  onSwitchToLogin: () => void;
}

export default function StepPassword({
  name,
  password,
  isSubmitting,
  externalError,
  onUpdatePassword,
  onSubmit,
  onSwitchToLogin,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [showPassword, setShowPassword] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const passwordInputRef = useRef<TextInput>(null);

  const isKeyboardVisible = useKeyboardVisible();
  const isTyping = isKeyboardVisible || isFocused;

  const strengthInfo = useMemo(() => {
    if (!password) {
      return { score: 0, text: 'At least 8 characters', color: colors.outline, pct: 0.06 };
    }
    if (password.length < 8) {
      return { score: 0, text: 'Too short (min 8)', color: colors.errorText, pct: 0.25 };
    }
    const hasLetter = /[a-zA-Z]/.test(password);
    const hasDigitOrSpecial = /[\d!@#$%^&*(),.?":{}|<>]/.test(password);

    if (hasLetter && hasDigitOrSpecial && password.length >= 10) {
      return { score: 2, text: 'Strong', color: colors.primary, pct: 1.0 };
    }
    return { score: 1, text: 'Add a number or symbol', color: colors.warning, pct: 0.65 };
  }, [colors, password]);

  const strengthWidth = useSharedValue(strengthInfo.pct);

  useEffect(() => {
    strengthWidth.value = withTiming(strengthInfo.pct, { duration: TIMING_NORMAL });
  }, [strengthInfo.pct, strengthWidth]);

  const strengthFillStyle = useAnimatedStyle(() => ({
    width: `${strengthWidth.value * 100}%`,
  }));

  const shakeOffset = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeOffset.value }],
  }));

  const triggerShake = (msg: string) => {
    void errorHaptic();
    setLocalError(msg);
    // eslint-disable-next-line react-hooks/immutability
    shakeOffset.value = withSequence(
      withTiming(-12, { duration: 40 }),
      withTiming(12, { duration: 40 }),
      withTiming(-8, { duration: 40 }),
      withTiming(8, { duration: 40 }),
      withTiming(0, { duration: 40 }),
    );
  };

  const handleSubmit = () => {
    setLocalError(null);
    if (!password || password.length < 8) {
      triggerShake('Password must be at least 8 characters.');
      return;
    }
    void lightHaptic();
    onSubmit();
  };

  const activeError = localError || externalError;
  const isAccountAlreadyExists =
    externalError?.toLowerCase().includes('already') ||
    externalError?.toLowerCase().includes('registered') ||
    externalError?.toLowerCase().includes('exists');

  return (
    <View style={[styles.container, isTyping && styles.containerTyping]}>
      <Animated.View style={[styles.content, isTyping && styles.contentTyping, shakeStyle]}>
        <Animated.View entering={FadeInDown.duration(350).springify()}>
          <Text style={styles.title}>Lock it in{name ? `, ${name}` : ''}.</Text>
          <Text style={[styles.subtitle, isTyping && styles.subtitleTyping]}>
            Choose a password for your account.
          </Text>
        </Animated.View>

        <Animated.View
          entering={FadeInDown.delay(90).duration(350).springify()}
          style={[styles.inputCard, isFocused && styles.inputCardFocused]}
        >
          <Text style={[styles.label, isFocused && styles.labelFocused]}>
            Password
          </Text>
          <View style={styles.inputRow}>
            <TextInput
              ref={passwordInputRef}
              style={styles.input}
              placeholder="8+ characters"
              placeholderTextColor={withAlpha(colors.outline, 0.55)}
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={(val) => {
                setLocalError(null);
                onUpdatePassword(val);
              }}
              onFocus={() => {
                void selectionHaptic();
                setIsFocused(true);
              }}
              onBlur={() => setIsFocused(false)}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              selectionColor={colors.primary}
            />
            <Pressable
              onPress={() => {
                void selectionHaptic();
                setShowPassword(!showPassword);
              }}
              hitSlop={10}
              style={styles.eyeBtn}
            >
              <Ionicons
                name={showPassword ? 'eye-off' : 'eye'}
                size={20}
                color={colors.outline}
              />
            </Pressable>
          </View>

          <View style={styles.strengthTrack}>
            <Animated.View
              style={[
                styles.strengthFill,
                { backgroundColor: strengthInfo.color },
                strengthFillStyle,
              ]}
            />
          </View>
          <Text style={[styles.strengthText, { color: strengthInfo.color }]}>
            {strengthInfo.text}
          </Text>
        </Animated.View>
      </Animated.View>

      <View style={[styles.bottomSection, isTyping && styles.bottomSectionTyping]}>
        {activeError && (
          <Animated.View entering={FadeInDown.duration(180)} style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={16} color={colors.errorText} />
            <Text style={styles.errorText}>{activeError}</Text>
          </Animated.View>
        )}

        {isAccountAlreadyExists && (
          <Pressable
            onPress={() => {
              void selectionHaptic();
              onSwitchToLogin();
            }}
            style={styles.alreadyExistsBtn}
          >
            <Text style={styles.alreadyExistsText}>
              Sign in with this email →
            </Text>
          </Pressable>
        )}

        <PressableScale
          onPress={handleSubmit}
          disabled={isSubmitting}
          scale={0.97}
          style={[styles.continueBtn, isSubmitting && styles.btnDisabled]}
          accessibilityRole="button"
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <>
              <Text style={styles.continueBtnText}>Create Account</Text>
              <Ionicons name="arrow-forward" size={18} color={colors.onPrimary} />
            </>
          )}
        </PressableScale>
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
    title: {
      ...typography.headlineLgMobile,
      fontSize: 30,
      lineHeight: 36,
      color: colors.onSurface,
      marginBottom: 6,
      marginTop: spacing.sm,
    },
    subtitle: {
      ...typography.bodyLg,
      color: colors.onSurfaceVariant,
      marginBottom: spacing.lg,
    },
    subtitleTyping: {
      marginBottom: spacing.smMd,
    },
    inputCard: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.smMd,
      paddingBottom: 14,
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
    eyeBtn: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    strengthTrack: {
      height: 4,
      backgroundColor: colors.surfaceContainerHighest,
      borderRadius: 2,
      marginTop: spacing.smMd,
      marginBottom: 6,
      overflow: 'hidden',
    },
    strengthFill: {
      height: '100%',
      borderRadius: 2,
    },
    strengthText: {
      ...typography.labelMd,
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
    alreadyExistsBtn: {
      alignSelf: 'center',
      minHeight: 36,
      justifyContent: 'center',
    },
    alreadyExistsText: {
      ...typography.labelLg,
      color: colors.primary,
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
    btnDisabled: {
      opacity: 0.6,
    },
    continueBtnText: {
      ...typography.titleMd,
      fontWeight: '700',
      color: colors.onPrimary,
    },
  });

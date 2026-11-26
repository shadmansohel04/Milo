import React, { useMemo, useRef, useState } from 'react';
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
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import { logIn } from '@/services/auth-api';
import { useAuth } from '@/context/auth';
import {
  errorHaptic,
  lightHaptic,
  selectionHaptic,
  successHaptic,
} from '../utils/haptics';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';

interface Props {
  initialEmail?: string;
  onSwitchToSignup: () => void;
}

export default function LoginFlipCard({ initialEmail = '', onSwitchToSignup }: Props) {
  const { signIn } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isKeyboardVisible = useKeyboardVisible();
  const isTyping = isKeyboardVisible || emailFocused || passwordFocused;

  const emailInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);

  const shakeOffset = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeOffset.value }],
  }));

  const triggerShake = (msg: string) => {
    void errorHaptic();
    setErrorMsg(msg);
    // eslint-disable-next-line react-hooks/immutability
    shakeOffset.value = withSequence(
      withTiming(-12, { duration: 40 }),
      withTiming(12, { duration: 40 }),
      withTiming(-8, { duration: 40 }),
      withTiming(8, { duration: 40 }),
      withTiming(0, { duration: 40 }),
    );
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      triggerShake('Enter both email and password.');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);
      void lightHaptic();

      const result = await logIn(email.trim(), password);
      void successHaptic();
      await signIn(result.access_token);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not sign in. Check your credentials.';
      triggerShake(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, isTyping && styles.containerTyping]}>
      <Animated.View style={[styles.content, isTyping && styles.contentTyping, shakeStyle]}>
        <Animated.View entering={FadeInDown.duration(280).springify()}>
          <Text style={[styles.title, isTyping && styles.titleTyping]}>Sign in.</Text>
        </Animated.View>

        <View style={styles.form}>
          <Animated.View
            entering={FadeInDown.delay(60).duration(240)}
            style={[styles.inputCard, emailFocused && styles.inputCardFocused]}
          >
            <Text style={[styles.label, emailFocused && styles.labelFocused]}>
              Email
            </Text>
            <TextInput
              ref={emailInputRef}
              style={styles.input}
              placeholder="alex@example.com"
              placeholderTextColor={withAlpha(colors.outline, 0.55)}
              value={email}
              onChangeText={(val) => {
                setErrorMsg(null);
                setEmail(val);
              }}
              onFocus={() => {
                void selectionHaptic();
                setEmailFocused(true);
              }}
              onBlur={() => setEmailFocused(false)}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              onSubmitEditing={() => passwordInputRef.current?.focus()}
              selectionColor={colors.primary}
            />
          </Animated.View>

          <Animated.View
            entering={FadeInDown.delay(120).duration(240)}
            style={[styles.inputCard, passwordFocused && styles.inputCardFocused]}
          >
            <Text style={[styles.label, passwordFocused && styles.labelFocused]}>
              Password
            </Text>
            <View style={styles.inputRow}>
              <TextInput
                ref={passwordInputRef}
                style={styles.input}
                placeholder="••••••••"
                placeholderTextColor={withAlpha(colors.outline, 0.55)}
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={(val) => {
                  setErrorMsg(null);
                  setPassword(val);
                }}
                onFocus={() => {
                  void selectionHaptic();
                  setPasswordFocused(true);
                }}
                onBlur={() => setPasswordFocused(false)}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={handleLogin}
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
          </Animated.View>
        </View>
      </Animated.View>

      <View style={[styles.bottomSection, isTyping && styles.bottomSectionTyping]}>
        {errorMsg && (
          <Animated.View entering={FadeInDown.duration(180)} style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={16} color={colors.errorText} />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </Animated.View>
        )}

        <PressableScale
          onPress={handleLogin}
          disabled={isSubmitting}
          scale={0.97}
          style={[styles.continueBtn, isSubmitting && styles.btnDisabled]}
          accessibilityRole="button"
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <>
              <Text style={styles.continueBtnText}>Sign In</Text>
              <Ionicons name="arrow-forward" size={18} color={colors.onPrimary} />
            </>
          )}
        </PressableScale>

        {!isTyping && (
          <Pressable
            onPress={() => {
              void selectionHaptic();
              onSwitchToSignup();
            }}
            style={({ pressed }) => [styles.signupLink, pressed && { opacity: 0.7 }]}
            hitSlop={10}
          >
            <Text style={styles.signupLinkText}>
              New to Milo? <Text style={styles.signupLinkHighlight}>Create account</Text>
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
    title: {
      ...typography.headlineLgMobile,
      fontSize: 30,
      lineHeight: 36,
      color: colors.onSurface,
      marginBottom: spacing.lg,
      marginTop: spacing.sm,
    },
    titleTyping: {
      marginBottom: spacing.smMd,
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
    eyeBtn: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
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
    btnDisabled: {
      opacity: 0.6,
    },
    continueBtnText: {
      ...typography.titleMd,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    signupLink: {
      minHeight: 36,
      justifyContent: 'center',
    },
    signupLinkText: {
      ...typography.bodyMd,
      color: colors.onSurfaceVariant,
    },
    signupLinkHighlight: {
      color: colors.primary,
      fontWeight: '600',
    },
  });

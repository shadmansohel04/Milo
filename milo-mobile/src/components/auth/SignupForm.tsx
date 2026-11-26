import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import type { AuthFormProps } from './LoginForm';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getValidationError(
  email: string,
  password: string,
  confirmPassword: string,
): string | null {
  if (!EMAIL_PATTERN.test(email)) {
    return 'Enter a valid email address.';
  }

  if (
    password.length < 8 ||
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/\d/.test(password)
  ) {
    return 'Password needs 8+ chars with upper, lower, and a number.';
  }

  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }

  return null;
}

export default function SignupForm({
  email,
  setEmail,
  username,
  setUsername,
  password,
  setPassword,
  showPassword,
  setShowPassword,
  focusedField,
  setFocusedField,
  error,
  isSubmitting,
  onSubmit,
}: AuthFormProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [confirmPassword, setConfirmPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = () => {
    const nextError = getValidationError(email, password, confirmPassword);
    setValidationError(nextError);

    if (!nextError) {
      onSubmit();
    }
  };

  return (
    <View style={styles.form}>
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Email</Text>
        <View
          style={[
            styles.inputBox,
            focusedField === 'email' && styles.inputBoxFocused,
          ]}
        >
          <MaterialIcons
            name="alternate-email"
            size={19}
            color={focusedField === 'email' ? colors.primary : colors.outline}
          />
          <TextInput
            style={styles.input}
            placeholder="you@example.com"
            placeholderTextColor={withAlpha(colors.outline, 0.55)}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setValidationError(null);
            }}
            onFocus={() => setFocusedField('email')}
            onBlur={() => setFocusedField(null)}
            selectionColor={colors.primary}
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Username</Text>
        <View
          style={[
            styles.inputBox,
            focusedField === 'username' && styles.inputBoxFocused,
          ]}
        >
          <MaterialIcons
            name="person-outline"
            size={19}
            color={focusedField === 'username' ? colors.primary : colors.outline}
          />
          <TextInput
            style={styles.input}
            placeholder="Username"
            placeholderTextColor={withAlpha(colors.outline, 0.55)}
            keyboardType="default"
            autoCapitalize="none"
            autoCorrect={false}
            value={username}
            onChangeText={setUsername}
            onFocus={() => setFocusedField('username')}
            onBlur={() => setFocusedField(null)}
            selectionColor={colors.primary}
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Password</Text>
        <View
          style={[
            styles.inputBox,
            focusedField === 'password' && styles.inputBoxFocused,
          ]}
        >
          <MaterialIcons
            name="lock-outline"
            size={19}
            color={focusedField === 'password' ? colors.primary : colors.outline}
          />
          <TextInput
            style={styles.input}
            placeholder="••••••••"
            placeholderTextColor={withAlpha(colors.outline, 0.55)}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setValidationError(null);
            }}
            onFocus={() => setFocusedField('password')}
            onBlur={() => setFocusedField(null)}
            selectionColor={colors.primary}
          />
          <Pressable
            onPress={() => setShowPassword(!showPassword)}
            hitSlop={10}
            style={styles.eyeBtn}
          >
            <MaterialIcons
              name={showPassword ? 'visibility-off' : 'visibility'}
              size={20}
              color={colors.outline}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Confirm Password</Text>
        <View
          style={[
            styles.inputBox,
            focusedField === 'confirmPassword' && styles.inputBoxFocused,
          ]}
        >
          <MaterialIcons
            name="lock-outline"
            size={19}
            color={focusedField === 'confirmPassword' ? colors.primary : colors.outline}
          />
          <TextInput
            style={styles.input}
            placeholder="Re-enter password"
            placeholderTextColor={withAlpha(colors.outline, 0.55)}
            secureTextEntry
            autoCapitalize="none"
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              setValidationError(null);
            }}
            onFocus={() => setFocusedField('confirmPassword')}
            onBlur={() => setFocusedField(null)}
            selectionColor={colors.primary}
          />
        </View>
      </View>

      {(validationError || error) && (
        <View style={styles.errorBox} accessibilityRole="alert">
          <MaterialIcons name="error-outline" size={18} color={colors.errorText} />
          <Text style={styles.errorText}>{validationError || error}</Text>
        </View>
      )}

      <PressableScale
        style={[styles.submitBtn, isSubmitting && styles.submitBtnDisabled]}
        onPress={handleSubmit}
        disabled={isSubmitting}
        haptic="medium"
        scale={0.97}
      >
        <Text style={styles.submitText}>
          {isSubmitting ? 'Creating account…' : 'Sign Up'}
        </Text>
        <MaterialIcons name="arrow-forward" size={18} color={colors.onPrimary} />
      </PressableScale>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    form: {
      gap: spacing.md,
    },
    fieldGroup: {
      gap: 6,
    },
    label: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    inputBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      height: 52,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1.5,
      borderColor: colors.borderSubtle,
    },
    inputBoxFocused: {
      backgroundColor: colors.surfaceContainer,
      borderColor: colors.primary,
    },
    input: {
      flex: 1,
      ...typography.bodyMd,
      color: colors.onSurface,
      paddingVertical: 0,
      margin: 0,
      lineHeight: undefined,
      textAlignVertical: 'center',
      includeFontPadding: false,
    },
    eyeBtn: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.errorMuted,
      borderWidth: 1,
      borderColor: colors.errorBorder,
    },
    errorText: {
      flex: 1,
      ...typography.bodySm,
      color: colors.errorText,
    },
    submitBtn: {
      marginTop: spacing.xs,
      minHeight: 52,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    submitBtnDisabled: {
      opacity: 0.6,
    },
    submitText: {
      ...typography.titleMd,
      color: colors.onPrimary,
      fontWeight: '700',
    },
  });

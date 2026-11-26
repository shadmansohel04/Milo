import React, { useMemo } from 'react';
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

export interface AuthFormProps {
  email: string;
  setEmail: (value: string) => void;
  username: string;
  setUsername: (value: string) => void;
  password: string;
  setPassword: (value: string) => void;
  showPassword: boolean;
  setShowPassword: (value: boolean) => void;
  focusedField: 'email' | 'username' | 'password' | 'confirmPassword' | null;
  setFocusedField: (
    value: 'email' | 'username' | 'password' | 'confirmPassword' | null,
  ) => void;
  error: string | null;
  isSubmitting: boolean;
  onSubmit: () => void;
}

export default function LoginForm({
  email,
  setEmail,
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
            onChangeText={setEmail}
            onFocus={() => setFocusedField('email')}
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
            onChangeText={setPassword}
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

      {error && (
        <View style={styles.errorBox} accessibilityRole="alert">
          <MaterialIcons name="error-outline" size={18} color={colors.errorText} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <PressableScale
        style={[styles.submitBtn, isSubmitting && styles.submitBtnDisabled]}
        onPress={onSubmit}
        disabled={isSubmitting}
        haptic="medium"
        scale={0.97}
      >
        <Text style={styles.submitText}>
          {isSubmitting ? 'Signing in…' : 'Sign In'}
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

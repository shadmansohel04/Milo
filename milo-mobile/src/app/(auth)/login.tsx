import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import appIcon from '@/assets/images/icon.png';
import { borderRadius, spacing, typography, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { selectionHaptic } from '@/utils/haptics';
import { useAuth } from '@/context/auth';
import LoginForm, { type AuthFormProps } from '@/components/auth/LoginForm';
import SignupForm from '@/components/auth/SignupForm';
import { logIn, signUp } from '@/services/auth-api';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<
    'email' | 'username' | 'password' | 'confirmPassword' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!email.trim() || !password) {
      setError('Enter both email and password.');
      return;
    }

    if (!isLogin && !username.trim()) {
      setError('Enter a username.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccessMessage(null);
    try {
      if (!isLogin) {
        try {
          await signUp(email.trim(), username.trim(), password);
          setSuccessMessage('Account created. Sign in below.');
          setPassword('');
          setIsLogin(true);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Please try again.';
          setError(`Could not create your account: ${message}`);
        }
        return;
      }

      const result = await logIn(email.trim(), password);
      await signIn(result.access_token);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Please try again.';
      setError(`Could not sign in: ${message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const formProps: AuthFormProps = {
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
    onSubmit: handleSubmit,
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.logoBox}>
              <Image
                source={appIcon}
                style={styles.logoImage}
                contentFit="contain"
                cachePolicy="disk"
              />
            </View>
            <Text style={styles.title}>
              milo<Text style={styles.titleAccent}>.</Text>
            </Text>
          </View>

          <View style={styles.tabBar}>
            {(['Login', 'Sign Up'] as const).map((label, idx) => {
              const active = isLogin ? idx === 0 : idx === 1;
              return (
                <Pressable
                  key={label}
                  style={[styles.tab, active && styles.tabActive]}
                  onPress={() => {
                    void selectionHaptic();
                    setIsLogin(label === 'Login');
                    setPassword('');
                    setShowPassword(false);
                    setError(null);
                    setSuccessMessage(null);
                  }}
                  disabled={isSubmitting}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {successMessage && (
            <View style={styles.successBox} accessibilityRole="alert">
              <MaterialIcons name="check-circle-outline" size={18} color={colors.primary} />
              <Text style={styles.successText}>{successMessage}</Text>
            </View>
          )}

          {isLogin ? (
            <LoginForm {...formProps} />
          ) : (
            <SignupForm {...formProps} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    flex: {
      flex: 1,
    },
    container: {
      flexGrow: 1,
      justifyContent: 'flex-start',
      paddingTop: spacing.xl,
      paddingHorizontal: spacing.margin,
      paddingBottom: spacing.lg,
    },
    header: {
      alignItems: 'center',
      marginBottom: spacing.lg,
    },
    logoBox: {
      width: 76,
      height: 76,
      borderRadius: borderRadius.xxl,
      backgroundColor: colors.surfaceContainerLow,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.smMd,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    logoImage: {
      width: 66,
      height: 66,
      borderRadius: borderRadius.xl,
    },
    title: {
      ...typography.headlineLgMobile,
      color: colors.onSurface,
    },
    titleAccent: {
      color: colors.primary,
    },
    tabBar: {
      flexDirection: 'row',
      padding: 4,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      marginBottom: spacing.lg,
    },
    tab: {
      flex: 1,
      minHeight: 40,
      justifyContent: 'center',
      borderRadius: borderRadius.lg,
      alignItems: 'center',
    },
    tabActive: {
      backgroundColor: colors.primary,
    },
    tabText: {
      ...typography.labelLg,
      color: colors.onSurfaceVariant,
    },
    tabTextActive: {
      color: colors.onPrimary,
      fontWeight: '700',
    },
    successBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      marginBottom: spacing.md,
    },
    successText: {
      flex: 1,
      ...typography.bodySm,
      color: colors.primary,
    },
  });

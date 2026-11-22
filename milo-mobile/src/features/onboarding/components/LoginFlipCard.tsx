import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  FadeInDown,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { logIn } from '@/services/auth-api';
import { useAuth } from '@/context/auth';
import { lightHaptic, errorHaptic, successHaptic, selectionHaptic } from '../utils/haptics';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';

interface Props {
  initialEmail?: string;
  onSwitchToSignup: () => void;
}

export default function LoginFlipCard({ initialEmail = '', onSwitchToSignup }: Props) {
  const { signIn } = useAuth();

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
      withTiming(0, { duration: 40 })
    );
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      triggerShake('Please enter both your email and password.');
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
      const message = err instanceof Error ? err.message : 'Could not sign in. Please verify your credentials.';
      triggerShake(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, isTyping && styles.containerTyping]}>
      <Animated.View style={[styles.content, isTyping && styles.contentTyping, shakeStyle]}>
        <Animated.View entering={FadeInDown.duration(300).springify()}>
          <Text style={styles.title}>Sign in to Milo.</Text>
          <Text style={[styles.subtitle, isTyping && styles.subtitleTyping]}>
            Enter your credentials to access your spending dashboard and budgets.
          </Text>
        </Animated.View>

        <View style={styles.form}>
          {/* Email input */}
          <Animated.View
            entering={FadeInDown.delay(60).duration(250)}
            style={[styles.inputCard, emailFocused && styles.inputCardFocused]}
          >
            <Text style={[styles.label, emailFocused && styles.labelFocused]}>
              EMAIL ADDRESS
            </Text>
            <TextInput
              ref={emailInputRef}
              style={styles.input}
              placeholder="alex@example.com"
              placeholderTextColor="#86948a"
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
            />
          </Animated.View>

          {/* Password input */}
          <Animated.View
            entering={FadeInDown.delay(120).duration(250)}
            style={[styles.inputCard, passwordFocused && styles.inputCardFocused]}
          >
            <Text style={[styles.label, passwordFocused && styles.labelFocused]}>
              PASSWORD
            </Text>
            <View style={styles.inputRow}>
              <TextInput
                ref={passwordInputRef}
                style={styles.input}
                placeholder="Your master password"
                placeholderTextColor="#86948a"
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
              />
              <Pressable
                onPress={() => {
                  void selectionHaptic();
                  setShowPassword(!showPassword);
                }}
                hitSlop={12}
                style={styles.eyeBtn}
              >
                <Ionicons
                  name={showPassword ? 'eye-off' : 'eye'}
                  size={20}
                  color="#86948a"
                />
              </Pressable>
            </View>
          </Animated.View>
        </View>
      </Animated.View>

      {/* Bottom CTA */}
      <View style={[styles.bottomSection, isTyping && styles.bottomSectionTyping]}>
        {/* Error Message */}
        {errorMsg && (
          <Animated.View entering={FadeInDown.duration(200)} style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={16} color="#ffb4ab" />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </Animated.View>
        )}

        <Pressable
          onPress={handleLogin}
          disabled={isSubmitting}
          style={({ pressed }) => [
            styles.continueBtn,
            isSubmitting && styles.btnDisabled,
            pressed && styles.btnPressed,
          ]}
          accessibilityRole="button"
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color="#003824" />
          ) : (
            <>
              <Text style={styles.continueBtnText}>Sign In</Text>
              <Ionicons name="arrow-forward" size={18} color="#003824" />
            </>
          )}
        </Pressable>

        {/* Excluded from dynamic keyboard movement when typing */}
        {!isTyping && (
          <Pressable
            onPress={() => {
              void selectionHaptic();
              onSwitchToSignup();
            }}
            style={({ pressed }) => [styles.signupLink, pressed && styles.btnPressed]}
            hitSlop={10}
          >
            <Text style={styles.signupLinkText}>
              New to Milo? <Text style={styles.signupLinkHighlight}>Create an account</Text>
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    paddingBottom: 24,
  },
  containerTyping: {
    paddingBottom: 10,
  },
  content: {
    paddingTop: 16,
  },
  contentTyping: {
    paddingTop: 4,
  },
  title: {
    fontSize: 30,
    fontWeight: '800',
    color: '#e0e3e8',
    letterSpacing: -0.6,
    marginBottom: 8,
    marginTop: 8,
  },
  subtitle: {
    fontSize: 15,
    color: '#bbcabf',
    lineHeight: 22,
    marginBottom: 28,
  },
  subtitleTyping: {
    marginBottom: 12,
  },
  form: {
    gap: 16,
  },
  inputCard: {
    backgroundColor: '#181c20',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  inputCardFocused: {
    borderColor: '#4edea3',
    backgroundColor: '#1c2024',
    shadowColor: '#4edea3',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: '#86948a',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  labelFocused: {
    color: '#4edea3',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: '#e0e3e8',
    fontWeight: '500',
    padding: 0,
    height: 36,
    minHeight: 36,
  },
  eyeBtn: {
    padding: 4,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 180, 171, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 180, 171, 0.25)',
    width: '100%',
  },
  errorText: {
    fontSize: 13,
    color: '#ffb4ab',
    fontWeight: '600',
    textAlign: 'center',
  },
  bottomSection: {
    gap: 16,
    alignItems: 'center',
    width: '100%',
  },
  bottomSectionTyping: {
    gap: 10,
  },
  continueBtn: {
    backgroundColor: '#4edea3',
    height: 54,
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    shadowColor: '#4edea3',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  continueBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#003824',
  },
  btnPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  signupLink: {
    paddingVertical: 4,
  },
  signupLinkText: {
    fontSize: 14,
    color: '#bbcabf',
  },
  signupLinkHighlight: {
    color: '#4edea3',
    fontWeight: '600',
  },
});

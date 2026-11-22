import React, { useState, useMemo, useRef } from 'react';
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
import { lightHaptic, errorHaptic, selectionHaptic } from '../utils/haptics';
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
  const [showPassword, setShowPassword] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const passwordInputRef = useRef<TextInput>(null);

  const isKeyboardVisible = useKeyboardVisible();
  const isTyping = isKeyboardVisible || isFocused;

  // Evaluate password strength: 0 = weak, 1 = moderate, 2 = strong
  const strengthInfo = useMemo(() => {
    if (!password) {
      return { score: 0, text: 'Must be at least 8 characters', color: '#86948a', pct: 0.05 };
    }
    if (password.length < 8) {
      return { score: 0, text: 'Too short (min 8 characters)', color: '#ffb4ab', pct: 0.25 };
    }
    const hasLetter = /[a-zA-Z]/.test(password);
    const hasDigitOrSpecial = /[\d!@#$%^&*(),.?":{}|<>]/.test(password);

    if (hasLetter && hasDigitOrSpecial && password.length >= 10) {
      return { score: 2, text: 'Strong & Secure', color: '#4edea3', pct: 1.0 };
    }
    return { score: 1, text: 'Getting stronger (add numbers or symbols)', color: '#fde047', pct: 0.65 };
  }, [password]);

  // Shake animation on error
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
      withTiming(0, { duration: 40 })
    );
  };

  const handleSubmit = () => {
    setLocalError(null);
    if (!password || password.length < 8) {
      triggerShake('Password must be at least 8 characters long.');
      return;
    }
    void lightHaptic();
    onSubmit();
  };

  const activeError = localError || externalError;
  const isAccountAlreadyExists = externalError?.toLowerCase().includes('already') ||
    externalError?.toLowerCase().includes('registered') ||
    externalError?.toLowerCase().includes('exists');

  return (
    <View style={[styles.container, isTyping && styles.containerTyping]}>
      <Animated.View style={[styles.content, isTyping && styles.contentTyping, shakeStyle]}>
        {/* Header Hook */}
        <Animated.View entering={FadeInDown.duration(400).springify()}>
          <Text style={styles.title}>Secure your vault, {name || 'there'}.</Text>
          <Text style={[styles.subtitle, isTyping && styles.subtitleTyping]}>
            Create a password to encrypt your Milo session and secure your data.
          </Text>
        </Animated.View>

        {/* Password Input Card */}
        <Animated.View
          entering={FadeInDown.delay(100).duration(400).springify()}
          style={[styles.inputCard, isFocused && styles.inputCardFocused]}
        >
          <Text style={[styles.label, isFocused && styles.labelFocused]}>
            MASTER PASSWORD
          </Text>
          <View style={styles.inputRow}>
            <TextInput
              ref={passwordInputRef}
              style={styles.input}
              placeholder="At least 8 characters"
              placeholderTextColor="#86948a"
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

          {/* Liquid Strength Bar */}
          <View style={styles.strengthTrack}>
            <View
              style={[
                styles.strengthFill,
                {
                  width: `${strengthInfo.pct * 100}%`,
                  backgroundColor: strengthInfo.color,
                },
              ]}
            />
          </View>
          <Text style={[styles.strengthText, { color: strengthInfo.color }]}>
            {strengthInfo.text}
          </Text>
        </Animated.View>
      </Animated.View>

      {/* Bottom CTA */}
      <View style={[styles.bottomSection, isTyping && styles.bottomSectionTyping]}>
        {/* Error Feedback */}
        {activeError && (
          <Animated.View entering={FadeInDown.duration(200)} style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={16} color="#ffb4ab" />
            <Text style={styles.errorText}>{activeError}</Text>
          </Animated.View>
        )}

        {/* Helpful Shortcut if account already exists */}
        {isAccountAlreadyExists && (
          <Pressable
            onPress={() => {
              void selectionHaptic();
              onSwitchToLogin();
            }}
            style={styles.alreadyExistsBtn}
          >
            <Text style={styles.alreadyExistsText}>
              Tap here to sign in with this email →
            </Text>
          </Pressable>
        )}

        <Pressable
          onPress={handleSubmit}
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
              <Text style={styles.continueBtnText}>Create Account</Text>
              <Ionicons name="arrow-forward" size={18} color="#003824" />
            </>
          )}
        </Pressable>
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
  inputCard: {
    backgroundColor: '#181c20',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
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
  strengthTrack: {
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 2,
    marginTop: 12,
    marginBottom: 6,
    overflow: 'hidden',
  },
  strengthFill: {
    height: '100%',
    borderRadius: 2,
  },
  strengthText: {
    fontSize: 12,
    fontWeight: '600',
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
  alreadyExistsBtn: {
    alignSelf: 'center',
    paddingVertical: 4,
  },
  alreadyExistsText: {
    color: '#4edea3',
    fontSize: 13,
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
});

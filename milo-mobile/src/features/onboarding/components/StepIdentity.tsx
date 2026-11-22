import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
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
  const [nameFocused, setNameFocused] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isKeyboardVisible = useKeyboardVisible();
  const isTyping = isKeyboardVisible || nameFocused || emailFocused;

  const nameInputRef = useRef<TextInput>(null);
  const emailInputRef = useRef<TextInput>(null);

  // Shake animation on validation error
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
      withTiming(0, { duration: 40 })
    );
  };

  const handleContinue = () => {
    setErrorMessage(null);
    if (!name.trim()) {
      triggerShake('Please tell us your name.');
      return;
    }
    if (!email.trim() || !email.includes('@') || !email.includes('.')) {
      triggerShake('Please enter a valid email address.');
      return;
    }

    void lightHaptic();
    onContinue();
  };

  return (
    <View style={[styles.container, isTyping && styles.containerTyping]}>
      <Animated.View style={[styles.content, isTyping && styles.contentTyping, shakeStyle]}>
        {/* Header Hook */}
        <Animated.View entering={FadeInDown.duration(400).springify()}>
          <Text style={styles.title}>Meet Milo.</Text>
          <Text style={[styles.subtitle, isTyping && styles.subtitleTyping]}>
            Your intelligent personal finance companion.
          </Text>
        </Animated.View>

        {/* Form Fields */}
        <View style={styles.form}>
          {/* Name Field */}
          <Animated.View
            entering={FadeInDown.delay(100).duration(400).springify()}
            style={[
              styles.inputCard,
              nameFocused && styles.inputCardFocused,
            ]}
          >
            <Text style={[styles.label, nameFocused && styles.labelFocused]}>
              PREFERRED NAME
            </Text>
            <View style={styles.inputRow}>
              <TextInput
                ref={nameInputRef}
                style={styles.input}
                placeholder="e.g. Alex"
                placeholderTextColor="#86948a"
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
              />
              {name.trim().length > 0 && (
                <Ionicons name="checkmark-circle" size={20} color="#4edea3" />
              )}
            </View>
          </Animated.View>

          {/* Email Field */}
          <Animated.View
            entering={FadeInDown.delay(200).duration(400).springify()}
            style={[
              styles.inputCard,
              emailFocused && styles.inputCardFocused,
            ]}
          >
            <Text style={[styles.label, emailFocused && styles.labelFocused]}>
              EMAIL ADDRESS
            </Text>
            <View style={styles.inputRow}>
              <TextInput
                ref={emailInputRef}
                style={styles.input}
                placeholder="alex@example.com"
                placeholderTextColor="#86948a"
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
              />
              {email.includes('@') && email.includes('.') && (
                <Ionicons name="checkmark-circle" size={20} color="#4edea3" />
              )}
            </View>
          </Animated.View>
        </View>
      </Animated.View>

      {/* Bottom Actions */}
      <View style={[styles.bottomSection, isTyping && styles.bottomSectionTyping]}>
        {/* Inline Error Message */}
        {errorMessage && (
          <Animated.View entering={FadeInDown.duration(200)} style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={16} color="#ffb4ab" />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </Animated.View>
        )}

        <Pressable
          onPress={handleContinue}
          style={({ pressed }) => [styles.continueBtn, pressed && styles.btnPressed]}
          accessibilityRole="button"
        >
          <Text style={styles.continueBtnText}>Continue</Text>
          <Ionicons name="arrow-forward" size={18} color="#003824" />
        </Pressable>

        {/* Excluded from dynamic keyboard movement when typing */}
        {!isTyping && (
          <Pressable
            onPress={() => {
              void selectionHaptic();
              onSwitchToLogin();
            }}
            style={({ pressed }) => [styles.loginLink, pressed && styles.btnPressed]}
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
  continueBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#003824',
  },
  btnPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  loginLink: {
    paddingVertical: 4,
  },
  loginLinkText: {
    fontSize: 14,
    color: '#bbcabf',
  },
  loginLinkHighlight: {
    color: '#4edea3',
    fontWeight: '600',
  },
});

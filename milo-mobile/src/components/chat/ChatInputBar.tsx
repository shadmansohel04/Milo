import React, { useState, useEffect } from 'react';
import {
  View,
  TextInput,
  StyleSheet,
  Pressable,
  Platform,
  Keyboard,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import theme, { colors, spacing, typography } from '@/constants/theme';

interface ChatInputBarProps {
  onSend: (text: string) => void;
  onVoicePress?: () => void;
  disabled?: boolean;
  onFocus?: () => void;
}

const STATIC_PLACEHOLDER = 'Ask Milo anything...';

// Pre-computed static color tokens so worklet doesn't call remote functions on UI thread
const BORDER_ACTIVE = theme.withAlpha(colors.primary, 0.7);
const BORDER_INACTIVE = theme.withAlpha(colors.outlineVariant, 0.4);

export default function ChatInputBar({ onSend, onVoicePress, disabled, onFocus }: ChatInputBarProps) {
  const [text, setText] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const insets = useSafeAreaInsets();

  const sendButtonScale = useSharedValue(1);
  const focusBorderProgress = useSharedValue(0);

  // Track keyboard visibility so we eliminate padding between the input and keyboard
  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setIsKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setIsKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const canSend = text.trim().length > 0 && !disabled;

  useEffect(() => {
    focusBorderProgress.value = withTiming(isFocused ? 1 : 0, { duration: 250 });
  }, [isFocused, focusBorderProgress]);

  const handleSend = () => {
    if (!canSend) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sendButtonScale.value = withSpring(0.85, { damping: 10 }, () => {
      sendButtonScale.value = withSpring(1);
    });
    const trimmed = text.trim();
    setText('');
    onSend(trimmed);
  };

  const animatedSendStyle = useAnimatedStyle(() => ({
    transform: [{ scale: sendButtonScale.value }],
  }));

  const animatedContainerStyle = useAnimatedStyle(() => {
    return {
      borderColor: focusBorderProgress.value > 0.5 ? BORDER_ACTIVE : BORDER_INACTIVE,
    };
  });

  // When keyboard is visible, remove extra insets so it sits flush without gap
  const bottomPadding = isKeyboardVisible ? 2 : Math.max(insets.bottom, spacing.xs);

  return (
    <View
      style={[
        styles.wrapper,
        {
          paddingBottom: bottomPadding,
        },
      ]}
    >
      {/* Floating Island Pill */}
      <Animated.View style={[styles.floatingDock, animatedContainerStyle]}>
        <TextInput
          accessibilityLabel="Message Milo input field"
          style={styles.textInput}
          placeholder={STATIC_PLACEHOLDER}
          placeholderTextColor={colors.onSurfaceVariant}
          value={text}
          onChangeText={setText}
          onFocus={() => {
            setIsFocused(true);
            onFocus?.();
          }}
          onBlur={() => setIsFocused(false)}
          multiline
          maxLength={1000}
          editable={!disabled}
          returnKeyType="default"
        />

        <Animated.View style={animatedSendStyle}>
          {canSend ? (
            <Pressable
              accessibilityLabel="Send message"
              accessibilityRole="button"
              onPress={handleSend}
              style={({ pressed }) => [
                styles.sendButton,
                styles.sendButtonActive,
                pressed && styles.sendButtonPressed,
              ]}
            >
              <MaterialIcons name="arrow-upward" size={19} color={colors.onBrand} />
            </Pressable>
          ) : (
            <Pressable
              accessibilityLabel="Start voice call with Milo"
              accessibilityRole="button"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                onVoicePress?.();
              }}
              disabled={disabled}
              style={({ pressed }) => [
                styles.sendButton,
                styles.voiceButton,
                pressed && styles.sendButtonPressed,
              ]}
            >
              <MaterialIcons name="mic" size={20} color={colors.primary} />
            </Pressable>
          )}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: 'transparent',
    paddingHorizontal: spacing.margin,
    paddingTop: 4,
  },
  floatingDock: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.withAlpha(colors.surfaceContainerHigh, 0.95),
    borderRadius: 26,
    borderWidth: 1.2,
    borderColor: theme.withAlpha(colors.outlineVariant, 0.4),
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 4 : 2,
    minHeight: 48,
    maxHeight: 120,
    gap: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  textInput: {
    flex: 1,
    ...typography.bodyMd,
    lineHeight: undefined,
    color: colors.onSurface,
    paddingTop: 10,
    paddingBottom: 10,
    minHeight: 34,
    maxHeight: 100,
    fontSize: 14.5,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  sendButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 2,
  },
  sendButtonActive: {
    backgroundColor: colors.primaryContainer,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 3,
  },
  sendButtonDisabled: {
    backgroundColor: theme.withAlpha(colors.surfaceContainerHighest, 0.6),
  },
  voiceButton: {
    backgroundColor: theme.withAlpha(colors.primary, 0.12),
    borderWidth: 1,
    borderColor: theme.withAlpha(colors.primary, 0.3),
  },
  sendButtonPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.9,
  },
});

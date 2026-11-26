import React, { useEffect, useMemo, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import {
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { TIMING_NORMAL } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import { mediumHaptic } from '@/utils/haptics';

interface ChatInputBarProps {
  onSend: (text: string) => void;
  onVoicePress?: () => void;
  disabled?: boolean;
  onFocus?: () => void;
}

const STATIC_PLACEHOLDER = 'Ask Milo…';

export default function ChatInputBar({
  onSend,
  onVoicePress,
  disabled,
  onFocus,
}: ChatInputBarProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();

  const [text, setText] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  const sendButtonScale = useSharedValue(1);
  const focusProgress = useSharedValue(0);

  const borderInactive = colors.borderSubtle;
  const borderActive = withAlpha(colors.primary, 0.7);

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
    focusProgress.value = withTiming(isFocused ? 1 : 0, { duration: TIMING_NORMAL });
  }, [isFocused, focusProgress]);

  const handleSend = () => {
    if (!canSend) return;
    void mediumHaptic();
    sendButtonScale.value = withSpring(0.86, { damping: 12 }, () => {
      sendButtonScale.value = withSpring(1);
    });
    const trimmed = text.trim();
    setText('');
    onSend(trimmed);
  };

  const animatedSendStyle = useAnimatedStyle(() => ({
    transform: [{ scale: sendButtonScale.value }],
  }));

  const animatedContainerStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(
      focusProgress.value,
      [0, 1],
      [borderInactive, borderActive],
    ),
  }));

  const bottomPadding = isKeyboardVisible ? 4 : Math.max(insets.bottom, spacing.xs);

  return (
    <View style={[styles.wrapper, { paddingBottom: bottomPadding }]}>
      <Animated.View style={[styles.floatingDock, animatedContainerStyle]}>
        <TextInput
          accessibilityLabel="Message Milo input field"
          style={styles.textInput}
          placeholder={STATIC_PLACEHOLDER}
          placeholderTextColor={colors.outline}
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
          selectionColor={colors.primary}
          cursorColor={colors.primary}
        />

        <Animated.View style={animatedSendStyle}>
          {canSend ? (
            <Pressable
              accessibilityLabel="Send message"
              accessibilityRole="button"
              hitSlop={6}
              onPress={handleSend}
              style={({ pressed }) => [
                styles.actionButton,
                styles.sendButtonActive,
                pressed && styles.buttonPressed,
              ]}
            >
              <MaterialIcons name="arrow-upward" size={19} color={colors.onPrimary} />
            </Pressable>
          ) : (
            <Pressable
              accessibilityLabel="Start voice call with Milo"
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => {
                void mediumHaptic();
                onVoicePress?.();
              }}
              disabled={disabled}
              style={({ pressed }) => [
                styles.actionButton,
                styles.voiceButton,
                pressed && styles.buttonPressed,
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

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      backgroundColor: 'transparent',
      paddingHorizontal: spacing.margin,
      paddingTop: spacing.xs,
    },
    floatingDock: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: withAlpha(colors.surfaceContainerHigh, 0.96),
      borderRadius: 26,
      borderWidth: 1.2,
      borderColor: colors.borderSubtle,
      paddingLeft: spacing.md,
      paddingRight: 8,
      paddingVertical: Platform.OS === 'ios' ? 4 : 2,
      minHeight: 50,
      maxHeight: 120,
      gap: spacing.sm,
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.14,
      shadowRadius: 10,
      elevation: 4,
    },
    textInput: {
      flex: 1,
      ...typography.bodyMd,
      lineHeight: undefined,
      color: colors.onSurface,
      paddingTop: 10,
      paddingBottom: 10,
      minHeight: 36,
      maxHeight: 100,
      fontSize: 15,
      textAlignVertical: 'center',
      includeFontPadding: false,
    },
    actionButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      justifyContent: 'center',
      alignItems: 'center',
    },
    sendButtonActive: {
      backgroundColor: colors.primary,
    },
    voiceButton: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderWidth: 1,
      borderColor: withAlpha(colors.primary, 0.28),
    },
    buttonPressed: {
      transform: [{ scale: 0.94 }],
      opacity: 0.9,
    },
  });

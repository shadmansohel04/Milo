import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeInRight,
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { STAGGER_MS } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import PressableScale from '@/components/shared/PressableScale';
import MiloGlyph from '@/components/shared/MiloGlyph';
import MarkdownText from './MarkdownText';
import type { ChatAction, ChatMessage } from './types';

interface ChatMessageBubbleProps {
  message: ChatMessage;
  onRetry?: (messageId: string) => void;
  onSelectAction?: (action: ChatAction) => void;
}

function formatTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function ThinkingWave({ styles }: { styles: ReturnType<typeof createStyles> }) {
  const dot1 = useSharedValue(0.3);
  const dot2 = useSharedValue(0.3);
  const dot3 = useSharedValue(0.3);

  useEffect(() => {
    dot1.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 380, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.3, { duration: 380, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    const t2 = setTimeout(() => {
      dot2.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 380, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.3, { duration: 380, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
    }, 140);

    const t3 = setTimeout(() => {
      dot3.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 380, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.3, { duration: 380, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
    }, 280);

    return () => {
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [dot1, dot2, dot3]);

  const style1 = useAnimatedStyle(() => ({
    opacity: dot1.value,
    transform: [{ scale: 0.85 + dot1.value * 0.3 }],
  }));
  const style2 = useAnimatedStyle(() => ({
    opacity: dot2.value,
    transform: [{ scale: 0.85 + dot2.value * 0.3 }],
  }));
  const style3 = useAnimatedStyle(() => ({
    opacity: dot3.value,
    transform: [{ scale: 0.85 + dot3.value * 0.3 }],
  }));

  return (
    <View style={styles.thinkingContainer}>
      <Animated.View style={[styles.thinkingDot, style1]} />
      <Animated.View style={[styles.thinkingDot, style2]} />
      <Animated.View style={[styles.thinkingDot, style3]} />
      <Text style={styles.thinkingLabel}>Thinking…</Text>
    </View>
  );
}

export default function ChatMessageBubble({
  message,
  onRetry,
  onSelectAction,
}: ChatMessageBubbleProps) {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const isUser = message.sender === 'user';
  const timeString = formatTime(message.timestamp);

  const handleActionPress = (action: ChatAction) => {
    void selectionHaptic();
    if (action.action === 'navigate') {
      router.push(action.target as any);
    } else if (onSelectAction) {
      onSelectAction(action);
    }
  };

  const isThinking = !isUser && message.isThinking && !message.text;

  if (isUser) {
    return (
      <Animated.View
        entering={FadeInDown.springify().damping(18).mass(0.7)}
        style={styles.userContainer}
      >
        <View style={styles.userBubble}>
          <Text style={styles.userText}>{message.text}</Text>
          <View style={styles.userMeta}>
            <Text style={styles.userTime}>{timeString}</Text>
            {message.status === 'sending' && (
              <Ionicons
                name="time-outline"
                size={11}
                color={isDark ? colors.onSurfaceVariant : colors.onPrimary}
                style={styles.statusIcon}
              />
            )}
            {message.status === 'error' && (
              <PressableScale
                onPress={() => {
                  void mediumHaptic();
                  onRetry?.(message.id);
                }}
                style={styles.retryButton}
                hitSlop={8}
              >
                <MaterialIcons name="refresh" size={13} color={colors.errorText} />
                <Text style={styles.retryText}>Retry</Text>
              </PressableScale>
            )}
          </View>
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      entering={FadeInUp.springify().damping(18).mass(0.7)}
      style={styles.assistantContainer}
    >
      <View style={styles.assistantAvatar}>
        <MiloGlyph
          size={19}
          variant="face"
          color={colors.primary}
          shellColor={colors.surfaceContainer}
          mood={isThinking ? 'thinking' : 'idle'}
        />
      </View>

      <View style={styles.assistantContent}>
        <View style={styles.assistantBubble}>
          {isThinking ? (
            <ThinkingWave styles={styles} />
          ) : (
            <MarkdownText content={message.text} colors={colors} />
          )}
          {!isThinking && <Text style={styles.assistantTime}>{timeString}</Text>}
        </View>

        {message.actions && message.actions.length > 0 && (
          <View style={styles.actionsRow}>
            {message.actions.map((act, index) => (
              <Animated.View
                key={`${act.target}-${index}`}
                entering={FadeInRight.delay(index * STAGGER_MS).springify().damping(16)}
              >
                <PressableScale
                  onPress={() => handleActionPress(act)}
                  scale={0.96}
                  style={styles.actionPill}
                >
                  <Ionicons
                    name={act.action === 'navigate' ? 'arrow-forward' : 'chatbubble-outline'}
                    size={14}
                    color={colors.primary}
                  />
                  <Text style={styles.actionPillText}>{act.label}</Text>
                </PressableScale>
              </Animated.View>
            ))}
          </View>
        )}
      </View>
    </Animated.View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    userContainer: {
      alignItems: 'flex-end',
      marginVertical: spacing.xs,
      paddingHorizontal: spacing.margin,
    },
    userBubble: {
      maxWidth: '82%',
      backgroundColor: isDark ? '#0b3d2d' : colors.primary,
      borderWidth: 1,
      borderColor: isDark ? withAlpha(colors.primary, 0.28) : colors.primary,
      borderRadius: borderRadius.xl,
      borderBottomRightRadius: borderRadius.sm,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    userText: {
      ...typography.bodyMd,
      color: isDark ? colors.onSurface : colors.onPrimary,
      lineHeight: 21,
      fontSize: 15,
    },
    userMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      marginTop: 4,
      gap: 4,
    },
    userTime: {
      ...typography.labelSm,
      color: isDark ? withAlpha(colors.onSurface, 0.65) : withAlpha(colors.onPrimary, 0.8),
      fontSize: 10,
    },
    statusIcon: {
      opacity: 0.8,
    },
    retryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      marginLeft: 4,
    },
    retryText: {
      ...typography.labelSm,
      color: colors.errorText,
      fontSize: 10,
    },
    assistantContainer: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      marginVertical: spacing.xs,
      paddingHorizontal: spacing.margin,
    },
    assistantAvatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderWidth: 1,
      borderColor: withAlpha(colors.primary, 0.3),
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 4,
    },
    assistantContent: {
      flex: 1,
      maxWidth: '88%',
      gap: 6,
    },
    assistantBubble: {
      backgroundColor: withAlpha(colors.surfaceContainerLow, isDark ? 0.9 : 0.96),
      borderRadius: borderRadius.xl,
      borderTopLeftRadius: borderRadius.sm,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      paddingHorizontal: 14,
      paddingVertical: 11,
    },
    assistantTime: {
      ...typography.labelSm,
      color: colors.outline,
      fontSize: 10,
      marginTop: 4,
      alignSelf: 'flex-start',
    },
    actionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      paddingTop: 2,
    },
    actionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      paddingHorizontal: 12,
      minHeight: 36,
      borderRadius: borderRadius.full,
    },
    actionPillText: {
      ...typography.labelMd,
      color: colors.onSurface,
    },
    thinkingContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 4,
    },
    thinkingDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.primary,
    },
    thinkingLabel: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      marginLeft: 4,
    },
  });

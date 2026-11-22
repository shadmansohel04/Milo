import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Animated, {
  FadeInUp,
  FadeInDown,
  FadeInRight,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import theme, { colors, spacing, borderRadius, typography } from '@/constants/theme';
import MarkdownText from './MarkdownText';
import type { ChatMessage, ChatAction } from './types';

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

/**
 * Animated synaptic thinking wave indicator
 */
function ThinkingWave() {
  const dot1 = useSharedValue(0.3);
  const dot2 = useSharedValue(0.3);
  const dot3 = useSharedValue(0.3);

  useEffect(() => {
    dot1.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 400, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.3, { duration: 400, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      true,
    );

    const t2 = setTimeout(() => {
      dot2.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 400, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.3, { duration: 400, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
    }, 150);

    const t3 = setTimeout(() => {
      dot3.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 400, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.3, { duration: 400, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
    }, 300);

    return () => {
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [dot1, dot2, dot3]);

  const style1 = useAnimatedStyle(() => ({ opacity: dot1.value, transform: [{ scale: 0.8 + dot1.value * 0.4 }] }));
  const style2 = useAnimatedStyle(() => ({ opacity: dot2.value, transform: [{ scale: 0.8 + dot2.value * 0.4 }] }));
  const style3 = useAnimatedStyle(() => ({ opacity: dot3.value, transform: [{ scale: 0.8 + dot3.value * 0.4 }] }));

  return (
    <View style={styles.thinkingContainer}>
      <Animated.View style={[styles.thinkingDot, style1]} />
      <Animated.View style={[styles.thinkingDot, style2]} />
      <Animated.View style={[styles.thinkingDot, style3]} />
      <Text style={styles.thinkingLabel}>Synthesizing financial records…</Text>
    </View>
  );
}

export default function ChatMessageBubble({
  message,
  onRetry,
  onSelectAction,
}: ChatMessageBubbleProps) {
  const router = useRouter();
  const isUser = message.sender === 'user';
  const timeString = formatTime(message.timestamp);

  const handleActionPress = (action: ChatAction) => {
    Haptics.selectionAsync().catch(() => {});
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
        entering={FadeInDown.springify().damping(16).mass(0.7)}
        style={styles.userContainer}
      >
        <View style={styles.userBubble}>
          <Text style={styles.userText}>{message.text}</Text>
          <View style={styles.userMeta}>
            <Text style={styles.userTime}>{timeString}</Text>
            {message.status === 'sending' && (
              <Ionicons name="time-outline" size={11} color={colors.onBrand} style={styles.statusIcon} />
            )}
            {message.status === 'error' && (
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                  onRetry?.(message.id);
                }}
                style={styles.retryButton}
                hitSlop={6}
              >
                <MaterialIcons name="refresh" size={13} color={colors.error} />
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            )}
          </View>
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      entering={FadeInUp.springify().damping(16).mass(0.7)}
      style={styles.assistantContainer}
    >
      <View style={styles.assistantAvatar}>
        <Ionicons name="sparkles" size={13} color={colors.primary} />
      </View>

      <View style={styles.assistantContent}>
        <View style={styles.assistantBubble}>
          {isThinking ? (
            <ThinkingWave />
          ) : (
            <MarkdownText content={message.text} />
          )}
          {!isThinking && <Text style={styles.assistantTime}>{timeString}</Text>}
        </View>

        {/* Dynamic Action Pills */}
        {message.actions && message.actions.length > 0 && (
          <View style={styles.actionsRow}>
            {message.actions.map((act, index) => (
              <Animated.View
                key={`${act.target}-${index}`}
                entering={FadeInRight.delay(index * 60).springify().damping(14)}
              >
                <Pressable
                  onPress={() => handleActionPress(act)}
                  style={({ pressed }) => [styles.actionPill, pressed && styles.actionPillPressed]}
                >
                  <Ionicons
                    name={act.action === 'navigate' ? 'arrow-forward-circle' : 'chatbubble-ellipses'}
                    size={14}
                    color={colors.primary}
                  />
                  <Text style={styles.actionPillText}>{act.label}</Text>
                </Pressable>
              </Animated.View>
            ))}
          </View>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  userContainer: {
    alignItems: 'flex-end',
    marginVertical: spacing.xs,
    paddingHorizontal: spacing.margin,
  },
  userBubble: {
    maxWidth: '82%',
    backgroundColor: '#073b2b',
    borderWidth: 1,
    borderColor: 'rgba(78, 222, 163, 0.22)',
    borderRadius: 18,
    borderBottomRightRadius: 4,
    paddingHorizontal: 15,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 2,
  },
  userText: {
    ...typography.bodyMd,
    color: '#e0e3e8',
    lineHeight: 21,
    fontSize: 14.5,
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
    color: theme.withAlpha(colors.onBrand, 0.75),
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
    color: colors.error,
    fontSize: 10,
    fontWeight: '600',
  },

  assistantContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + 2,
    marginVertical: spacing.xs,
    paddingHorizontal: spacing.margin,
  },
  assistantAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.withAlpha(colors.primary, 0.14),
    borderWidth: 1,
    borderColor: theme.withAlpha(colors.primary, 0.3),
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
    backgroundColor: theme.withAlpha(colors.surfaceContainerHigh, 0.82),
    borderRadius: 18,
    borderTopLeftRadius: 4,
    borderWidth: 1,
    borderColor: theme.withAlpha(colors.outlineVariant, 0.3),
    paddingHorizontal: 15,
    paddingVertical: 11,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  assistantTime: {
    ...typography.labelSm,
    color: colors.outline,
    fontSize: 10,
    marginTop: 5,
    alignSelf: 'flex-start',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 3,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.withAlpha(colors.surfaceContainerHighest, 0.75),
    borderWidth: 1,
    borderColor: theme.withAlpha(colors.outlineVariant, 0.5),
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: borderRadius.full,
  },
  actionPillPressed: {
    backgroundColor: colors.surfaceContainerHighest,
    borderColor: colors.primary,
    transform: [{ scale: 0.97 }],
  },
  actionPillText: {
    ...typography.labelSm,
    color: colors.onSurface,
    fontSize: 12,
    fontWeight: '500',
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
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
    fontSize: 12.5,
    fontStyle: 'italic',
    marginLeft: 4,
  },
});

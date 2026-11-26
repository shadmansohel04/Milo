import React, { useMemo } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { borderRadius, spacing, typography, withAlpha, type ThemeColors } from '@/constants/theme';
import { TIMING_FAST } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import { lightHaptic, successHaptic } from '@/utils/haptics';
import PressableScale from '@/components/shared/PressableScale';
import MiloOrb from './MiloOrb';

interface ChatHeaderProps {
  onClearChat: () => void;
  messageCount: number;
}

export default function ChatHeader({ onClearChat, messageCount }: ChatHeaderProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const handleClearPress = () => {
    if (messageCount === 0) return;
    void lightHaptic();
    Alert.alert(
      'New Conversation',
      'Clear the current chat with Milo?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            void successHaptic();
            onClearChat();
          },
        },
      ],
    );
  };

  const isActive = messageCount > 0;

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.xs }]}>
      <View style={styles.content}>
        {isActive ? (
          <Animated.View entering={FadeIn.duration(TIMING_FAST)} style={styles.leftSection}>
            <MiloOrb size={24} state="idle" />
            <Text style={styles.nameText}>Milo</Text>
          </Animated.View>
        ) : (
          <View style={styles.leftSection} />
        )}

        {isActive && (
          <Animated.View entering={FadeIn.duration(TIMING_FAST)}>
            <PressableScale
              accessibilityLabel="Start new chat conversation"
              accessibilityRole="button"
              onPress={handleClearPress}
              hitSlop={8}
              scale={0.95}
              style={styles.newChatButton}
            >
              <Ionicons name="refresh-outline" size={15} color={colors.onSurfaceVariant} />
              <Text style={styles.newChatText}>New</Text>
            </PressableScale>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      backgroundColor: 'transparent',
      paddingHorizontal: spacing.margin,
      paddingBottom: spacing.xs,
      zIndex: 10,
    },
    content: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 44,
    },
    leftSection: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    nameText: {
      ...typography.titleMd,
      color: colors.onSurface,
      fontWeight: '700',
    },
    newChatButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 36,
      paddingHorizontal: 12,
      borderRadius: borderRadius.full,
      backgroundColor: withAlpha(colors.surfaceContainerHigh, 0.85),
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    newChatText: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
    },
  });

import React from 'react';
import { View, Text, StyleSheet, Pressable, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import theme, { colors, spacing, borderRadius, typography } from '@/constants/theme';
import MiloOrb from './MiloOrb';

interface ChatHeaderProps {
  onClearChat: () => void;
  messageCount: number;
}

export default function ChatHeader({ onClearChat, messageCount }: ChatHeaderProps) {
  const insets = useSafeAreaInsets();

  const handleClearPress = () => {
    if (messageCount === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Alert.alert(
      'Start New Conversation',
      'Clear the current chat with Milo?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Start New',
          style: 'destructive',
          onPress: () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            onClearChat();
          },
        },
      ],
    );
  };

  // On an empty chat, the Milo logo is prominently centered on the page,
  // so we keep the top header completely clean to remove redundant icons/titles.
  if (messageCount === 0) {
    return <View style={{ height: insets.top + spacing.xs }} />;
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.xs }]}>
      <View style={styles.content}>
        {/* Clean, un-cluttered header during active chat */}
        <View style={styles.leftSection}>
          <MiloOrb size={28} state="idle" />
          <Text style={styles.nameText}>Milo</Text>
        </View>

        {/* Minimal Glass New Chat Action */}
        <Pressable
          accessibilityLabel="Start new chat conversation"
          accessibilityRole="button"
          onPress={handleClearPress}
          style={({ pressed }) => [styles.newChatButton, pressed && styles.buttonPressed]}
        >
          <Ionicons name="refresh-outline" size={15} color={colors.onSurfaceVariant} />
          <Text style={styles.newChatText}>New</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'transparent',
    paddingHorizontal: spacing.margin,
    paddingBottom: spacing.sm,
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
    gap: spacing.sm + 2,
  },
  nameText: {
    ...typography.headlineSm,
    color: colors.onSurface,
    fontWeight: '700',
    fontSize: 17,
    letterSpacing: -0.2,
  },
  newChatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    backgroundColor: theme.withAlpha(colors.surfaceContainerHigh, 0.8),
    borderWidth: 1,
    borderColor: theme.withAlpha(colors.outlineVariant, 0.4),
  },
  newChatText: {
    ...typography.labelSm,
    color: colors.onSurfaceVariant,
    fontWeight: '600',
  },
  buttonPressed: {
    backgroundColor: colors.surfaceContainerHighest,
    transform: [{ scale: 0.96 }],
  },
});

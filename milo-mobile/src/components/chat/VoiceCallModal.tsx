import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  SafeAreaView,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import theme, { colors, typography, spacing } from '@/constants/theme';
import { useVoiceCall } from './voice/useVoiceCall';
import VoiceOrb from './voice/VoiceOrb';

interface VoiceCallModalProps {
  visible: boolean;
  onClose: () => void;
  mode?: 'nomodal' | 'realtime';
}

export default function VoiceCallModal({
  visible,
  onClose,
  mode = 'nomodal',
}: VoiceCallModalProps) {
  const {
    voiceState,
    isUserSpeaking,
    hasSpoken,
    latestTranscript,
    partialText,
    speakingIntensity,
    handleOrbPress,
    handleInterrupt,
    handleHangup,
    sendPrompt,
  } = useVoiceCall({ visible, onClose, mode });

  const getStatusText = () => {
    switch (voiceState) {
      case 'connecting':
        return 'Connecting to Milo...';
      case 'thinking':
        return 'Milo is thinking...';
      case 'speaking':
        return 'Milo is speaking...';
      case 'listening':
        if (isUserSpeaking) {
          return 'Hearing you... (pause to send)';
        }
        if (hasSpoken) {
          return 'Processing your speech...';
        }
        return 'Listening... (speak naturally)';
      case 'error':
        return 'Connection issue';
      default:
        return 'Voice Active';
    }
  };

  const currentDisplayCaption =
    partialText || (latestTranscript ? `"${latestTranscript.text}"` : '');

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={handleHangup}>
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.liveIndicator}>
              <View style={[styles.dot, voiceState === 'error' && styles.errorDot]} />
              <Text style={styles.headerTitle}>Milo Voice</Text>
            </View>
            <Pressable onPress={handleHangup} style={styles.closeBtn} hitSlop={12}>
              <MaterialIcons name="close" size={24} color={colors.onSurfaceVariant} />
            </Pressable>
          </View>

          {/* Center Orb Section */}
          <View style={styles.orbCenterContainer}>
            <VoiceOrb
              voiceState={voiceState}
              isUserSpeaking={isUserSpeaking}
              speakingIntensity={speakingIntensity}
              onPress={handleOrbPress}
            />

            {/* Status Label */}
            <Text style={styles.statusLabel}>{getStatusText()}</Text>

            {/* Action pill: Tap to interrupt while Milo speaks, or status while listening */}
            {voiceState === 'speaking' && (
              <Pressable onPress={handleInterrupt} style={styles.actionPill}>
                <MaterialIcons name="stop" size={18} color="#FFFFFF" />
                <Text style={styles.actionPillText}>Tap to interrupt</Text>
              </Pressable>
            )}

            {voiceState === 'listening' && (
              <Pressable onPress={handleOrbPress} style={[styles.actionPill, styles.listeningPill]}>
                <MaterialIcons
                  name={isUserSpeaking ? 'mic' : 'mic-none'}
                  size={18}
                  color="#FFFFFF"
                />
                <Text style={styles.actionPillText}>
                  {isUserSpeaking ? 'Hearing you... pause to send' : 'Speak naturally'}
                </Text>
              </Pressable>
            )}
          </View>

          {/* Quick Prompt Chips */}
          {voiceState === 'listening' && (
            <View style={styles.chipsRow}>
              <Pressable
                onPress={() => sendPrompt('What is my current net worth?')}
                style={styles.chip}
              >
                <Text style={styles.chipText}>"What is my net worth?"</Text>
              </Pressable>
              <Pressable
                onPress={() => sendPrompt('Show me my budgets')}
                style={styles.chip}
              >
                <Text style={styles.chipText}>"Show my budgets"</Text>
              </Pressable>
            </View>
          )}

          {/* Transcript / Caption Area */}
          <View style={styles.captionContainer}>
            {currentDisplayCaption ? (
              <Text style={styles.captionText} numberOfLines={4}>
                {currentDisplayCaption}
              </Text>
            ) : (
              <Text style={styles.captionPlaceholder}>
                Speak naturally. Ask about your budgets, net worth, or spending.
              </Text>
            )}
          </View>

          {/* Bottom Actions */}
          <View style={styles.bottomBar}>
            <Pressable onPress={handleHangup} style={styles.hangupButton} hitSlop={12}>
              <MaterialIcons name="call-end" size={32} color="#FFFFFF" />
            </Pressable>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 12, 11, 0.96)',
  },
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.md,
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  errorDot: {
    backgroundColor: colors.error,
  },
  headerTitle: {
    ...typography.titleMedium,
    color: colors.onSurface,
    fontWeight: '600',
  },
  closeBtn: {
    padding: spacing.xs,
  },
  orbCenterContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 'auto',
  },
  statusLabel: {
    ...typography.headlineSmall,
    color: colors.onSurface,
    marginTop: spacing.xl,
    fontWeight: '500',
    textAlign: 'center',
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: theme.withAlpha(colors.outlineVariant, 0.35),
    borderRadius: 20,
  },
  listeningPill: {
    backgroundColor: theme.withAlpha(colors.primary, 0.25),
    borderWidth: 1,
    borderColor: colors.primary,
  },
  actionPillText: {
    ...typography.labelLarge,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  chipsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    marginVertical: spacing.sm,
  },
  chip: {
    backgroundColor: theme.withAlpha(colors.outlineVariant, 0.3),
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 16,
  },
  chipText: {
    ...typography.labelSmall,
    color: colors.primary,
  },
  captionContainer: {
    minHeight: 70,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    marginBottom: spacing.lg,
  },
  captionText: {
    ...typography.bodyLarge,
    color: colors.onSurface,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  captionPlaceholder: {
    ...typography.bodyMedium,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    opacity: 0.7,
  },
  bottomBar: {
    alignItems: 'center',
    paddingBottom: spacing.xl,
  },
  hangupButton: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#E53935',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#E53935',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 8,
  },
});

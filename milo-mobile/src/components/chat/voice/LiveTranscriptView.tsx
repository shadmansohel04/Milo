import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { borderRadius, spacing } from '@/constants/theme';
import { TIMING_FAST, TIMING_NORMAL } from '@/constants/motion';
import PressableScale from '@/components/shared/PressableScale';
import type { VoiceState, VoiceTranscript } from '@/services/voice-api';

interface LiveTranscriptViewProps {
  voiceState: VoiceState;
  latestTranscript: VoiceTranscript | null;
  partialText: string;
  isUserSpeaking: boolean;
  isListeningReady?: boolean;
  onSendPrompt?: (prompt: string) => void;
}

export default function LiveTranscriptView({
  voiceState,
  latestTranscript,
  partialText,
  isUserSpeaking,
  isListeningReady = true,
  onSendPrompt,
}: LiveTranscriptViewProps) {
  let speakerBadge: string | null = null;
  let displayText: string | null = null;
  const isThinking = voiceState === 'thinking';

  if (isUserSpeaking || (partialText && voiceState === 'listening')) {
    speakerBadge = 'You';
    displayText = partialText || '…';
  } else if (voiceState === 'speaking' && latestTranscript?.speaker === 'milo') {
    speakerBadge = 'Milo';
    displayText = latestTranscript.text;
  } else if (latestTranscript) {
    speakerBadge = latestTranscript.speaker === 'user' ? 'You' : 'Milo';
    displayText = latestTranscript.text;
  }

  const placeholderLabel =
    voiceState === 'connecting'
      ? 'Connecting…'
      : voiceState === 'listening' && !isListeningReady
        ? 'Starting mic…'
        : 'Listening…';

  return (
    <View style={styles.container}>
      {voiceState === 'listening' && !displayText && (
        <Animated.View
          entering={FadeIn.duration(TIMING_NORMAL)}
          exiting={FadeOut.duration(TIMING_FAST)}
          style={styles.promptChipsRow}
        >
          <PressableScale
            onPress={() => onSendPrompt?.('What is my net worth?')}
            haptic="light"
            scale={0.96}
            style={styles.chip}
          >
            <Text style={styles.chipText}>Net worth</Text>
          </PressableScale>
          <PressableScale
            onPress={() => onSendPrompt?.('Show me my recent spending')}
            haptic="light"
            scale={0.96}
            style={styles.chip}
          >
            <Text style={styles.chipText}>Recent spending</Text>
          </PressableScale>
        </Animated.View>
      )}

      <View style={styles.captionSurface}>
        {isThinking ? (
          <Animated.View entering={FadeIn.duration(TIMING_FAST)} style={styles.thinkingContainer}>
            <View style={styles.thinkingDot} />
            <Text style={styles.thinkingText}>Thinking…</Text>
          </Animated.View>
        ) : displayText ? (
          <Animated.View entering={FadeIn.duration(TIMING_FAST)} style={styles.transcriptContainer}>
            {speakerBadge && (
              <View
                style={[
                  styles.speakerBadge,
                  speakerBadge === 'You' ? styles.userBadge : styles.miloBadge,
                ]}
              >
                <Text
                  style={[
                    styles.speakerBadgeText,
                    speakerBadge === 'You' ? styles.userBadgeText : styles.miloBadgeText,
                  ]}
                >
                  {speakerBadge}
                </Text>
              </View>
            )}
            <Text style={styles.transcriptText} numberOfLines={4}>
              {displayText}
            </Text>
          </Animated.View>
        ) : (
          <Text style={styles.placeholderText}>{placeholderLabel}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    minHeight: 108,
    justifyContent: 'flex-end',
    marginBottom: spacing.smMd,
  },
  promptChipsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  chip: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: spacing.md,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: borderRadius.full,
  },
  chipText: {
    color: '#6ffbbe',
    fontSize: 13,
    fontWeight: '600',
  },
  captionSurface: {
    width: '100%',
    minHeight: 64,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.smMd,
    backgroundColor: 'rgba(13, 17, 21, 0.56)',
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  thinkingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  thinkingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#5eead4',
  },
  thinkingText: {
    color: '#ccfbf1',
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  transcriptContainer: {
    alignItems: 'center',
    gap: 6,
  },
  speakerBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  userBadge: {
    backgroundColor: 'rgba(78, 222, 163, 0.18)',
  },
  miloBadge: {
    backgroundColor: 'rgba(94, 234, 212, 0.18)',
  },
  speakerBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  userBadgeText: {
    color: '#4edea3',
  },
  miloBadgeText: {
    color: '#5eead4',
  },
  transcriptText: {
    color: '#f8fafc',
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    fontWeight: '400',
  },
  placeholderText: {
    color: '#94a3b8',
    fontSize: 14,
    textAlign: 'center',
    fontWeight: '400',
  },
});

import React from 'react';
import { StyleSheet, View, Text, Pressable } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import type { VoiceState, VoiceTranscript } from '@/services/voice-api';

interface LiveTranscriptViewProps {
  voiceState: VoiceState;
  latestTranscript: VoiceTranscript | null;
  partialText: string;
  isUserSpeaking: boolean;
  onSendPrompt?: (prompt: string) => void;
}

export default function LiveTranscriptView({
  voiceState,
  latestTranscript,
  partialText,
  isUserSpeaking,
  onSendPrompt,
}: LiveTranscriptViewProps) {
  // Determine what text to display
  let speakerBadge: string | null = null;
  let displayText: string | null = null;
  let isThinking = voiceState === 'thinking';

  if (isUserSpeaking || (partialText && voiceState === 'listening')) {
    speakerBadge = 'You';
    displayText = partialText || '...';
  } else if (voiceState === 'speaking' && latestTranscript?.speaker === 'milo') {
    speakerBadge = 'Milo';
    displayText = latestTranscript.text;
  } else if (latestTranscript) {
    speakerBadge = latestTranscript.speaker === 'user' ? 'You' : 'Milo';
    displayText = latestTranscript.text;
  }

  return (
    <View style={styles.container}>
      {/* Quick Prompt Chips (only shown when waiting for initial speech) */}
      {voiceState === 'listening' && !displayText && (
        <Animated.View entering={FadeIn.duration(300)} exiting={FadeOut.duration(200)} style={styles.promptChipsRow}>
          <Pressable
            onPress={() => onSendPrompt?.('What is my net worth?')}
            style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
          >
            <Text style={styles.chipText}>"What is my net worth?"</Text>
          </Pressable>
          <Pressable
            onPress={() => onSendPrompt?.('Show me my recent spending')}
            style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
          >
            <Text style={styles.chipText}>"Recent spending"</Text>
          </Pressable>
        </Animated.View>
      )}

      {/* Dynamic Subtitle Surface */}
      <View style={styles.captionSurface}>
        {isThinking ? (
          <Animated.View entering={FadeIn.duration(200)} style={styles.thinkingContainer}>
            <View style={styles.thinkingDot} />
            <Text style={styles.thinkingText}>Milo is thinking...</Text>
          </Animated.View>
        ) : displayText ? (
          <Animated.View entering={FadeIn.duration(200)} style={styles.transcriptContainer}>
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
          <Text style={styles.placeholderText}>
            Speak naturally. Milo is listening...
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingHorizontal: 24,
    alignItems: 'center',
    minHeight: 110,
    justifyContent: 'flex-end',
    marginBottom: 12,
  },
  promptChipsRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginBottom: 14,
  },
  chip: {
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
  },
  chipPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  chipText: {
    color: '#34d399',
    fontSize: 13,
    fontWeight: '500',
  },
  captionSurface: {
    width: '100%',
    minHeight: 64,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 'rgba(15, 20, 26, 0.45)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  thinkingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  thinkingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#818cf8',
  },
  thinkingText: {
    color: '#c7d2fe',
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
    borderRadius: 10,
  },
  userBadge: {
    backgroundColor: 'rgba(52, 211, 153, 0.2)',
  },
  miloBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
  },
  speakerBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  userBadgeText: {
    color: '#34d399',
  },
  miloBadgeText: {
    color: '#38bdf8',
  },
  transcriptText: {
    color: '#f8fafc',
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    fontWeight: '400',
  },
  placeholderText: {
    color: '#64748b',
    fontSize: 14,
    textAlign: 'center',
    fontWeight: '400',
  },
});

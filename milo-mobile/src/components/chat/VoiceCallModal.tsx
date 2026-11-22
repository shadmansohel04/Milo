import React, { useEffect, useState, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  SafeAreaView,
  Dimensions,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  withSpring,
  Easing,
} from 'react-native-reanimated';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import theme, { colors, typography, spacing } from '@/constants/theme';
import { VoiceSession, type VoiceState, type VoiceTranscript } from '@/services/voice-api';
import {
  isNativeAudioAvailable,
  requestRecordingPermissions,
  configureAudioMode,
  createPlayer,
  createRecorder,
} from '@/services/voice-audio';

interface VoiceCallModalProps {
  visible: boolean;
  onClose: () => void;
  mode?: 'nomodal' | 'realtime';
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const ORB_SIZE = Math.min(SCREEN_WIDTH * 0.45, 180);

export default function VoiceCallModal({ visible, onClose, mode = 'nomodal' }: VoiceCallModalProps) {
  const [voiceState, setVoiceState] = useState<VoiceState>('connecting');
  const [latestTranscript, setLatestTranscript] = useState<VoiceTranscript | null>(null);
  const [partialText, setPartialText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const nativeAvailable = isNativeAudioAvailable();

  const sessionRef = useRef<VoiceSession | null>(null);
  const playerRef = useRef<any>(null);
  const recorderRef = useRef<any>(null);

  // Animation values for the Orb
  const orbScale = useSharedValue(1);
  const orbGlow = useSharedValue(0.6);
  const rippleScale = useSharedValue(1);
  const rippleOpacity = useSharedValue(0);

  const startRecording = async () => {
    try {
      if (!isNativeAudioAvailable()) {
        setVoiceState('listening');
        return;
      }
      if (recorderRef.current?.isRecording) return;
      const permGranted = await requestRecordingPermissions();
      if (!permGranted) {
        console.warn('[VoiceModal] Recording permission not granted');
        return;
      }

      await configureAudioMode(true);
      if (!recorderRef.current) {
        recorderRef.current = createRecorder();
      }
      const recorder = recorderRef.current;
      if (recorder) {
        await recorder.prepareToRecordAsync();
        recorder.record();
        setIsRecording(true);
      }
      setVoiceState('listening');
    } catch (err) {
      console.warn('[VoiceModal] Error starting audio recording:', err);
      setVoiceState('listening');
    }
  };

  const stopAndSendRecording = async () => {
    try {
      const recorder = recorderRef.current;
      if (!recorder || !recorder.isRecording) return;

      setIsRecording(false);
      setVoiceState('thinking');

      await recorder.stop();
      const uri = recorder.uri;

      if (uri && sessionRef.current) {
        const response = await fetch(uri);
        const blob = await response.blob();
        const reader = new FileReader();
        reader.onloadend = () => {
          const res = reader.result as string;
          if (res) {
            const base64Data = res.includes(',') ? res.split(',')[1] : res;
            if (base64Data && sessionRef.current) {
              sessionRef.current.sendAudioBase64(base64Data);
            }
          }
        };
        reader.readAsDataURL(blob);
      }
    } catch (err) {
      console.warn('[VoiceModal] Error stopping audio recording:', err);
      setVoiceState('listening');
    }
  };

  const playAudio = async (url: string) => {
    try {
      if (recorderRef.current?.isRecording) {
        await recorderRef.current.stop().catch(() => {});
        setIsRecording(false);
      }
      if (playerRef.current) {
        playerRef.current.pause?.();
        playerRef.current.remove?.();
        playerRef.current = null;
      }

      await configureAudioMode(false);
      const player = createPlayer(url);
      setVoiceState('speaking');

      if (player) {
        playerRef.current = player;
        player.addListener('playbackStatusUpdate', (status: any) => {
          if (status.didJustFinish) {
            player.remove?.();
            playerRef.current = null;
            // After Milo finishes speaking, automatically start listening
            startRecording();
          }
        });
        player.play();
      } else {
        // Native audio player not linked in this binary; allow reading transcript
        setTimeout(() => {
          setVoiceState('listening');
        }, 3000);
      }
    } catch (err) {
      console.warn('[VoiceModal] Failed to play audio:', err);
      setVoiceState('listening');
      startRecording();
    }
  };

  useEffect(() => {
    if (!visible) {
      if (playerRef.current) {
        playerRef.current.pause?.();
        playerRef.current.remove?.();
        playerRef.current = null;
      }
      if (recorderRef.current?.isRecording) {
        recorderRef.current.stop().catch(() => {});
        setIsRecording(false);
      }
      sessionRef.current?.stop();
      sessionRef.current = null;
      setVoiceState('idle');
      setLatestTranscript(null);
      setPartialText('');
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    const session = new VoiceSession({
      onStateChange: (state) => {
        setVoiceState(state);
      },
      onTranscript: (t) => {
        setLatestTranscript(t);
        setPartialText('');
      },
      onPartialTranscript: (text) => {
        setPartialText(text);
      },
      onAudioResponse: (audio) => {
        playAudio(audio.audioUrl);
      },
      onError: (err) => {
        console.warn('[VoiceModal] error:', err);
      },
    });

    sessionRef.current = session;
    session.start(mode);

    return () => {
      if (playerRef.current) {
        playerRef.current.pause?.();
        playerRef.current.remove?.();
        playerRef.current = null;
      }
      if (recorderRef.current?.isRecording) {
        recorderRef.current.stop().catch(() => {});
        setIsRecording(false);
      }
      session.stop();
      sessionRef.current = null;
    };
  }, [visible, mode]);

  // Orb animations depending on voice state
  useEffect(() => {
    if (voiceState === 'speaking') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.18, { duration: 400, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.92, { duration: 400, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      orbGlow.value = withTiming(0.9, { duration: 300 });
      rippleScale.value = withRepeat(
        withTiming(1.6, { duration: 1000, easing: Easing.out(Easing.ease) }),
        -1,
        false,
      );
      rippleOpacity.value = withRepeat(
        withSequence(withTiming(0.4, { duration: 200 }), withTiming(0, { duration: 800 })),
        -1,
        false,
      );
    } else if (voiceState === 'listening') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.06, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.96, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        true,
      );
      orbGlow.value = withTiming(0.65, { duration: 500 });
      rippleOpacity.value = withTiming(0, { duration: 300 });
    } else if (voiceState === 'thinking') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.1, { duration: 700, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.9, { duration: 700, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        true,
      );
      orbGlow.value = withTiming(0.8, { duration: 400 });
    } else {
      orbScale.value = withTiming(1, { duration: 400 });
      orbGlow.value = withTiming(0.4, { duration: 400 });
      rippleOpacity.value = withTiming(0, { duration: 300 });
    }
  }, [voiceState, orbScale, orbGlow, rippleScale, rippleOpacity]);

  const animatedOrbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: orbScale.value }],
    opacity: orbGlow.value,
  }));

  const animatedRippleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: rippleScale.value }],
    opacity: rippleOpacity.value,
  }));

  const handleHangup = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    if (playerRef.current) {
      playerRef.current.pause?.();
      playerRef.current.remove?.();
      playerRef.current = null;
    }
    if (recorderRef.current?.isRecording) {
      recorderRef.current.stop().catch(() => {});
      setIsRecording(false);
    }
    sessionRef.current?.stop();
    onClose();
  };

  const handleInterrupt = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (playerRef.current) {
      playerRef.current.pause?.();
      playerRef.current.remove?.();
      playerRef.current = null;
    }
    sessionRef.current?.interrupt();
    startRecording();
  };

  const handleOrbPress = () => {
    if (voiceState === 'speaking') {
      handleInterrupt();
    } else if (voiceState === 'listening') {
      if (isRecording) {
        stopAndSendRecording();
      } else {
        startRecording();
      }
    }
  };

  const getStatusText = () => {
    switch (voiceState) {
      case 'connecting':
        return 'Connecting to Milo...';
      case 'listening':
        return isRecording ? 'Listening... Tap orb when done' : 'Tap orb to speak';
      case 'thinking':
        return 'Milo is thinking...';
      case 'speaking':
        return 'Milo is speaking';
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
            <Pressable onPress={handleHangup} style={styles.closeBtn}>
              <MaterialIcons name="close" size={24} color={colors.onSurfaceVariant} />
            </Pressable>
          </View>

          {/* Center Orb Section */}
          <View style={styles.orbCenterContainer}>
            {/* Ripple Wave */}
            <Animated.View style={[styles.rippleRing, animatedRippleStyle]} />

            {/* Glowing Center Orb */}
            <Pressable
              onPress={handleOrbPress}
              accessibilityLabel="Tap to speak or interrupt Milo"
              accessibilityRole="button"
            >
              <Animated.View style={[styles.orb, animatedOrbStyle]}>
                <MaterialIcons
                  name={
                    voiceState === 'thinking'
                      ? 'auto-awesome'
                      : voiceState === 'listening'
                      ? 'mic'
                      : 'graphic-eq'
                  }
                  size={52}
                  color="#FFFFFF"
                />
              </Animated.View>
            </Pressable>

            {/* Status Label */}
            <Text style={styles.statusLabel}>{getStatusText()}</Text>

            {voiceState === 'speaking' && (
              <Pressable onPress={handleInterrupt} style={styles.interruptPill}>
                <MaterialIcons name="stop" size={16} color={colors.onSurfaceVariant} />
                <Text style={styles.interruptText}>Tap to interrupt</Text>
              </Pressable>
            )}

            {voiceState === 'listening' && isRecording && (
              <Pressable onPress={stopAndSendRecording} style={styles.doneSpeakingPill}>
                <MaterialIcons name="arrow-upward" size={16} color="#FFFFFF" />
                <Text style={styles.doneSpeakingText}>Tap when done</Text>
              </Pressable>
            )}

            {!nativeAvailable && (
              <View style={styles.noticeContainer}>
                <Text style={styles.noticeText}>
                  Rebuild dev client to enable phone speaker/mic: npx expo run:android / run:ios
                </Text>
              </View>
            )}
          </View>

          {/* Sample Prompts when waiting for input */}
          {voiceState === 'listening' && (
            <View style={styles.chipsRow}>
              <Pressable
                onPress={() => sessionRef.current?.sendTextPrompt('What is my current net worth?')}
                style={styles.chip}
              >
                <Text style={styles.chipText}>"What is my net worth?"</Text>
              </Pressable>
              <Pressable
                onPress={() => sessionRef.current?.sendTextPrompt('Show me my budgets')}
                style={styles.chip}
              >
                <Text style={styles.chipText}>"Show my budgets"</Text>
              </Pressable>
            </View>
          )}

          {/* Transcript / Caption Area */}
          <View style={styles.captionContainer}>
            {currentDisplayCaption ? (
              <Text style={styles.captionText} numberOfLines={3}>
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
            <Pressable onPress={handleHangup} style={styles.hangupButton}>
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
  rippleRing: {
    position: 'absolute',
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: ORB_SIZE / 2,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  orb: {
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: ORB_SIZE / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 28,
    elevation: 12,
  },
  statusLabel: {
    ...typography.headlineSmall,
    color: colors.onSurface,
    marginTop: spacing.xl,
    fontWeight: '500',
  },
  interruptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: theme.withAlpha(colors.outlineVariant, 0.3),
    borderRadius: 16,
  },
  interruptText: {
    ...typography.labelMedium,
    color: colors.onSurfaceVariant,
  },
  doneSpeakingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: 16,
  },
  doneSpeakingText: {
    ...typography.labelMedium,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  noticeContainer: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: 'rgba(255, 179, 0, 0.15)',
    borderRadius: 12,
    maxWidth: '85%',
  },
  noticeText: {
    ...typography.labelSmall,
    color: '#FFB300',
    textAlign: 'center',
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

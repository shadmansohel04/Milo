import React, { useEffect, useState, useRef, useCallback } from 'react';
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
  Easing,
} from 'react-native-reanimated';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { requireNativeModule, Platform } from 'expo-modules-core';
import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioPlayer,
} from 'expo-audio';
import theme, { colors, typography, spacing } from '@/constants/theme';
import { VoiceSession, type VoiceState, type VoiceTranscript } from '@/services/voice-api';
import { VoiceVadController } from '@/services/voice-vad';

interface VoiceCallModalProps {
  visible: boolean;
  onClose: () => void;
  mode?: 'nomodal' | 'realtime';
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const ORB_SIZE = Math.min(SCREEN_WIDTH * 0.45, 180);

const LOG_PREFIX = '[VoiceModal]';

/**
 * Creates a fresh native AudioRecorder instance for each utterance.
 * Native recorders finalize on stop() and cannot be re-used.
 */
function createFreshRecorder() {
  try {
    const AudioModule = requireNativeModule('ExpoAudio');
    const options = {
      ...RecordingPresets.HIGH_QUALITY,
      isMeteringEnabled: true,
    };
    const commonOptions = {
      extension: options.extension,
      sampleRate: options.sampleRate,
      numberOfChannels: options.numberOfChannels,
      bitRate: options.bitRate,
      isMeteringEnabled: true,
    };
    const platformOptions =
      Platform.OS === 'ios'
        ? { ...commonOptions, ...options.ios }
        : { ...commonOptions, ...options.android };

    return new AudioModule.AudioRecorder(platformOptions);
  } catch (e) {
    console.warn(LOG_PREFIX, 'Failed to create AudioRecorder:', e);
    return null;
  }
}

export default function VoiceCallModal({ visible, onClose, mode = 'nomodal' }: VoiceCallModalProps) {
  const [voiceState, setVoiceState] = useState<VoiceState>('connecting');
  const [latestTranscript, setLatestTranscript] = useState<VoiceTranscript | null>(null);
  const [partialText, setPartialText] = useState('');
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);

  const sessionRef = useRef<VoiceSession | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  const activeRecorderRef = useRef<any>(null);

  // Pure VAD Controller for automatic turn-taking (speech onset & silence auto-send)
  const vadRef = useRef(new VoiceVadController());

  // Mutable state refs to avoid stale closures in effects and intervals
  const stateRef = useRef<VoiceState>('connecting');
  const isStartingRecorderRef = useRef(false);
  const isSendingRef = useRef(false);

  const updateState = useCallback((newState: VoiceState) => {
    stateRef.current = newState;
    setVoiceState(newState);
    console.log(LOG_PREFIX, 'State →', newState);
  }, []);

  // Animation values for the Orb
  const orbScale = useSharedValue(1);
  const orbGlow = useSharedValue(0.6);
  const rippleScale = useSharedValue(1);
  const rippleOpacity = useSharedValue(0);

  // ─── startRecording ───────────────────────────────────────────────
  const startRecording = useCallback(async () => {
    if (isStartingRecorderRef.current) return;
    isStartingRecorderRef.current = true;

    try {
      // 1. Release previous recorder if active
      if (activeRecorderRef.current) {
        try {
          if (activeRecorderRef.current.isRecording) {
            await activeRecorderRef.current.stop();
          }
        } catch {}
        activeRecorderRef.current = null;
      }

      // 2. Request permission if needed
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        console.warn(LOG_PREFIX, 'Recording permission not granted');
        updateState('listening');
        return;
      }

      // 3. Configure audio session for recording & speaker playback
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldRouteThroughEarpiece: false,
      });

      // 4. Reset speech tracking
      vadRef.current.reset();
      setIsUserSpeaking(false);

      // 5. Instantiate fresh recorder for this utterance
      const recorder = createFreshRecorder();
      if (!recorder) {
        updateState('listening');
        return;
      }

      activeRecorderRef.current = recorder;
      await recorder.prepareToRecordAsync();
      recorder.record();

      updateState('listening');
      console.log(LOG_PREFIX, 'Recorder active and listening for speech.');
    } catch (err) {
      console.warn(LOG_PREFIX, 'Error starting audio recording:', err);
      updateState('listening');
    } finally {
      isStartingRecorderRef.current = false;
    }
  }, [updateState]);

  // ─── stopAndSendRecording ─────────────────────────────────────────
  const stopAndSendRecording = useCallback(async () => {
    if (isSendingRef.current) return;
    isSendingRef.current = true;

    try {
      const recorder = activeRecorderRef.current;
      if (!recorder) {
        isSendingRef.current = false;
        return;
      }

      setIsUserSpeaking(false);
      updateState('thinking');

      await recorder.stop();
      const uri = recorder.uri;
      activeRecorderRef.current = null;
      vadRef.current.reset();

      if (uri && sessionRef.current) {
        console.log(LOG_PREFIX, 'Sending speech recording to Milo...');
        const response = await fetch(uri);
        const blob = await response.blob();

        if (blob.size < 500) {
          console.warn(LOG_PREFIX, 'Recording too short/silent. Resuming listening.');
          updateState('listening');
          startRecording();
          isSendingRef.current = false;
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          const res = reader.result as string;
          if (res) {
            const base64Data = res.includes(',') ? res.split(',')[1] : res;
            if (base64Data && sessionRef.current) {
              sessionRef.current.sendAudioBase64(base64Data);
            } else {
              updateState('listening');
              startRecording();
            }
          } else {
            updateState('listening');
            startRecording();
          }
          isSendingRef.current = false;
        };
        reader.onerror = () => {
          updateState('listening');
          startRecording();
          isSendingRef.current = false;
        };
        reader.readAsDataURL(blob);
      } else {
        updateState('listening');
        startRecording();
        isSendingRef.current = false;
      }
    } catch (err) {
      console.warn(LOG_PREFIX, 'Error stopping recording:', err);
      updateState('listening');
      startRecording();
      isSendingRef.current = false;
    }
  }, [updateState, startRecording]);

  // ─── playAudio ────────────────────────────────────────────────────
  const playAudio = useCallback(async (url: string) => {
    try {
      console.log(LOG_PREFIX, 'Milo speaking:', url);

      // Clean up previous recorder before playback (no recording while Milo speaks)
      if (activeRecorderRef.current) {
        try {
          if (activeRecorderRef.current.isRecording) {
            await activeRecorderRef.current.stop();
          }
        } catch {}
        activeRecorderRef.current = null;
      }

      // Clean up previous player
      if (playerRef.current) {
        playerRef.current.pause();
        playerRef.current.remove();
        playerRef.current = null;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldRouteThroughEarpiece: false,
      });

      const player = createAudioPlayer(url);
      playerRef.current = player;
      updateState('speaking');
      vadRef.current.reset();

      // When Milo finishes speaking, automatically start listening for user's turn
      player.addListener('playbackStatusUpdate', (status) => {
        const isFinished =
          status.didJustFinish ||
          (!status.playing &&
            status.currentTime > 0 &&
            status.duration > 0 &&
            status.currentTime >= status.duration - 0.25);

        if (isFinished) {
          console.log(LOG_PREFIX, 'Milo finished speaking. Transitioning to listening.');
          player.remove();
          playerRef.current = null;
          updateState('listening');
          startRecording();
        }
      });

      player.play();
    } catch (err) {
      console.warn(LOG_PREFIX, 'Failed to play audio:', err);
      updateState('listening');
      startRecording();
    }
  }, [updateState, startRecording]);

  // ─── Button-Based Interruption ────────────────────────────────────
  const handleInterrupt = useCallback(() => {
    console.log(LOG_PREFIX, 'Button interrupt triggered — stopping Milo playback.');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (playerRef.current) {
      playerRef.current.pause();
      playerRef.current.remove();
      playerRef.current = null;
    }
    sessionRef.current?.interrupt();
    updateState('listening');
    vadRef.current.reset();
    startRecording();
  }, [updateState, startRecording]);

  const handleOrbPress = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const currentState = stateRef.current;
    if (currentState === 'speaking') {
      // Tap to interrupt Milo
      handleInterrupt();
    } else if (currentState === 'listening') {
      // Manual tap to send if user doesn't want to wait for 800ms silence
      if (vadRef.current.hasSpoken || vadRef.current.isSpeaking) {
        await stopAndSendRecording();
      } else {
        await startRecording();
      }
    }
  }, [handleInterrupt, stopAndSendRecording, startRecording]);

  const handleHangup = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    if (playerRef.current) {
      playerRef.current.pause();
      playerRef.current.remove();
      playerRef.current = null;
    }
    if (activeRecorderRef.current) {
      try {
        if (activeRecorderRef.current.isRecording) {
          activeRecorderRef.current.stop();
        }
      } catch {}
      activeRecorderRef.current = null;
    }
    sessionRef.current?.stop();
    onClose();
  }, [onClose]);

  // ─── Watchdog Interval (100ms) ────────────────────────────────────
  // Tracks user speech and silence during listening, and monitors playback completion
  useEffect(() => {
    if (!visible) return;

    const interval = setInterval(() => {
      const now = Date.now();
      const state = stateRef.current;

      if (state === 'idle' || state === 'connecting' || state === 'error') return;

      // When speaking: monitor player status as a fallback
      if (state === 'speaking' && playerRef.current) {
        try {
          const pStatus = playerRef.current.currentStatus;
          if (
            pStatus &&
            (pStatus.didJustFinish ||
              (!pStatus.playing &&
                pStatus.currentTime > 0 &&
                pStatus.duration > 0 &&
                pStatus.currentTime >= pStatus.duration - 0.2))
          ) {
            console.log(LOG_PREFIX, 'Player finished (poll fallback). Starting listening.');
            playerRef.current.remove();
            playerRef.current = null;
            updateState('listening');
            startRecording();
            return;
          }
        } catch {}
        return;
      }

      // When listening: ensure recorder is active
      if (state === 'listening' && !activeRecorderRef.current && !isStartingRecorderRef.current && !isSendingRef.current) {
        startRecording();
        return;
      }

      // Read microphone metering
      const recorder = activeRecorderRef.current;
      if (!recorder) return;

      let status: any = null;
      try {
        status = recorder.getStatus();
      } catch {
        return;
      }
      if (!status || !status.isRecording) return;

      const metering = typeof status.metering === 'number' ? status.metering : -160;

      // Process VAD: detect speech and silence duration
      const actions = vadRef.current.processTick(now, state, metering);

      if (actions.includes('speech_start')) {
        setIsUserSpeaking(true);
      }

      if (actions.includes('speech_stop')) {
        setIsUserSpeaking(false);
      }

      // When user finishes speaking and pauses, automatically stop and send!
      if (actions.includes('auto_send')) {
        console.log(LOG_PREFIX, 'Silence detected after speech. Auto-sending turn!');
        stopAndSendRecording();
        return;
      }

      if (actions.includes('thinking_timeout')) {
        console.warn(LOG_PREFIX, 'Thinking timeout reached. Returning to listening.');
        updateState('listening');
        startRecording();
        return;
      }

      // Visual feedback: dynamic pulse while user is actively speaking
      if (state === 'listening' && vadRef.current.isSpeaking) {
        const normalized = Math.min(Math.max((metering + 35) / 25, 0), 1);
        orbScale.value = withTiming(1.0 + normalized * 0.35, { duration: 90 });
      }
    }, 100);

    return () => clearInterval(interval);
  }, [visible, updateState, startRecording, stopAndSendRecording, orbScale]);

  // ─── WebSocket session lifecycle ──────────────────────────────────
  useEffect(() => {
    if (!visible) {
      if (playerRef.current) {
        playerRef.current.pause();
        playerRef.current.remove();
        playerRef.current = null;
      }
      if (activeRecorderRef.current) {
        try {
          if (activeRecorderRef.current.isRecording) {
            activeRecorderRef.current.stop();
          }
        } catch {}
        activeRecorderRef.current = null;
      }
      sessionRef.current?.stop();
      sessionRef.current = null;
      updateState('idle');
      setLatestTranscript(null);
      setPartialText('');
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    const session = new VoiceSession({
      onStateChange: (state) => {
        updateState(state);
        if (state === 'listening' && !activeRecorderRef.current && !isStartingRecorderRef.current && !isSendingRef.current) {
          startRecording();
        }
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
        console.warn(LOG_PREFIX, 'WS error:', err);
      },
    });

    sessionRef.current = session;
    session.start(mode);

    return () => {
      if (playerRef.current) {
        playerRef.current.pause();
        playerRef.current.remove();
        playerRef.current = null;
      }
      if (activeRecorderRef.current) {
        try {
          if (activeRecorderRef.current.isRecording) {
            activeRecorderRef.current.stop();
          }
        } catch {}
        activeRecorderRef.current = null;
      }
      session.stop();
      sessionRef.current = null;
    };
  }, [visible, mode, updateState, startRecording, playAudio]);

  // ─── Orb animations ───────────────────────────────────────────────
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
      if (!isUserSpeaking) {
        orbScale.value = withRepeat(
          withSequence(
            withTiming(1.06, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.96, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
          ),
          -1,
          true,
        );
      }
      orbGlow.value = withTiming(0.7, { duration: 300 });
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
      rippleOpacity.value = withTiming(0, { duration: 300 });
    } else {
      orbScale.value = withTiming(1, { duration: 400 });
      orbGlow.value = withTiming(0.4, { duration: 400 });
      rippleOpacity.value = withTiming(0, { duration: 300 });
    }
  }, [voiceState, isUserSpeaking, orbScale, orbGlow, rippleScale, rippleOpacity]);

  const animatedOrbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: orbScale.value }],
    opacity: orbGlow.value,
  }));

  const animatedRippleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: rippleScale.value }],
    opacity: rippleOpacity.value,
  }));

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
        if (vadRef.current.hasSpoken) {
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
            {/* Ripple Wave */}
            <Animated.View pointerEvents="none" style={[styles.rippleRing, animatedRippleStyle]} />

            {/* Glowing Center Orb */}
            <Pressable
              onPress={handleOrbPress}
              hitSlop={20}
              accessibilityLabel="Tap to speak or interrupt Milo"
              accessibilityRole="button"
              style={styles.orbPressable}
            >
              <Animated.View style={[styles.orb, animatedOrbStyle]}>
                <MaterialIcons
                  name={
                    voiceState === 'thinking'
                      ? 'auto-awesome'
                      : voiceState === 'listening'
                      ? isUserSpeaking
                        ? 'mic'
                        : 'graphic-eq'
                      : 'volume-up'
                  }
                  size={54}
                  color="#FFFFFF"
                />
              </Animated.View>
            </Pressable>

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
  rippleRing: {
    position: 'absolute',
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: ORB_SIZE / 2,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  orbPressable: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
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

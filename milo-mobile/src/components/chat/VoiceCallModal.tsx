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
 * expo-audio native recorders can't be re-used after stop().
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

    const recorder = new AudioModule.AudioRecorder(platformOptions);
    console.log(LOG_PREFIX, 'Created fresh AudioRecorder');
    return recorder;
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

  // VAD Controller managing dual-threshold hysteresis, noise floor & barge-in
  const vadRef = useRef(new VoiceVadController());

  // Refs for tracking mutable state without stale closures
  const stateRef = useRef<VoiceState>('connecting');
  const playbackStartTimeRef = useRef(0);
  const isStartingRecorderRef = useRef(false);
  const isSendingRef = useRef(false);

  // Keep stateRef always in sync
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
    if (isStartingRecorderRef.current) {
      console.log(LOG_PREFIX, 'startRecording skipped (already starting)');
      return;
    }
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

      // 3. Configure audio session for simultaneous playback + recording
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldRouteThroughEarpiece: false,
      });

      // 4. Reset VAD speech tracking
      vadRef.current.reset();
      setIsUserSpeaking(false);

      // 5. Instantiate and start fresh recorder
      const recorder = createFreshRecorder();
      if (!recorder) {
        updateState('listening');
        return;
      }

      activeRecorderRef.current = recorder;
      await recorder.prepareToRecordAsync();
      recorder.record();

      if (stateRef.current !== 'speaking') {
        updateState('listening');
      }
      console.log(LOG_PREFIX, 'Recorder started successfully.');
    } catch (err) {
      console.warn(LOG_PREFIX, 'Error starting audio recording:', err);
      if (stateRef.current !== 'speaking') {
        updateState('listening');
      }
    } finally {
      isStartingRecorderRef.current = false;
    }
  }, [updateState]);

  // ─── stopAndSendRecording ─────────────────────────────────────────
  const stopAndSendRecording = useCallback(async () => {
    if (isSendingRef.current) {
      console.log(LOG_PREFIX, 'stopAndSendRecording skipped (already sending)');
      return;
    }
    isSendingRef.current = true;

    try {
      const recorder = activeRecorderRef.current;
      if (!recorder) {
        console.warn(LOG_PREFIX, 'stopAndSendRecording: no active recorder');
        isSendingRef.current = false;
        return;
      }

      setIsUserSpeaking(false);
      updateState('thinking');

      console.log(LOG_PREFIX, 'Stopping recorder to finalize file...');
      await recorder.stop();
      const uri = recorder.uri;
      activeRecorderRef.current = null;
      console.log(LOG_PREFIX, 'Recorder stopped. URI:', uri);

      // Reset VAD state for next turn
      vadRef.current.reset();

      if (uri && sessionRef.current) {
        console.log(LOG_PREFIX, 'Reading audio file for base64 transmission...');
        const response = await fetch(uri);
        const blob = await response.blob();
        console.log(LOG_PREFIX, 'Audio blob size:', blob.size, 'bytes');

        if (blob.size < 500) {
          console.warn(LOG_PREFIX, 'Audio file too small, likely silence. Skipping send.');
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
              console.log(LOG_PREFIX, 'Sending audio base64 (',
                Math.round(base64Data.length / 1024), 'KB) to Milo server...');
              sessionRef.current.sendAudioBase64(base64Data);
            } else {
              console.warn(LOG_PREFIX, 'No base64 data or session lost');
              updateState('listening');
              startRecording();
            }
          } else {
            console.warn(LOG_PREFIX, 'FileReader produced no result');
            updateState('listening');
            startRecording();
          }
          isSendingRef.current = false;
        };
        reader.onerror = () => {
          console.warn(LOG_PREFIX, 'FileReader error:', reader.error);
          updateState('listening');
          startRecording();
          isSendingRef.current = false;
        };
        reader.readAsDataURL(blob);
      } else {
        console.warn(LOG_PREFIX, 'No URI or no session for sending');
        updateState('listening');
        startRecording();
        isSendingRef.current = false;
      }
    } catch (err) {
      console.warn(LOG_PREFIX, 'Error in stopAndSendRecording:', err);
      updateState('listening');
      startRecording();
      isSendingRef.current = false;
    }
  }, [updateState, startRecording]);

  // ─── playAudio ────────────────────────────────────────────────────
  const playAudio = useCallback(async (url: string) => {
    try {
      console.log(LOG_PREFIX, 'playAudio called with URL:', url);

      // 1. Clean up old recorder
      if (activeRecorderRef.current) {
        try {
          if (activeRecorderRef.current.isRecording) {
            await activeRecorderRef.current.stop();
          }
        } catch {}
        activeRecorderRef.current = null;
      }

      // 2. Clean up old player
      if (playerRef.current) {
        playerRef.current.pause();
        playerRef.current.remove();
        playerRef.current = null;
      }

      // 3. Configure audio session
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldRouteThroughEarpiece: false,
      });

      // 4. Create player and start playback
      playbackStartTimeRef.current = Date.now();
      const player = createAudioPlayer(url);
      playerRef.current = player;
      updateState('speaking');
      vadRef.current.reset();

      player.addListener('playbackStatusUpdate', (status) => {
        const isFinished =
          status.didJustFinish ||
          (!status.playing &&
            status.currentTime > 0 &&
            status.duration > 0 &&
            status.currentTime >= status.duration - 0.25);

        if (isFinished) {
          console.log(LOG_PREFIX, 'Player finished. Starting recorder for user turn.');
          player.remove();
          playerRef.current = null;
          updateState('listening');
          startRecording();
        }
      });

      player.play();
      console.log(LOG_PREFIX, 'Player playing Milo speech');

      // 5. Start fresh recorder in parallel for barge-in detection during playback
      setTimeout(async () => {
        try {
          if (stateRef.current !== 'speaking') return;
          const recorder = createFreshRecorder();
          if (recorder) {
            activeRecorderRef.current = recorder;
            await recorder.prepareToRecordAsync();
            recorder.record();
            console.log(LOG_PREFIX, 'Barge-in recorder running during playback');
          }
        } catch (e) {
          console.warn(LOG_PREFIX, 'Failed to start barge-in recorder:', e);
        }
      }, 150);
    } catch (err) {
      console.warn(LOG_PREFIX, 'Failed to play audio:', err);
      updateState('listening');
      startRecording();
    }
  }, [updateState, startRecording]);

  // ─── handleInterrupt (Barge-in) ──────────────────────────────────
  const handleInterrupt = useCallback(() => {
    console.log(LOG_PREFIX, 'handleInterrupt called — cutting off Milo playback');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (playerRef.current) {
      playerRef.current.pause();
      playerRef.current.remove();
      playerRef.current = null;
    }
    sessionRef.current?.interrupt();
    updateState('listening');

    // Reset VAD state so user's new question is tracked freshly
    vadRef.current.reset();
    setIsUserSpeaking(true);

    // Start a clean recorder immediately for the user's interrupted query
    startRecording();
  }, [updateState, startRecording]);

  const handleOrbPress = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const currentState = stateRef.current;
    console.log(LOG_PREFIX, 'Orb pressed in state:', currentState);
    if (currentState === 'speaking') {
      handleInterrupt();
    } else if (currentState === 'listening') {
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

  // ─── HIGH-FREQUENCY METERING & VAD WATCHDOG (100ms) ───────────────
  useEffect(() => {
    if (!visible) return;

    let tickCount = 0;

    const interval = setInterval(() => {
      const now = Date.now();
      const state = stateRef.current;
      tickCount++;

      // Periodic diagnostic logging every 5s
      if (tickCount % 50 === 0) {
        const rec = activeRecorderRef.current;
        let recStatus = 'null';
        if (rec) {
          try {
            const s = rec.getStatus();
            recStatus = `isRec=${s?.isRecording}, dB=${s?.metering?.toFixed(1) ?? 'N/A'}`;
          } catch {
            recStatus = 'getStatus() threw';
          }
        }
        console.log(LOG_PREFIX, `[DIAG ${tickCount}] state=${state}, rec=${recStatus}, floor=${vadRef.current.ambientNoiseFloor.toFixed(1)}, isSending=${isSendingRef.current}`);
      }

      if (state === 'idle' || state === 'connecting' || state === 'error') return;

      // Check if Milo player finished playing (backup for event listener)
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
            console.log(LOG_PREFIX, 'Player finished (poll). Starting recorder for user turn.');
            playerRef.current.remove();
            playerRef.current = null;
            updateState('listening');
            startRecording();
            return;
          }
        } catch {}
      }

      // Auto-start recorder if in listening state but none is active
      if (state === 'listening' && !activeRecorderRef.current && !isStartingRecorderRef.current && !isSendingRef.current) {
        console.log(LOG_PREFIX, 'No recorder in listening state — starting one.');
        startRecording();
        return;
      }

      // Read native recorder metering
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

      // Process VAD State Machine
      const actions = vadRef.current.processTick(
        now,
        state,
        metering,
        playbackStartTimeRef.current
      );

      // Handle VAD Actions:
      if (actions.includes('barge_in')) {
        console.log(LOG_PREFIX, 'BARGE-IN triggered by human voice! dB:', metering.toFixed(1));
        handleInterrupt();
        return;
      }

      if (actions.includes('speech_start')) {
        console.log(LOG_PREFIX, 'Speech started! dB:', metering.toFixed(1));
        setIsUserSpeaking(true);
      }

      if (actions.includes('speech_stop')) {
        console.log(LOG_PREFIX, 'Speech paused/stopped. Waiting for silence...');
        setIsUserSpeaking(false);
      }

      if (actions.includes('auto_send')) {
        console.log(LOG_PREFIX, 'Natural silence reached. Auto-sending recording without click!');
        stopAndSendRecording();
        return;
      }

      if (actions.includes('thinking_timeout')) {
        console.warn(LOG_PREFIX, 'Thinking timed out (15s). Returning to listening.');
        updateState('listening');
        startRecording();
        return;
      }

      // Dynamic orb pulse while user is actively speaking
      if (state === 'listening' && vadRef.current.isSpeaking) {
        const normalized = Math.min(Math.max((metering + 35) / 25, 0), 1);
        orbScale.value = withTiming(1.0 + normalized * 0.35, { duration: 90 });
      }
    }, 100);

    return () => clearInterval(interval);
  }, [visible, updateState, startRecording, stopAndSendRecording, handleInterrupt, orbScale]);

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
        console.log(LOG_PREFIX, 'WS onStateChange →', state);
        updateState(state);
        if (state === 'listening' && !activeRecorderRef.current && !isStartingRecorderRef.current && !isSendingRef.current) {
          startRecording();
        }
      },
      onTranscript: (t) => {
        console.log(LOG_PREFIX, 'WS transcript:', t.speaker, t.text);
        setLatestTranscript(t);
        setPartialText('');
      },
      onPartialTranscript: (text) => {
        setPartialText(text);
      },
      onAudioResponse: (audio) => {
        console.log(LOG_PREFIX, 'WS audio response received:', audio.audioUrl);
        playAudio(audio.audioUrl);
      },
      onError: (err) => {
        console.warn(LOG_PREFIX, 'WS error:', err);
      },
    });

    sessionRef.current = session;
    session.start(mode);
    console.log(LOG_PREFIX, 'Session started in mode:', mode);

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
        return 'Milo is speaking (speak to interrupt)';
      case 'listening':
        if (isUserSpeaking) {
          return 'Hearing you... (pause when done)';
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

            {/* Action pill */}
            {voiceState === 'speaking' && (
              <Pressable onPress={handleInterrupt} style={styles.actionPill}>
                <MaterialIcons name="stop" size={18} color="#FFFFFF" />
                <Text style={styles.actionPillText}>Speak or tap to interrupt</Text>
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

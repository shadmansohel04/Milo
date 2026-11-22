import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  SafeAreaView,
  StatusBar,
} from 'react-native';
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
import { VoiceSession, type VoiceState, type VoiceTranscript } from '@/services/voice-api';
import { VoiceVadController } from '@/services/voice-vad';

import VoiceAmbientCanvas from './voice/VoiceAmbientCanvas';
import GeminiVisualizer from './voice/GeminiVisualizer';
import VoiceControlDock from './voice/VoiceControlDock';
import LiveTranscriptView from './voice/LiveTranscriptView';

interface VoiceCallModalProps {
  visible: boolean;
  onClose: () => void;
  mode?: 'nomodal' | 'realtime';
}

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

export default function VoiceCallModal({
  visible,
  onClose,
  mode = 'nomodal',
}: VoiceCallModalProps) {
  const [voiceState, setVoiceState] = useState<VoiceState>('connecting');
  const [latestTranscript, setLatestTranscript] = useState<VoiceTranscript | null>(null);
  const [partialText, setPartialText] = useState('');
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const [meteringDb, setMeteringDb] = useState(-160);
  const [isMuted, setIsMuted] = useState(false);

  const sessionRef = useRef<VoiceSession | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  const activeRecorderRef = useRef<any>(null);

  // Pure VAD Controller for automatic turn-taking (speech onset & silence auto-send)
  const vadRef = useRef(new VoiceVadController());

  // Mutable state refs to avoid stale closures in effects and intervals
  const stateRef = useRef<VoiceState>('connecting');
  const isMutedRef = useRef(false);
  const isStartingRecorderRef = useRef(false);
  const isSendingRef = useRef(false);

  const updateState = useCallback((newState: VoiceState) => {
    stateRef.current = newState;
    setVoiceState(newState);
    console.log(LOG_PREFIX, 'State →', newState);
  }, []);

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
      setMeteringDb(-160);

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
      setMeteringDb(-160);
      updateState('thinking');

      await recorder.stop();
      const uri = recorder.uri;
      activeRecorderRef.current = null;
      vadRef.current.reset();

      if (uri && sessionRef.current && !isMutedRef.current) {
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
      handleInterrupt();
    } else if (currentState === 'listening') {
      if (vadRef.current.hasSpoken || vadRef.current.isSpeaking) {
        await stopAndSendRecording();
      } else {
        await startRecording();
      }
    }
  }, [handleInterrupt, stopAndSendRecording, startRecording]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (nextMuted) {
      vadRef.current.reset();
      setIsUserSpeaking(false);
      setMeteringDb(-160);
    }
  }, []);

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

      // If muted, skip microphone metering analysis
      if (isMutedRef.current) return;

      // When listening: ensure recorder is active
      if (
        state === 'listening' &&
        !activeRecorderRef.current &&
        !isStartingRecorderRef.current &&
        !isSendingRef.current
      ) {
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
      setMeteringDb(metering);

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
      }
    }, 100);

    return () => clearInterval(interval);
  }, [visible, updateState, startRecording, stopAndSendRecording]);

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
      setMeteringDb(-160);
      setIsMuted(false);
      isMutedRef.current = false;
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    const session = new VoiceSession({
      onStateChange: (state) => {
        updateState(state);
        if (
          state === 'listening' &&
          !activeRecorderRef.current &&
          !isStartingRecorderRef.current &&
          !isSendingRef.current
        ) {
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

  const handleSendPrompt = useCallback((prompt: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    sessionRef.current?.sendTextPrompt(prompt);
  }, []);

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={handleHangup}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* 1. Dynamic Ambient Aurora Canvas */}
      <VoiceAmbientCanvas voiceState={voiceState} isMuted={isMuted} />

      <SafeAreaView style={styles.safeContainer}>
        {/* 2. Top Header Navigation Bar (Gemini Live Style) */}
        <View style={styles.header}>
          <View style={styles.badgeLive}>
            <MaterialIcons
              name="auto-awesome"
              size={18}
              color={voiceState === 'error' ? '#ef4444' : '#38bdf8'}
            />
            <Text style={styles.headerTitle}>Milo Live</Text>
            <View
              style={[
                styles.liveStatusDot,
                voiceState === 'error' && styles.errorStatusDot,
                voiceState === 'thinking' && styles.thinkingStatusDot,
              ]}
            />
          </View>

          <Pressable
            onPress={handleHangup}
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
            hitSlop={14}
            accessibilityLabel="Close voice session"
            accessibilityRole="button"
          >
            <MaterialIcons name="close" size={22} color="#94a3b8" />
          </Pressable>
        </View>

        {/* 3. Centerpiece: Living Organic Visualizer */}
        <View style={styles.visualizerContainer}>
          <GeminiVisualizer
            voiceState={voiceState}
            meteringDb={meteringDb}
            isUserSpeaking={isUserSpeaking}
            isMuted={isMuted}
            onPress={handleOrbPress}
          />
        </View>

        {/* 4. Live Subtitles / Streaming Transcripts */}
        <LiveTranscriptView
          voiceState={voiceState}
          latestTranscript={latestTranscript}
          partialText={partialText}
          isUserSpeaking={isUserSpeaking}
          onSendPrompt={handleSendPrompt}
        />

        {/* 5. Frosted Glass Floating Control Dock */}
        <VoiceControlDock
          voiceState={voiceState}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onInterrupt={handleInterrupt}
          onEndCall={handleHangup}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: Platform.OS === 'ios' ? 12 : 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: Platform.OS === 'android' ? 24 : 12,
    zIndex: 10,
  },
  badgeLive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  headerTitle: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  liveStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#34d399',
  },
  errorStatusDot: {
    backgroundColor: '#ef4444',
  },
  thinkingStatusDot: {
    backgroundColor: '#818cf8',
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  visualizerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

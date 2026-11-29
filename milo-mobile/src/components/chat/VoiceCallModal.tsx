import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  Modal,
  View,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  Platform,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { requireNativeModule } from 'expo-modules-core';
import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  type AudioPlayer,
} from 'expo-audio';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import { VoiceSession, type VoiceState, type VoiceTranscript } from '@/services/voice-api';
import { SpeechTurnBuffer, VoiceVadController } from '@/services/voice-vad';

import VoiceAmbientCanvas from './voice/VoiceAmbientCanvas';
import GeminiVisualizer from './voice/GeminiVisualizer';
import VoiceControlDock from './voice/VoiceControlDock';
import LiveTranscriptView from './voice/LiveTranscriptView';
import {
  configureListeningAudioMode,
  configureSpeakerPlaybackAudioMode,
  getSpeechRecognitionPlatformOptions,
  isAudioPlaybackFinished,
  resetVoiceAudioMode,
  SPEAKER_PLAYER_OPTIONS,
} from './voice/audio-routing';

interface VoiceCallModalProps {
  visible: boolean;
  onClose: () => void;
}

const LOG_PREFIX = '[VoiceModal]';

/**
 * Creates a fresh native AudioRecorder instance for each utterance (fallback mode).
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
}: VoiceCallModalProps) {
  const [voiceState, setVoiceState] = useState<VoiceState>('connecting');
  const [latestTranscript, setLatestTranscript] = useState<VoiceTranscript | null>(null);
  const [partialText, setPartialText] = useState('');
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const [isListeningReady, setIsListeningReady] = useState(false);
  const [meteringDb, setMeteringDb] = useState(-160);
  const [isMuted, setIsMuted] = useState(false);

  const sessionRef = useRef<VoiceSession | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  const activeRecorderRef = useRef<any>(null);

  // Pure VAD & speech-turn buffers for natural turn-taking
  const vadRef = useRef(new VoiceVadController());
  const speechTurnRef = useRef(new SpeechTurnBuffer());

  // Mutable state refs to avoid stale closures and race conditions across async flows
  const visibleRef = useRef(visible);
  const stateRef = useRef<VoiceState>('connecting');
  const isMutedRef = useRef(false);
  const isStartingRecorderRef = useRef(false);
  const isStartingListeningRef = useRef(false);
  const isSendingRef = useRef(false);
  const isSpeechRecActiveRef = useRef(false);
  const speechPermGrantedRef = useRef<boolean | null>(null);
  const recordingPermGrantedRef = useRef<boolean | null>(null);
  const listeningRequestIdRef = useRef(0);
  const playbackRequestIdRef = useRef(0);

  const updateState = useCallback((newState: VoiceState) => {
    stateRef.current = newState;
    setVoiceState(newState);
    if (newState !== 'listening') {
      setIsListeningReady(false);
    }
    console.log(LOG_PREFIX, 'State →', newState);
  }, []);

  const stopSpeechRecognition = useCallback(() => {
    listeningRequestIdRef.current += 1;
    isStartingListeningRef.current = false;
    isSpeechRecActiveRef.current = false;
    setIsListeningReady(false);
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch {}
  }, []);

  const stopActiveRecorder = useCallback(async () => {
    const recorder = activeRecorderRef.current;
    activeRecorderRef.current = null;
    if (recorder) {
      try {
        if (recorder.isRecording) {
          await recorder.stop();
        }
      } catch {}
    }
  }, []);

  const stopActivePlayer = useCallback(() => {
    playbackRequestIdRef.current += 1;
    const player = playerRef.current;
    playerRef.current = null;
    if (player) {
      try {
        player.pause();
        player.remove();
      } catch {}
    }
  }, []);

  const resetUiState = useCallback(() => {
    setLatestTranscript(null);
    setPartialText('');
    setIsUserSpeaking(false);
    setIsListeningReady(false);
    setMeteringDb(-160);
    setIsMuted(false);
    isMutedRef.current = false;
    speechTurnRef.current.reset();
  }, []);

  const isListeningCancelled = useCallback((requestId?: number) => {
    if (requestId !== undefined && requestId !== listeningRequestIdRef.current) {
      return true;
    }
    return (
      !visibleRef.current ||
      isMutedRef.current ||
      stateRef.current === 'speaking' ||
      stateRef.current === 'thinking'
    );
  }, []);

  // ─── startRecording (Fallback Audio Mode) ──────────────────────────
  const startRecording = useCallback(async () => {
    if (isListeningCancelled() || isStartingRecorderRef.current) {
      return;
    }
    isStartingRecorderRef.current = true;
    const requestId = ++listeningRequestIdRef.current;

    try {
      await stopActiveRecorder();
      if (isListeningCancelled(requestId)) return;

      if (recordingPermGrantedRef.current !== true) {
        const perm = await requestRecordingPermissionsAsync();
        if (isListeningCancelled(requestId)) return;
        recordingPermGrantedRef.current = perm.granted;
        if (!perm.granted) {
          console.warn(LOG_PREFIX, 'Recording permission not granted');
          updateState('listening');
          return;
        }
      }

      await configureListeningAudioMode();
      if (isListeningCancelled(requestId)) return;

      vadRef.current.reset();
      speechTurnRef.current.reset();
      setIsUserSpeaking(false);
      setMeteringDb(-160);

      const recorder = createFreshRecorder();
      if (!recorder) {
        updateState('listening');
        return;
      }

      activeRecorderRef.current = recorder;
      await recorder.prepareToRecordAsync();
      if (isListeningCancelled(requestId)) {
        await stopActiveRecorder();
        return;
      }
      recorder.record();

      updateState('listening');
      setIsListeningReady(true);
      console.log(LOG_PREFIX, 'Recorder active (fallback audio mode).');
    } catch (err) {
      console.warn(LOG_PREFIX, 'Error starting fallback audio recording:', err);
      if (visibleRef.current && !isListeningCancelled()) {
        updateState('listening');
      }
    } finally {
      isStartingRecorderRef.current = false;
    }
  }, [isListeningCancelled, stopActiveRecorder, updateState]);

  // ─── commitUserSpeechTurn (Client-Side Direct Turn) ────────────────
  const commitUserSpeechTurn = useCallback(
    (text: string) => {
      if (isSendingRef.current || !text) return;
      isSendingRef.current = true;

      try {
        updateState('thinking');
        stopSpeechRecognition();

        setIsUserSpeaking(false);
        setMeteringDb(-160);
        setLatestTranscript({ speaker: 'user', text });
        setPartialText('');
        speechTurnRef.current.reset();

        console.log(LOG_PREFIX, 'Sending client-transcribed text to Milo:', text);
        sessionRef.current?.sendTextPrompt(text);
      } catch (err) {
        console.warn(LOG_PREFIX, 'Error committing user speech turn:', err);
        updateState('listening');
      } finally {
        isSendingRef.current = false;
      }
    },
    [stopSpeechRecognition, updateState],
  );

  // ─── startListening (Client-Side Live Speech Recognition) ───────────
  const startListening = useCallback(async () => {
    if (
      isListeningCancelled() ||
      isSpeechRecActiveRef.current ||
      isStartingListeningRef.current
    ) {
      return;
    }

    isStartingListeningRef.current = true;
    const requestId = ++listeningRequestIdRef.current;

    try {
      // 1. Request client speech recognition permissions (cached once granted)
      if (speechPermGrantedRef.current !== true) {
        const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
        if (isListeningCancelled(requestId)) return;
        speechPermGrantedRef.current = perm.granted;

        if (!perm.granted) {
          console.warn(LOG_PREFIX, 'Client speech recognition permissions not granted. Falling back to audio.');
          isStartingListeningRef.current = false;
          await startRecording();
          return;
        }
      }

      // 2. Configure audio session for listening (on iOS, iosCategory handles AVAudioSession in start())
      if (Platform.OS !== 'ios') {
        await configureListeningAudioMode();
        if (isListeningCancelled(requestId)) return;
      }

      // 3. Reset per-session UI speaking indicator while keeping any buffered turn segments
      setIsUserSpeaking(false);
      setMeteringDb(-160);

      // 4. Start on-device continuous live speech recognition with live volume metering
      ExpoSpeechRecognitionModule.start({
        lang: 'en-US',
        interimResults: true,
        continuous: true,
        addsPunctuation: true,
        volumeChangeEventOptions: {
          enabled: true,
          intervalMillis: 80,
        },
        ...getSpeechRecognitionPlatformOptions(),
      });

      isSpeechRecActiveRef.current = true;
      updateState('listening');
      console.log(LOG_PREFIX, 'Client-side Speech recognition starting (live transcription enabled).');
    } catch (err) {
      console.warn(LOG_PREFIX, 'Error starting client speech recognition, using fallback:', err);
      if (!isListeningCancelled(requestId)) {
        isStartingListeningRef.current = false;
        await startRecording();
      }
    } finally {
      isStartingListeningRef.current = false;
    }
  }, [isListeningCancelled, updateState, startRecording]);

  // ─── Client-Side Speech Recognition Event Listeners ───────────────
  useSpeechRecognitionEvent('start', () => {
    if (!visibleRef.current || isMutedRef.current || stateRef.current !== 'listening') {
      console.log(LOG_PREFIX, 'Speech recognition started outside listening state — aborting.');
      isSpeechRecActiveRef.current = false;
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch {}
      if (stateRef.current === 'speaking') {
        void configureSpeakerPlaybackAudioMode();
      }
      return;
    }
    console.log(LOG_PREFIX, 'Native speech recognition started.');
    isSpeechRecActiveRef.current = true;
    setIsUserSpeaking(false);
    setIsListeningReady(true);
  });

  useSpeechRecognitionEvent('result', (event) => {
    if (!visibleRef.current || isMutedRef.current || stateRef.current !== 'listening') {
      return;
    }
    const text = event.results[0]?.transcript || '';
    if (text) {
      const fullTranscript = speechTurnRef.current.onResult(
        text,
        Boolean(event.isFinal),
        Date.now(),
      );
      // Live transcribed text appears instantly on screen across pauses!
      setPartialText(fullTranscript);
      setIsUserSpeaking(true);
    }
  });

  useSpeechRecognitionEvent('volumechange', (event) => {
    if (visibleRef.current && stateRef.current === 'listening' && !isMutedRef.current) {
      // event.value ranges from -2 to 10
      // Map to dB (-50 to 0) for GeminiVisualizer reactivity
      const normalizedDb = Math.min(Math.max((event.value / 10) * 45 - 45, -60), 0);
      setMeteringDb(normalizedDb);
      speechTurnRef.current.onSpeechEnergy(normalizedDb, Date.now());
    }
  });

  useSpeechRecognitionEvent('speechend', () => {
    if (!visibleRef.current || isMutedRef.current || stateRef.current !== 'listening') {
      return;
    }
    console.log(LOG_PREFIX, 'Speech pause detected by OS recognizer; waiting for silence window.');
    setIsUserSpeaking(false);
  });

  useSpeechRecognitionEvent('error', (event) => {
    isSpeechRecActiveRef.current = false;
    setIsListeningReady(false);
    if (event.error === 'aborted') {
      return;
    }
    console.warn(LOG_PREFIX, 'Speech recognition event error:', event.error, event.message);
    if (event.error === 'no-speech' || event.error === 'speech-timeout') {
      speechTurnRef.current.onRecognizerSessionEnded();
      if (
        visibleRef.current &&
        stateRef.current === 'listening' &&
        !isMutedRef.current &&
        !isSendingRef.current
      ) {
        startListening();
      }
    }
  });

  useSpeechRecognitionEvent('end', () => {
    console.log(LOG_PREFIX, 'Speech recognition session ended.');
    isSpeechRecActiveRef.current = false;
    setIsListeningReady(false);
    speechTurnRef.current.onRecognizerSessionEnded();
    if (
      visibleRef.current &&
      stateRef.current === 'listening' &&
      !isMutedRef.current &&
      !isSendingRef.current
    ) {
      startListening();
    }
  });

  // ─── stopAndSendRecording (Fallback Audio Mode) ─────────────────────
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
        console.log(LOG_PREFIX, 'Sending audio to Milo...');
        const response = await fetch(uri);
        const blob = await response.blob();

        if (blob.size < 500) {
          updateState('listening');
          startListening();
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
              startListening();
            }
          } else {
            updateState('listening');
            startListening();
          }
          isSendingRef.current = false;
        };
        reader.onerror = () => {
          updateState('listening');
          startListening();
          isSendingRef.current = false;
        };
        reader.readAsDataURL(blob);
      } else {
        updateState('listening');
        startListening();
        isSendingRef.current = false;
      }
    } catch (err) {
      console.warn(LOG_PREFIX, 'Error stopping recording:', err);
      updateState('listening');
      startListening();
      isSendingRef.current = false;
    }
  }, [updateState, startListening]);

  // ─── playAudio ────────────────────────────────────────────────────
  const playAudio = useCallback(
    async (url: string) => {
      const playId = ++playbackRequestIdRef.current;

      // Transition state and invalidate listening before stopping recognition so
      // its 'end' event cannot restart the mic and hijack audio routing.
      updateState('speaking');
      stopSpeechRecognition();
      vadRef.current.reset();
      speechTurnRef.current.reset();
      setIsUserSpeaking(false);
      setMeteringDb(-160);

      try {
        console.log(LOG_PREFIX, 'Milo speaking:', url);

        await stopActiveRecorder();
        if (playId !== playbackRequestIdRef.current || !visibleRef.current) {
          return;
        }

        const prevPlayer = playerRef.current;
        playerRef.current = null;
        if (prevPlayer) {
          try {
            prevPlayer.pause();
            prevPlayer.remove();
          } catch {}
        }

        await configureSpeakerPlaybackAudioMode();
        if (playId !== playbackRequestIdRef.current || !visibleRef.current) {
          return;
        }

        const player = createAudioPlayer(url, SPEAKER_PLAYER_OPTIONS);
        player.volume = 1.0;
        playerRef.current = player;

        let finished = false;
        const finishPlayback = () => {
          if (finished) return;
          finished = true;
          if (playerRef.current === player) {
            playerRef.current = null;
          }
          try {
            player.remove();
          } catch {}
          if (playId !== playbackRequestIdRef.current || !visibleRef.current) {
            return;
          }
          console.log(LOG_PREFIX, 'Milo finished speaking. Transitioning to listening.');
          updateState('listening');
          if (!isMutedRef.current) {
            startListening();
          }
        };

        player.addListener('playbackStatusUpdate', (status) => {
          if (status.error) {
            console.warn(LOG_PREFIX, 'Audio playback error:', status.error);
            finishPlayback();
            return;
          }

          if (isAudioPlaybackFinished(status)) {
            finishPlayback();
          }
        });

        player.play();
      } catch (err) {
        console.warn(LOG_PREFIX, 'Failed to play audio:', err);
        if (playId === playbackRequestIdRef.current && visibleRef.current) {
          updateState('listening');
          if (!isMutedRef.current) {
            startListening();
          }
        }
      }
    },
    [updateState, stopSpeechRecognition, stopActiveRecorder, startListening],
  );

  // ─── Interruption & Controls ──────────────────────────────────────
  const handleInterrupt = useCallback(() => {
    console.log(LOG_PREFIX, 'Interrupt triggered — stopping Milo playback.');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    stopActivePlayer();
    sessionRef.current?.interrupt();
    updateState('listening');
    vadRef.current.reset();
    speechTurnRef.current.reset();
    if (!isMutedRef.current) {
      startListening();
    }
  }, [stopActivePlayer, updateState, startListening]);

  const handleOrbPress = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const currentState = stateRef.current;
    if (currentState === 'speaking') {
      handleInterrupt();
    } else if (currentState === 'listening') {
      const bufferedTranscript = speechTurnRef.current.getFullTranscript();
      if (bufferedTranscript) {
        commitUserSpeechTurn(bufferedTranscript);
      } else if (vadRef.current.hasSpoken || vadRef.current.isSpeaking) {
        await stopAndSendRecording();
      } else {
        await startListening();
      }
    }
  }, [handleInterrupt, commitUserSpeechTurn, stopAndSendRecording, startListening]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (nextMuted) {
      stopSpeechRecognition();
      void stopActiveRecorder();
      vadRef.current.reset();
      speechTurnRef.current.reset();
      setIsUserSpeaking(false);
      setMeteringDb(-160);
    } else if (stateRef.current === 'listening') {
      startListening();
    }
  }, [stopSpeechRecognition, stopActiveRecorder, startListening]);

  const handleHangup = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    visibleRef.current = false;
    stopSpeechRecognition();
    stopActivePlayer();
    void stopActiveRecorder();
    sessionRef.current?.stop();
    sessionRef.current = null;
    void resetVoiceAudioMode();
    resetUiState();
    onClose();
  }, [stopSpeechRecognition, stopActivePlayer, stopActiveRecorder, resetUiState, onClose]);

  // ─── Watchdog Interval (100ms) ────────────────────────────────────
  useEffect(() => {
    if (!visible) return;

    const interval = setInterval(() => {
      const now = Date.now();
      const state = stateRef.current;

      if (state === 'idle' || state === 'connecting' || state === 'error') return;

      // When speaking: monitor player status fallback
      if (state === 'speaking' && playerRef.current) {
        try {
          const pStatus = playerRef.current.currentStatus;
          if (pStatus && (pStatus.error || isAudioPlaybackFinished(pStatus, 0.2))) {
            console.log(LOG_PREFIX, 'Player finished (poll fallback). Starting listening.');
            stopActivePlayer();
            updateState('listening');
            if (!isMutedRef.current) {
              startListening();
            }
            return;
          }
        } catch {}
        return;
      }

      if (isMutedRef.current) return;

      // Client-side STT silence turn commit: wait for SpeechTurnBuffer silence window
      if (state === 'listening' && speechTurnRef.current.shouldCommit(now)) {
        const fullTranscript = speechTurnRef.current.getFullTranscript();
        if (fullTranscript) {
          console.log(LOG_PREFIX, 'Silence pause detected after client speech. Auto-sending turn!');
          commitUserSpeechTurn(fullTranscript);
          return;
        }
      }

      // Fallback Audio Recorder processing (if client speech recognition not active)
      if (!isSpeechRecActiveRef.current && activeRecorderRef.current) {
        const recorder = activeRecorderRef.current;
        let status: any = null;
        try {
          status = recorder.getStatus();
        } catch {
          return;
        }
        if (!status || !status.isRecording) return;

        const metering = typeof status.metering === 'number' ? status.metering : -160;
        setMeteringDb(metering);

        const actions = vadRef.current.processTick(now, state, metering);
        if (actions.includes('speech_start')) {
          setIsUserSpeaking(true);
        }
        if (actions.includes('speech_stop')) {
          setIsUserSpeaking(false);
        }
        if (actions.includes('auto_send')) {
          stopAndSendRecording();
        }
      }
    }, 100);

    return () => clearInterval(interval);
  }, [
    visible,
    stopActivePlayer,
    updateState,
    startListening,
    commitUserSpeechTurn,
    stopAndSendRecording,
  ]);

  // ─── WebSocket session lifecycle ──────────────────────────────────
  useEffect(() => {
    visibleRef.current = visible;

    if (!visible) {
      stopSpeechRecognition();
      stopActivePlayer();
      void stopActiveRecorder();
      sessionRef.current?.stop();
      sessionRef.current = null;
      void resetVoiceAudioMode();
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    const session = new VoiceSession({
      onStateChange: (state) => {
        if (state === 'idle') {
          resetUiState();
        }
        if (state === 'listening' && stateRef.current === 'speaking' && playerRef.current) {
          return;
        }
        updateState(state);
        if (
          state === 'listening' &&
          !isMutedRef.current &&
          !isSpeechRecActiveRef.current &&
          !isSendingRef.current
        ) {
          startListening();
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
    session.start();

    return () => {
      visibleRef.current = false;
      stopSpeechRecognition();
      stopActivePlayer();
      void stopActiveRecorder();
      session.stop();
      sessionRef.current = null;
      void resetVoiceAudioMode();
    };
  }, [
    visible,
    stopSpeechRecognition,
    stopActivePlayer,
    stopActiveRecorder,
    resetUiState,
    updateState,
    startListening,
    playAudio,
  ]);

  const handleSendPrompt = useCallback(
    (prompt: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      stopSpeechRecognition();
      void stopActiveRecorder();
      speechTurnRef.current.reset();
      vadRef.current.reset();
      setIsUserSpeaking(false);
      setMeteringDb(-160);
      setPartialText('');
      setLatestTranscript({ speaker: 'user', text: prompt });
      updateState('thinking');
      sessionRef.current?.sendTextPrompt(prompt);
    },
    [stopSpeechRecognition, stopActiveRecorder, updateState],
  );

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={handleHangup}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* 1. Dynamic Ambient Aurora Canvas */}
      <VoiceAmbientCanvas voiceState={voiceState} isMuted={isMuted} />

      <SafeAreaView style={styles.safeContainer}>
        {/* 2. Centerpiece: Living Organic Visualizer */}
        <View style={styles.visualizerContainer}>
          <GeminiVisualizer
            voiceState={voiceState}
            meteringDb={meteringDb}
            isUserSpeaking={isUserSpeaking}
            isMuted={isMuted}
            onPress={handleOrbPress}
          />
        </View>

        {/* 3. Live Subtitles / Dynamic Real-time Transcript */}
        <LiveTranscriptView
          voiceState={voiceState}
          latestTranscript={latestTranscript}
          partialText={partialText}
          isUserSpeaking={isUserSpeaking}
          isListeningReady={isListeningReady}
          onSendPrompt={handleSendPrompt}
        />

        {/* 4. Frosted Glass Floating Control Dock */}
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
  visualizerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

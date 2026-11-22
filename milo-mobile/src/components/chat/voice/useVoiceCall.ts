import { useEffect, useState, useRef, useCallback } from 'react';
import { Platform, requireNativeModule } from 'expo-modules-core';
import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioPlayer,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';
import { VoiceSession, type VoiceState, type VoiceTranscript } from '@/services/voice-api';
import { VoiceVadController } from '@/services/voice-vad';

const LOG_PREFIX = '[VoiceCall]';

export interface UseVoiceCallOptions {
  visible: boolean;
  onClose: () => void;
  mode?: 'nomodal' | 'realtime';
}

export interface UseVoiceCallReturn {
  voiceState: VoiceState;
  isUserSpeaking: boolean;
  hasSpoken: boolean;
  latestTranscript: VoiceTranscript | null;
  partialText: string;
  speakingIntensity: SharedValue<number>;
  handleOrbPress: () => Promise<void>;
  handleInterrupt: () => void;
  handleHangup: () => void;
  sendPrompt: (text: string) => void;
}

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

export function useVoiceCall({
  visible,
  onClose,
  mode = 'nomodal',
}: UseVoiceCallOptions): UseVoiceCallReturn {
  const [voiceState, setVoiceState] = useState<VoiceState>('connecting');
  const [latestTranscript, setLatestTranscript] = useState<VoiceTranscript | null>(null);
  const [partialText, setPartialText] = useState('');
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const [hasSpoken, setHasSpoken] = useState(false);

  // Reanimated shared value to pipe normalized mic intensity to Orb without React re-renders
  const speakingIntensity = useSharedValue(0);

  const sessionRef = useRef<VoiceSession | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  const activeRecorderRef = useRef<any>(null);

  // VAD controller for automatic silence-based turn submission
  const vadRef = useRef(new VoiceVadController());

  // Mutable state refs to prevent stale closures in async handlers and intervals
  const stateRef = useRef<VoiceState>('connecting');
  const isStartingRecorderRef = useRef(false);
  const isSendingRef = useRef(false);

  const updateState = useCallback((newState: VoiceState) => {
    stateRef.current = newState;
    setVoiceState(newState);
    console.log(LOG_PREFIX, 'State →', newState);
  }, []);

  // ─── Consolidated Hardware Teardown Helpers ───────────────────────
  const cleanupPlayer = useCallback(() => {
    if (playerRef.current) {
      try {
        playerRef.current.pause();
        playerRef.current.remove();
      } catch (err) {
        console.warn(LOG_PREFIX, 'Error cleaning up player:', err);
      }
      playerRef.current = null;
    }
  }, []);

  const cleanupRecorder = useCallback(async () => {
    if (activeRecorderRef.current) {
      try {
        if (activeRecorderRef.current.isRecording) {
          await activeRecorderRef.current.stop();
        }
      } catch (err) {
        console.warn(LOG_PREFIX, 'Error stopping recorder:', err);
      }
      activeRecorderRef.current = null;
    }
  }, []);

  // ─── startRecording ───────────────────────────────────────────────
  const startRecording = useCallback(async () => {
    if (isStartingRecorderRef.current) return;
    isStartingRecorderRef.current = true;

    try {
      await cleanupRecorder();

      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        console.warn(LOG_PREFIX, 'Recording permission not granted');
        updateState('listening');
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldRouteThroughEarpiece: false,
      });

      vadRef.current.reset();
      setIsUserSpeaking(false);
      setHasSpoken(false);
      speakingIntensity.value = 0;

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
  }, [cleanupRecorder, updateState, speakingIntensity]);

  // ─── Unified safe fallback to resume listening ────────────────────
  const resumeListening = useCallback(() => {
    isSendingRef.current = false;
    updateState('listening');
    startRecording();
  }, [updateState, startRecording]);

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
      speakingIntensity.value = 0;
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
          resumeListening();
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          const res = reader.result as string;
          if (res) {
            const base64Data = res.includes(',') ? res.split(',')[1] : res;
            if (base64Data && sessionRef.current) {
              sessionRef.current.sendAudioBase64(base64Data);
              isSendingRef.current = false;
              return;
            }
          }
          resumeListening();
        };
        reader.onerror = () => {
          resumeListening();
        };
        reader.readAsDataURL(blob);
      } else {
        resumeListening();
      }
    } catch (err) {
      console.warn(LOG_PREFIX, 'Error stopping recording:', err);
      resumeListening();
    }
  }, [updateState, speakingIntensity, resumeListening]);

  // ─── playAudio ────────────────────────────────────────────────────
  const playAudio = useCallback(
    async (url: string) => {
      try {
        console.log(LOG_PREFIX, 'Milo speaking:', url);

        // Never record while Milo speaks — close recorder and player
        await cleanupRecorder();
        cleanupPlayer();

        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
          shouldRouteThroughEarpiece: false,
        });

        const player = createAudioPlayer(url);
        playerRef.current = player;
        updateState('speaking');
        vadRef.current.reset();
        setIsUserSpeaking(false);
        setHasSpoken(false);
        speakingIntensity.value = 0;

        const onPlaybackFinished = () => {
          console.log(LOG_PREFIX, 'Milo finished speaking. Transitioning to listening.');
          cleanupPlayer();
          resumeListening();
        };

        player.addListener('playbackStatusUpdate', (status) => {
          const isFinished =
            status.didJustFinish ||
            (!status.playing &&
              status.currentTime > 0 &&
              status.duration > 0 &&
              status.currentTime >= status.duration - 0.25);

          if (isFinished) {
            onPlaybackFinished();
          }
        });

        player.play();
      } catch (err) {
        console.warn(LOG_PREFIX, 'Failed to play audio:', err);
        resumeListening();
      }
    },
    [cleanupRecorder, cleanupPlayer, updateState, speakingIntensity, resumeListening]
  );

  // ─── User Interactions ────────────────────────────────────────────
  const handleInterrupt = useCallback(() => {
    console.log(LOG_PREFIX, 'Button interrupt triggered — stopping Milo playback.');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    cleanupPlayer();
    sessionRef.current?.interrupt();
    vadRef.current.reset();
    resumeListening();
  }, [cleanupPlayer, resumeListening]);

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

  const handleHangup = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    cleanupPlayer();
    cleanupRecorder();
    sessionRef.current?.stop();
    onClose();
  }, [cleanupPlayer, cleanupRecorder, onClose]);

  const sendPrompt = useCallback((text: string) => {
    sessionRef.current?.sendTextPrompt(text);
  }, []);

  // ─── Watchdog Interval (100ms) ────────────────────────────────────
  useEffect(() => {
    if (!visible) return;

    const interval = setInterval(() => {
      const now = Date.now();
      const state = stateRef.current;

      if (state === 'idle' || state === 'connecting' || state === 'error') return;

      // Status polling fallback during speaking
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
            cleanupPlayer();
            resumeListening();
            return;
          }
        } catch {}
        return;
      }

      // Ensure recorder is active when in listening state
      if (
        state === 'listening' &&
        !activeRecorderRef.current &&
        !isStartingRecorderRef.current &&
        !isSendingRef.current
      ) {
        startRecording();
        return;
      }

      // Metering inspection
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

      // VAD Processing
      const actions = vadRef.current.processTick(now, state, metering);

      if (actions.includes('speech_start')) {
        setIsUserSpeaking(true);
        setHasSpoken(true);
      }

      if (actions.includes('speech_stop')) {
        setIsUserSpeaking(false);
      }

      if (actions.includes('auto_send')) {
        console.log(LOG_PREFIX, 'Silence detected after speech. Auto-sending turn!');
        stopAndSendRecording();
        return;
      }

      if (actions.includes('thinking_timeout')) {
        console.warn(LOG_PREFIX, 'Thinking timeout reached. Returning to listening.');
        resumeListening();
        return;
      }

      // Feed live normalized speech metering directly to Reanimated shared value
      if (state === 'listening' && vadRef.current.isSpeaking) {
        const normalized = Math.min(Math.max((metering + 35) / 25, 0), 1);
        speakingIntensity.value = normalized;
      } else {
        speakingIntensity.value = 0;
      }
    }, 100);

    return () => clearInterval(interval);
  }, [
    visible,
    cleanupPlayer,
    resumeListening,
    startRecording,
    stopAndSendRecording,
    speakingIntensity,
  ]);

  // ─── WebSocket Session Lifecycle ──────────────────────────────────
  useEffect(() => {
    if (!visible) {
      cleanupPlayer();
      cleanupRecorder();
      sessionRef.current?.stop();
      sessionRef.current = null;
      updateState('idle');
      setLatestTranscript(null);
      setPartialText('');
      setHasSpoken(false);
      setIsUserSpeaking(false);
      speakingIntensity.value = 0;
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
      cleanupPlayer();
      cleanupRecorder();
      session.stop();
      sessionRef.current = null;
    };
  }, [
    visible,
    mode,
    cleanupPlayer,
    cleanupRecorder,
    updateState,
    startRecording,
    playAudio,
    speakingIntensity,
  ]);

  return {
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
  };
}

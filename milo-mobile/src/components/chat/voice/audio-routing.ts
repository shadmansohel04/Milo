import { Platform } from 'react-native';
import {
  setAudioModeAsync,
  type AudioMode,
  type AudioPlayerOptions,
  type AudioStatus,
} from 'expo-audio';
import type { SetCategoryOptions } from 'expo-speech-recognition';

/**
 * Audio mode used while Milo is speaking.
 *
 * `allowsRecording: false` switches iOS AVAudioSession to `.playback`, and
 * `interruptionMode: 'doNotMix'` ensures expo-audio resets the session mode
 * back to `.default` (clearing speech recognition's `.measurement` mode so
 * iOS routes at full volume to the loudspeaker instead of the earpiece).
 * On Android, `shouldRouteThroughEarpiece: false` sets `MODE_NORMAL` with
 * speakerphone enabled and requests transient audio focus.
 */
export const SPEAKER_PLAYBACK_AUDIO_MODE: Partial<AudioMode> = {
  allowsRecording: false,
  playsInSilentMode: true,
  interruptionMode: 'doNotMix',
  shouldRouteThroughEarpiece: false,
};

/**
 * Audio mode used while listening for the user's voice.
 */
export const LISTENING_AUDIO_MODE: Partial<AudioMode> = {
  allowsRecording: true,
  playsInSilentMode: true,
  interruptionMode: 'mixWithOthers',
  shouldRouteThroughEarpiece: false,
};

/**
 * Baseline audio mode restored when closing the voice call modal.
 */
export const IDLE_AUDIO_MODE: Partial<AudioMode> = {
  allowsRecording: false,
  playsInSilentMode: true,
  interruptionMode: 'mixWithOthers',
  shouldRouteThroughEarpiece: false,
};

/**
 * iOS AVAudioSession category passed to expo-speech-recognition.
 * Uses `mode: 'default'` instead of expo-speech-recognition's `.measurement`
 * default so audio output stays loud and speaker-routed.
 */
export const SPEECH_RECOGNITION_IOS_CATEGORY: SetCategoryOptions = {
  category: 'playAndRecord',
  categoryOptions: ['defaultToSpeaker', 'allowBluetooth'],
  mode: 'default',
};

/**
 * Player options for Milo's TTS clips.
 * `keepAudioSessionActive: true` prevents expo-audio from deactivating the
 * shared iOS AVAudioSession 100ms after playback finishes, while recognition
 * is restarting for the next turn.
 */
export const SPEAKER_PLAYER_OPTIONS: AudioPlayerOptions = {
  keepAudioSessionActive: true,
  updateInterval: 100,
};

export async function configureSpeakerPlaybackAudioMode(): Promise<void> {
  await setAudioModeAsync(SPEAKER_PLAYBACK_AUDIO_MODE);
}

export async function configureListeningAudioMode(): Promise<void> {
  await setAudioModeAsync(LISTENING_AUDIO_MODE);
}

export async function resetVoiceAudioMode(): Promise<void> {
  await setAudioModeAsync(IDLE_AUDIO_MODE);
}

export function getSpeechRecognitionPlatformOptions(): {
  iosCategory?: SetCategoryOptions;
} {
  if (Platform.OS === 'ios') {
    return { iosCategory: SPEECH_RECOGNITION_IOS_CATEGORY };
  }
  return {};
}

/**
 * Determines whether an expo-audio playback status indicates the clip has finished.
 */
export function isAudioPlaybackFinished(
  status: Pick<AudioStatus, 'didJustFinish' | 'playing' | 'isBuffering' | 'currentTime' | 'duration'>,
  endThresholdSeconds = 0.25,
): boolean {
  return (
    status.didJustFinish ||
    (!status.playing &&
      !status.isBuffering &&
      status.currentTime > 0 &&
      status.duration > 0 &&
      status.currentTime >= status.duration - endThresholdSeconds)
  );
}

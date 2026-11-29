import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Platform } from 'react-native';
import { setAudioModeAsync } from 'expo-audio';
import {
  configureListeningAudioMode,
  configureSpeakerPlaybackAudioMode,
  getSpeechRecognitionPlatformOptions,
  IDLE_AUDIO_MODE,
  isAudioPlaybackFinished,
  LISTENING_AUDIO_MODE,
  resetVoiceAudioMode,
  SPEAKER_PLAYBACK_AUDIO_MODE,
  SPEAKER_PLAYER_OPTIONS,
  SPEECH_RECOGNITION_IOS_CATEGORY,
} from '../audio-routing';

vi.mock('expo-audio', () => ({
  setAudioModeAsync: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('react-native', () => ({
  Platform: {
    OS: 'ios',
  },
}));

describe('voice audio-routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (Platform as { OS: string }).OS = 'ios';
  });

  it('configures non-recording playback mode for speaker output', async () => {
    await configureSpeakerPlaybackAudioMode();

    expect(setAudioModeAsync).toHaveBeenCalledTimes(1);
    expect(setAudioModeAsync).toHaveBeenCalledWith(SPEAKER_PLAYBACK_AUDIO_MODE);
    expect(SPEAKER_PLAYBACK_AUDIO_MODE).toEqual({
      allowsRecording: false,
      playsInSilentMode: true,
      interruptionMode: 'doNotMix',
      shouldRouteThroughEarpiece: false,
    });
  });

  it('configures recording mode routed away from earpiece when listening', async () => {
    await configureListeningAudioMode();

    expect(setAudioModeAsync).toHaveBeenCalledTimes(1);
    expect(setAudioModeAsync).toHaveBeenCalledWith(LISTENING_AUDIO_MODE);
    expect(LISTENING_AUDIO_MODE).toEqual({
      allowsRecording: true,
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
      shouldRouteThroughEarpiece: false,
    });
  });

  it('resets audio mode cleanly on voice session end', async () => {
    await resetVoiceAudioMode();

    expect(setAudioModeAsync).toHaveBeenCalledTimes(1);
    expect(setAudioModeAsync).toHaveBeenCalledWith(IDLE_AUDIO_MODE);
    expect(IDLE_AUDIO_MODE.allowsRecording).toBe(false);
    expect(IDLE_AUDIO_MODE.shouldRouteThroughEarpiece).toBe(false);
  });

  it('provides iOS speech recognition category with default mode and speaker routing', () => {
    (Platform as { OS: string }).OS = 'ios';
    expect(getSpeechRecognitionPlatformOptions()).toEqual({
      iosCategory: SPEECH_RECOGNITION_IOS_CATEGORY,
    });
    expect(SPEECH_RECOGNITION_IOS_CATEGORY).toEqual({
      category: 'playAndRecord',
      categoryOptions: ['defaultToSpeaker', 'allowBluetooth'],
      mode: 'default',
    });

    (Platform as { OS: string }).OS = 'android';
    expect(getSpeechRecognitionPlatformOptions()).toEqual({});
  });

  it('keeps audio session active on TTS player to prevent post-turn deactivation race', () => {
    expect(SPEAKER_PLAYER_OPTIONS.keepAudioSessionActive).toBe(true);
  });

  it('detects finished playback without triggering while buffering or mid-clip', () => {
    expect(
      isAudioPlaybackFinished({
        didJustFinish: true,
        playing: false,
        isBuffering: false,
        currentTime: 0,
        duration: 0,
      }),
    ).toBe(true);

    expect(
      isAudioPlaybackFinished({
        didJustFinish: false,
        playing: false,
        isBuffering: true,
        currentTime: 1.9,
        duration: 2.0,
      }),
    ).toBe(false);

    expect(
      isAudioPlaybackFinished({
        didJustFinish: false,
        playing: false,
        isBuffering: false,
        currentTime: 1.85,
        duration: 2.0,
      }),
    ).toBe(true);

    expect(
      isAudioPlaybackFinished({
        didJustFinish: false,
        playing: false,
        isBuffering: false,
        currentTime: 0.5,
        duration: 2.0,
      }),
    ).toBe(false);
  });
});

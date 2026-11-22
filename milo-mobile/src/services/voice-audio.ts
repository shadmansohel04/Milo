/**
 * Safe wrapper around expo-audio that prevents crashes when running
 * in an Expo development build where native modules have not yet been recompiled.
 */
let ExpoAudioModule: any = null;
let isAudioAvailable = false;

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ExpoAudioModule = require('expo-audio');
  if (ExpoAudioModule && (ExpoAudioModule.createAudioPlayer || ExpoAudioModule.AudioPlayer)) {
    isAudioAvailable = true;
  }
} catch {
  ExpoAudioModule = null;
  isAudioAvailable = false;
}

export function isNativeAudioAvailable(): boolean {
  return isAudioAvailable;
}

export async function requestRecordingPermissions(): Promise<boolean> {
  if (!isAudioAvailable || !ExpoAudioModule?.requestRecordingPermissionsAsync) {
    return false;
  }
  try {
    const res = await ExpoAudioModule.requestRecordingPermissionsAsync();
    return !!res.granted;
  } catch {
    return false;
  }
}

export async function configureAudioMode(forRecording: boolean): Promise<void> {
  if (!isAudioAvailable || !ExpoAudioModule?.setAudioModeAsync) return;
  try {
    await ExpoAudioModule.setAudioModeAsync({
      allowsRecording: forRecording,
      playsInSilentMode: true,
    });
  } catch {}
}

export function createPlayer(url: string): any {
  if (!isAudioAvailable || !ExpoAudioModule?.createAudioPlayer) return null;
  try {
    return ExpoAudioModule.createAudioPlayer(url);
  } catch {
    return null;
  }
}

export function createRecorder(): any {
  if (!isAudioAvailable || !ExpoAudioModule?.AudioRecorder || !ExpoAudioModule?.RecordingPresets) {
    return null;
  }
  try {
    return new ExpoAudioModule.AudioRecorder(ExpoAudioModule.RecordingPresets.HIGH_QUALITY);
  } catch {
    return null;
  }
}

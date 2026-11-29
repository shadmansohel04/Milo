export interface VoiceVadConfig {
  speechOnsetThresholdDb: number;
  silenceThresholdDb: number;
  minSpeechDurationMs: number;
  silenceDurationMs: number;
  maxUtteranceDurationMs: number;
  thinkingTimeoutMs: number;
}

export const DEFAULT_VAD_CONFIG: VoiceVadConfig = {
  // Speech onset requires clear vocal energy above room noise (-28 dB).
  speechOnsetThresholdDb: -28,
  // Silence offset triggers when energy drops below -33 dB.
  silenceThresholdDb: -33,
  // Minimum sustained speech to confirm intentional utterance (filters clicks/coughs).
  minSpeechDurationMs: 200,
  // Silence pause duration before auto-sending user speech (1400ms allows brief mid-sentence pauses).
  silenceDurationMs: 1400,
  // Maximum single utterance before auto-sending.
  maxUtteranceDurationMs: 15000,
  // Safety timeout in thinking state.
  thinkingTimeoutMs: 15000,
};

export type VadActionType =
  | 'none'
  | 'auto_send'
  | 'thinking_timeout'
  | 'speech_start'
  | 'speech_stop';

/**
 * Pure VAD state machine for automatic turn-taking:
 * Detects when user starts speaking, tracks silence duration when user pauses,
 * and signals auto_send without requiring manual button presses.
 */
export class VoiceVadController {
  public config: VoiceVadConfig;

  public hasSpoken = false;
  public isSpeaking = false;
  public ambientNoiseFloor = -45;

  private firstSpeechTime = 0;
  private lastSpeechTime = 0;
  private thinkingStartTime = 0;

  constructor(config: Partial<VoiceVadConfig> = {}) {
    this.config = { ...DEFAULT_VAD_CONFIG, ...config };
  }

  public reset(): void {
    this.hasSpoken = false;
    this.isSpeaking = false;
    this.firstSpeechTime = 0;
    this.lastSpeechTime = 0;
    this.thinkingStartTime = 0;
  }

  /**
   * Process a 100ms metering status tick.
   * Returns array of actions triggered during this tick.
   */
  public processTick(
    now: number,
    voiceState: string,
    meteringDb: number
  ): VadActionType[] {
    const actions: VadActionType[] = [];

    // 1. Thinking state safety timeout
    if (voiceState === 'thinking') {
      if (this.thinkingStartTime === 0) {
        this.thinkingStartTime = now;
      }
      if (now - this.thinkingStartTime > this.config.thinkingTimeoutMs) {
        this.thinkingStartTime = 0;
        actions.push('thinking_timeout');
      }
      return actions;
    }
    this.thinkingStartTime = 0;

    // 2. User speech & silence detection during listening
    if (voiceState === 'listening') {
      // Dynamic noise floor tracking when user is not speaking
      if (!this.hasSpoken && meteringDb < -32) {
        this.ambientNoiseFloor = this.ambientNoiseFloor * 0.95 + meteringDb * 0.05;
      }

      // Hysteresis thresholds:
      // Onset threshold: requires vocal energy above room noise (at least -28 dB)
      const onsetThreshold = Math.max(this.ambientNoiseFloor + 8, this.config.speechOnsetThresholdDb);
      // Offset threshold: drops back toward noise floor (at least -33 dB)
      const offsetThreshold = Math.max(this.ambientNoiseFloor + 3, this.config.silenceThresholdDb);

      if (meteringDb > onsetThreshold) {
        if (!this.hasSpoken) {
          this.hasSpoken = true;
          this.firstSpeechTime = now;
        }
        this.lastSpeechTime = now;

        if (!this.isSpeaking) {
          this.isSpeaking = true;
          actions.push('speech_start');
        }

        // Max utterance duration guard
        if (now - this.firstSpeechTime >= this.config.maxUtteranceDurationMs) {
          this.reset();
          actions.push('auto_send');
          return actions;
        }
      } else if (meteringDb < offsetThreshold) {
        if (this.isSpeaking) {
          this.isSpeaking = false;
          actions.push('speech_stop');
        }

        // Check if silence threshold reached after user spoke
        if (this.hasSpoken && this.firstSpeechTime > 0 && this.lastSpeechTime > 0) {
          const speechDuration = this.lastSpeechTime - this.firstSpeechTime;
          const silenceDuration = now - this.lastSpeechTime;

          if (
            speechDuration >= this.config.minSpeechDurationMs &&
            silenceDuration >= this.config.silenceDurationMs
          ) {
            this.reset();
            actions.push('auto_send');
          }
        }
      }
    }

    return actions;
  }
}

function mergeTranscriptSegments(committed: string, next: string): string {
  const cleanCommitted = committed.trim();
  const cleanNext = next.trim();
  if (!cleanCommitted) return cleanNext;
  if (!cleanNext) return cleanCommitted;
  if (cleanNext.toLowerCase().startsWith(cleanCommitted.toLowerCase())) {
    return cleanNext;
  }
  return `${cleanCommitted} ${cleanNext}`;
}

/**
 * Buffers client-side STT results across short pauses and OS recognizer restarts
 * so brief conversational gaps do not prematurely cut off the user's turn.
 */
export class SpeechTurnBuffer {
  public silenceDurationMs: number;
  private committedText = '';
  private interimText = '';
  private lastSpeechActivityAt = 0;

  constructor(silenceDurationMs: number = DEFAULT_VAD_CONFIG.silenceDurationMs) {
    this.silenceDurationMs = silenceDurationMs;
  }

  public reset(): void {
    this.committedText = '';
    this.interimText = '';
    this.lastSpeechActivityAt = 0;
  }

  public getFullTranscript(): string {
    return mergeTranscriptSegments(this.committedText, this.interimText);
  }

  public onResult(transcript: string, isFinal: boolean, now: number): string {
    const clean = transcript.trim();
    if (!clean) {
      return this.getFullTranscript();
    }

    const prevFull = this.getFullTranscript();
    if (isFinal) {
      this.committedText = mergeTranscriptSegments(this.committedText, clean);
      this.interimText = '';
    } else {
      this.interimText = clean;
    }

    const nextFull = this.getFullTranscript();
    if (isFinal || nextFull !== prevFull) {
      this.lastSpeechActivityAt = now;
    }
    return nextFull;
  }

  public onRecognizerSessionEnded(): void {
    this.committedText = this.getFullTranscript();
    this.interimText = '';
  }

  public onSpeechEnergy(
    meteringDb: number,
    now: number,
    thresholdDb: number = DEFAULT_VAD_CONFIG.speechOnsetThresholdDb,
  ): void {
    if (this.getFullTranscript().length > 0 && meteringDb > thresholdDb) {
      this.lastSpeechActivityAt = now;
    }
  }

  public shouldCommit(now: number): boolean {
    return (
      this.getFullTranscript().length > 0 &&
      this.lastSpeechActivityAt > 0 &&
      now - this.lastSpeechActivityAt >= this.silenceDurationMs
    );
  }
}

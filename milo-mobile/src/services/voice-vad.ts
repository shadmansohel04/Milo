export interface VoiceVadConfig {
  speechOnsetThresholdDb: number;
  silenceThresholdDb: number;
  minSpeechDurationMs: number;
  silenceDurationMs: number;
  maxUtteranceDurationMs: number;
  bargeInGraceMs: number;
  bargeInInstantThresholdDb: number;
  bargeInSustainedThresholdDb: number;
  bargeInSustainedTicks: number;
  thinkingTimeoutMs: number;
}

export const DEFAULT_VAD_CONFIG: VoiceVadConfig = {
  // Speech onset requires clear vocal energy above room noise (-28 dB).
  speechOnsetThresholdDb: -28,
  // Silence offset triggers when energy drops below -33 dB.
  silenceThresholdDb: -33,
  // Minimum sustained speech to confirm intentional utterance (filters clicks/coughs).
  minSpeechDurationMs: 200,
  // Silence pause duration before auto-sending user speech (800ms feels snappy).
  silenceDurationMs: 800,
  // Maximum single utterance before auto-sending.
  maxUtteranceDurationMs: 12000,
  // 600ms grace period after Milo begins speaking before barge-in activates.
  bargeInGraceMs: 600,
  // Barge-in: human speaking close to mic produces > -15 dB. Speaker bleed (-22 dB) is rejected.
  bargeInInstantThresholdDb: -11,
  bargeInSustainedThresholdDb: -15,
  bargeInSustainedTicks: 2,
  thinkingTimeoutMs: 15000,
};

export type VadActionType =
  | 'none'
  | 'auto_send'
  | 'barge_in'
  | 'thinking_timeout'
  | 'speech_start'
  | 'speech_stop';

export class VoiceVadController {
  public config: VoiceVadConfig;

  public hasSpoken = false;
  public isSpeaking = false;
  public ambientNoiseFloor = -45;

  private firstSpeechTime = 0;
  private lastSpeechTime = 0;

  private consecutiveBargeInTicks = 0;
  private thinkingStartTime = 0;

  constructor(config: Partial<VoiceVadConfig> = {}) {
    this.config = { ...DEFAULT_VAD_CONFIG, ...config };
  }

  public reset(): void {
    this.hasSpoken = false;
    this.isSpeaking = false;
    this.firstSpeechTime = 0;
    this.lastSpeechTime = 0;
    this.consecutiveBargeInTicks = 0;
    this.thinkingStartTime = 0;
  }

  /**
   * Process a 100ms metering status tick.
   * Returns array of actions triggered during this tick.
   */
  public processTick(
    now: number,
    voiceState: string,
    meteringDb: number,
    playbackStartTime = 0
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

    // 2. Barge-in during Milo's playback
    if (voiceState === 'speaking') {
      const elapsedPlayback = now - playbackStartTime;
      if (elapsedPlayback > this.config.bargeInGraceMs) {
        // High threshold ensures speaker feedback (-25 dB to -20 dB) is ignored,
        // while human speaking near the mic (-15 dB to -8 dB) interrupts cleanly!
        if (
          meteringDb > this.config.bargeInInstantThresholdDb ||
          (meteringDb > this.config.bargeInSustainedThresholdDb &&
            ++this.consecutiveBargeInTicks >= this.config.bargeInSustainedTicks)
        ) {
          this.consecutiveBargeInTicks = 0;
          this.reset();
          actions.push('barge_in');
          return actions;
        }
      }
      if (meteringDb <= this.config.bargeInSustainedThresholdDb) {
        this.consecutiveBargeInTicks = 0;
      }
      return actions;
    }

    this.consecutiveBargeInTicks = 0;

    // 3. User speech & silence detection during listening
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

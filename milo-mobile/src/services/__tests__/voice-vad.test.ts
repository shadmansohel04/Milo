import { describe, it, expect, beforeEach } from 'vitest';
import { VoiceVadController } from '../voice-vad';

describe('VoiceVadController', () => {
  let vad: VoiceVadController;

  beforeEach(() => {
    vad = new VoiceVadController({
      speechOnsetThresholdDb: -28,
      silenceThresholdDb: -33,
      minSpeechDurationMs: 200,
      silenceDurationMs: 800,
      bargeInGraceMs: 600,
      bargeInInstantThresholdDb: -11,
      bargeInSustainedThresholdDb: -15,
      bargeInSustainedTicks: 2,
    });
  });

  describe('Listening & Silence Detection (Auto-Send)', () => {
    it('ignores ambient room noise (-36 dB) below onset threshold', () => {
      let t = 1000;
      for (let i = 0; i < 20; i++) {
        t += 100;
        const actions = vad.processTick(t, 'listening', -36);
        expect(actions).toEqual([]);
        expect(vad.hasSpoken).toBe(false);
      }
    });

    it('detects user speech start and stop', () => {
      let t = 1000;
      // Ambient silence
      let actions = vad.processTick(t, 'listening', -45);
      expect(actions).toEqual([]);
      expect(vad.isSpeaking).toBe(false);

      // Speech begins (-22 dB > -28 dB onset)
      t += 100;
      actions = vad.processTick(t, 'listening', -22);
      expect(actions).toContain('speech_start');
      expect(vad.isSpeaking).toBe(true);
      expect(vad.hasSpoken).toBe(true);

      // User pauses (-40 dB < -33 dB offset)
      t += 100;
      actions = vad.processTick(t, 'listening', -40);
      expect(actions).toContain('speech_stop');
      expect(vad.isSpeaking).toBe(false);
    });

    it('triggers auto_send when natural silence (800ms) occurs after valid speech (>200ms)', () => {
      let t = 1000;

      // User speaks for 300ms (-20 dB)
      vad.processTick(t, 'listening', -20);
      t += 100;
      vad.processTick(t, 'listening', -20);
      t += 100;
      vad.processTick(t, 'listening', -20);
      t += 100;
      vad.processTick(t, 'listening', -20);

      // User stops speaking and pauses (-36 dB < -33 dB)
      for (let i = 0; i < 7; i++) {
        t += 100;
        const actions = vad.processTick(t, 'listening', -36);
        expect(actions).not.toContain('auto_send');
      }

      // Reaching 800ms silence (8th tick of 100ms silence)
      t += 100;
      const actions = vad.processTick(t, 'listening', -36);
      expect(actions).toContain('auto_send');
      // State should be reset for next turn
      expect(vad.hasSpoken).toBe(false);
    });

    it('ignores noise bursts shorter than minSpeechDurationMs (<200ms)', () => {
      let t = 1000;
      // Brief finger tap (1 tick = 100ms)
      vad.processTick(t, 'listening', -20);

      // Silence follows
      for (let i = 0; i < 15; i++) {
        t += 100;
        const actions = vad.processTick(t, 'listening', -45);
        expect(actions).not.toContain('auto_send');
      }
    });
  });

  describe('Barge-In Interruption Detection', () => {
    it('does not barge in on phone speaker feedback (-22 dB)', () => {
      const playbackStart = 1000;
      let t = playbackStart + 700; // past grace period

      // Milo speaking through speakerphone reaches mic at -22 dB
      for (let i = 0; i < 20; i++) {
        t += 100;
        const actions = vad.processTick(t, 'speaking', -22, playbackStart);
        // Must NOT trigger barge-in!
        expect(actions).not.toContain('barge_in');
      }
    });

    it('does not barge in during initial 600ms grace period even if loud', () => {
      const playbackStart = 1000;
      let t = playbackStart + 300; // 300ms into playback (< 600ms grace)

      const actions = vad.processTick(t, 'speaking', -10, playbackStart);
      expect(actions).not.toContain('barge_in');
    });

    it('triggers instant barge-in for loud human speech (> -11 dB) after grace period', () => {
      const playbackStart = 1000;
      const t = playbackStart + 700; // past grace period

      const actions = vad.processTick(t, 'speaking', -9, playbackStart);
      expect(actions).toContain('barge_in');
    });

    it('triggers sustained barge-in for human conversational voice (> -15 dB) for 2 ticks', () => {
      const playbackStart = 1000;
      let t = playbackStart + 700;

      // 1st tick at -14 dB
      let actions = vad.processTick(t, 'speaking', -14, playbackStart);
      expect(actions).not.toContain('barge_in');

      // 2nd tick at -13 dB
      t += 100;
      actions = vad.processTick(t, 'speaking', -13, playbackStart);
      expect(actions).toContain('barge_in');
    });
  });

  describe('Thinking Safety Timeout', () => {
    it('triggers thinking_timeout if thinking exceeds timeout', () => {
      let t = 1000;
      let actions = vad.processTick(t, 'thinking', -60);
      expect(actions).toEqual([]);

      t += 16000; // 16s later
      actions = vad.processTick(t, 'thinking', -60);
      expect(actions).toContain('thinking_timeout');
    });
  });
});

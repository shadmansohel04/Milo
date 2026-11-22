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
      // State is reset for next turn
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

    it('triggers auto_send if maxUtteranceDuration is reached', () => {
      let t = 1000;
      vad.processTick(t, 'listening', -20);

      // User keeps talking for 16 seconds
      t += 16000;
      const actions = vad.processTick(t, 'listening', -20);
      expect(actions).toContain('auto_send');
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

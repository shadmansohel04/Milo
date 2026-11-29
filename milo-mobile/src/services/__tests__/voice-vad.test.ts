import { describe, it, expect, beforeEach } from 'vitest';
import {
  DEFAULT_VAD_CONFIG,
  SpeechTurnBuffer,
  VoiceVadController,
} from '../voice-vad';

describe('VoiceVadController', () => {
  let vad: VoiceVadController;

  beforeEach(() => {
    vad = new VoiceVadController();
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

    it('waits through short pauses (<1400ms) and triggers auto_send after 1400ms silence', () => {
      expect(DEFAULT_VAD_CONFIG.silenceDurationMs).toBe(1400);
      let t = 1000;

      // User speaks for 300ms (-20 dB)
      vad.processTick(t, 'listening', -20);
      t += 100;
      vad.processTick(t, 'listening', -20);
      t += 100;
      vad.processTick(t, 'listening', -20);
      t += 100;
      vad.processTick(t, 'listening', -20);

      // User pauses for 1300ms (-36 dB < -33 dB) — should NOT cut off yet
      for (let i = 0; i < 13; i++) {
        t += 100;
        const actions = vad.processTick(t, 'listening', -36);
        expect(actions).not.toContain('auto_send');
      }

      // Reaching 1400ms silence (14th tick of 100ms silence)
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

describe('SpeechTurnBuffer', () => {
  it('holds utterance across short mid-sentence pauses and recognizer restarts', () => {
    const buffer = new SpeechTurnBuffer();

    let text = buffer.onResult('How much did I spend on', true, 1000);
    expect(text).toBe('How much did I spend on');

    // Recognizer session ends on an 800ms pause; buffer preserves segment without committing
    buffer.onRecognizerSessionEnded();
    expect(buffer.shouldCommit(1800)).toBe(false);

    // User resumes speaking after a 900ms gap
    text = buffer.onResult('groceries last month', false, 1900);
    expect(text).toBe('How much did I spend on groceries last month');
    expect(buffer.shouldCommit(3000)).toBe(false);

    // Commits once full 1400ms silence passes
    expect(buffer.shouldCommit(3300)).toBe(true);
  });

  it('merges cumulative recognizer outputs without duplicating prefixes', () => {
    const buffer = new SpeechTurnBuffer();
    buffer.onResult('What is my', true, 1000);
    const full = buffer.onResult('What is my checking balance', false, 1500);
    expect(full).toBe('What is my checking balance');
  });

  it('does not reset silence timer on identical partial re-emissions, but extends on vocal energy', () => {
    const buffer = new SpeechTurnBuffer(1400);
    buffer.onResult('Set a budget', false, 1000);

    // Duplicate interim emission at t=2000 should not delay commit past 1000+1400
    buffer.onResult('Set a budget', false, 2000);
    expect(buffer.shouldCommit(2400)).toBe(true);

    // Vocal energy while already buffered keeps turn alive
    buffer.onSpeechEnergy(-20, 2400);
    expect(buffer.shouldCommit(2800)).toBe(false);
    expect(buffer.shouldCommit(3800)).toBe(true);
  });
});

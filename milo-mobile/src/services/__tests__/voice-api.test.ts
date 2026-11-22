import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { requestVoiceTicket, VoiceSession } from '../voice-api';
import * as authContext from '@/context/auth';

vi.mock('@/context/auth', () => ({
  getAccessToken: vi.fn(),
}));

describe('Voice API Service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws an error if user is not authenticated', async () => {
    vi.spyOn(authContext, 'getAccessToken').mockResolvedValue(null);

    await expect(requestVoiceTicket()).rejects.toThrow(
      'You must be logged in to use voice chat.',
    );
  });

  it('requests voice ticket successfully with Bearer token', async () => {
    vi.spyOn(authContext, 'getAccessToken').mockResolvedValue('test-jwt-token');

    const mockResponse = {
      ticket: 'ticket-xyz-123',
      voice_url: 'ws://127.0.0.1:8001/ws/voice',
      expires_in: 60,
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockResponse,
    } as any);

    const result = await requestVoiceTicket();
    expect(result.ticket).toBe('ticket-xyz-123');
    expect(result.voice_url).toBe('ws://127.0.0.1:8001/ws/voice');
  });

  it('handles voice session stop gracefully', () => {
    const onStateChange = vi.fn();
    const session = new VoiceSession({ onStateChange });

    session.stop();
    expect(onStateChange).toHaveBeenCalledWith('idle');
  });
});

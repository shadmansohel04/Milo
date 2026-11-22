import { getAccessToken } from '@/context/auth';
import { getApiBaseUrl } from '@/services/chat-api';

export interface VoiceTicketResponse {
  ticket: string;
  voice_url: string;
  expires_in: number;
}

export type VoiceState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error';

export interface VoiceTranscript {
  speaker: 'user' | 'milo';
  text: string;
}

export interface VoiceAudioPayload {
  audioUrl: string;
  text: string;
  speaker: string;
}

export interface VoiceSessionCallbacks {
  onStateChange: (state: VoiceState) => void;
  onTranscript?: (transcript: VoiceTranscript) => void;
  onPartialTranscript?: (text: string) => void;
  onAudioResponse?: (payload: VoiceAudioPayload) => void;
  onError?: (error: string) => void;
}

/**
 * Request a single-use, 60s voice session ticket from backend-api.
 */
export async function requestVoiceTicket(): Promise<VoiceTicketResponse> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('You must be logged in to use voice chat.');
  }

  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}/voice/ticket`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to get voice ticket (${response.status}): ${errorText}`);
  }

  return response.json();
}

/**
 * Manages the live WebSockets connection to conversational-agent.
 */
export class VoiceSession {
  private ws: WebSocket | null = null;
  private callbacks: VoiceSessionCallbacks;
  private isConnected = false;

  constructor(callbacks: VoiceSessionCallbacks) {
    this.callbacks = callbacks;
  }

  async start(mode: 'nomodal' | 'realtime' = 'nomodal'): Promise<void> {
    try {
      this.callbacks.onStateChange('connecting');
      let { ticket, voice_url } = await requestVoiceTicket();

      // Mobile IP resolution guard: If voice_url has localhost or 127.0.0.1,
      // replace with the actual host from EXPO_PUBLIC_API_URL so the phone reaches the PC!
      const apiBase = getApiBaseUrl();
      if (apiBase) {
        try {
          const parsedApi = new URL(apiBase);
          const parsedWs = new URL(voice_url);
          if (parsedWs.hostname === '127.0.0.1' || parsedWs.hostname === 'localhost') {
            parsedWs.hostname = parsedApi.hostname;
            voice_url = parsedWs.toString();
          }
        } catch {}
      }

      // Connect directly to conversational-agent with ticket
      const wsUrl = `${voice_url}?ticket=${encodeURIComponent(ticket)}&mode=${mode}`;
      console.log('[VoiceSession] Connecting to WebSocket:', wsUrl);
      const socket = new WebSocket(wsUrl);
      this.ws = socket;
      socket.binaryType = 'arraybuffer';

      socket.onopen = () => {
        this.isConnected = true;
        this.callbacks.onStateChange('listening');
      };

      socket.onmessage = (event) => {
        if (typeof event.data === 'string') {
          try {
            const data = jsonParseSafe(event.data);
            if (!data) return;

            switch (data.type) {
              case 'ready':
                this.callbacks.onStateChange('listening');
                break;
              case 'listening':
                this.callbacks.onStateChange('listening');
                break;
              case 'thinking':
                this.callbacks.onStateChange('thinking');
                break;
              case 'transcript':
                if (data.speaker && data.text) {
                  this.callbacks.onTranscript?.({
                    speaker: data.speaker,
                    text: data.text,
                  });
                }
                break;
              case 'audio':
                if (data.audio_url) {
                  let resolvedAudioUrl = data.audio_url;
                  const apiBase = getApiBaseUrl();
                  if (apiBase) {
                    try {
                      const parsedApi = new URL(apiBase);
                      const parsedAudio = new URL(resolvedAudioUrl);
                      if (parsedAudio.hostname === '127.0.0.1' || parsedAudio.hostname === 'localhost') {
                        parsedAudio.hostname = parsedApi.hostname;
                        resolvedAudioUrl = parsedAudio.toString();
                      }
                    } catch {}
                  }

                  if (data.speaker && data.text) {
                    this.callbacks.onTranscript?.({
                      speaker: data.speaker,
                      text: data.text,
                    });
                  }

                  this.callbacks.onAudioResponse?.({
                    audioUrl: resolvedAudioUrl,
                    text: data.text || '',
                    speaker: data.speaker || 'milo',
                  });
                }
                break;
              case 'partial_transcript':
                if (data.text) {
                  this.callbacks.onPartialTranscript?.(data.text);
                }
                break;
              case 'interrupt':
                // Barge-in: Milo was interrupted by user voice
                this.callbacks.onStateChange('listening');
                break;
              case 'error':
                this.callbacks.onError?.(data.message || 'Unknown voice error');
                this.callbacks.onStateChange('error');
                break;
            }
          } catch (e) {
            console.warn('[VoiceSession] Error parsing message:', e);
          }
        } else if (event.data instanceof ArrayBuffer) {
          // Milo speaking: Audio PCM chunks received from conversational-agent
          this.callbacks.onStateChange('speaking');
        }
      };

      socket.onerror = (err: any) => {
        console.warn('[VoiceSession] WebSocket error event:', err);
        const msg = err.message || 'Voice connection failed';
        this.callbacks.onError?.(msg);
        this.callbacks.onStateChange('error');
      };

      socket.onclose = (event) => {
        console.warn('[VoiceSession] WebSocket closed with code:', event.code, 'reason:', event.reason);
        this.isConnected = false;
        this.callbacks.onStateChange('idle');
      };
    } catch (err: any) {
      this.callbacks.onError?.(err.message || 'Failed to initialize voice session');
      this.callbacks.onStateChange('error');
    }
  }

  /**
   * Send binary PCM audio frames recorded from the phone microphone.
   */
  sendAudioChunk(chunk: ArrayBuffer): void {
    if (this.ws && this.isConnected && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(chunk);
    }
  }

  /**
   * Send base64-encoded audio recorded from the phone microphone.
   */
  sendAudioBase64(base64Data: string): void {
    if (this.ws && this.isConnected && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'audio', data: base64Data }));
    }
  }

  /**
   * Send text prompt directly over voice WebSocket.
   */
  sendTextPrompt(text: string): void {
    if (this.ws && this.isConnected && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'text_prompt', text }));
    }
  }

  /**
   * Request interruption (user pressed interrupt or spoke).
   */
  interrupt(): void {
    if (this.ws && this.isConnected && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'stop' }));
    }
  }

  stop(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.isConnected = false;
    this.callbacks.onStateChange('idle');
  }
}

function jsonParseSafe(str: string): any {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

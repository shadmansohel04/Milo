import { getAccessToken } from '@/context/auth';
import type { ChatApiResponse } from '@/components/chat/types';

const REQUEST_TIMEOUT_MS = 60_000;

export function getApiBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
}

export interface HistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatStreamCallbacks {
  onThinking?: () => void;
  onDelta?: (delta: string) => void;
  onDone?: (result: ChatApiResponse) => void;
  onError?: (error: Error) => void;
}

export interface ParsedEvent {
  event: string;
  data: string;
}

/**
 * Creates a stateful Server-Sent Events (SSE) stream parser.
 * Handles split chunks, multiline events, and dispatches completed events to onEvent.
 */
export function createSseParser(onEvent: (ev: ParsedEvent) => void) {
  let buffer = '';
  let currentEvent = 'message';
  let currentData = '';

  const processLine = (line: string) => {
    if (line.startsWith(':')) {
      return;
    }
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      const dataStr = line.slice(5).trim();
      currentData = currentData ? `${currentData}\n${dataStr}` : dataStr;
    } else if (line === '') {
      if (currentData) {
        onEvent({ event: currentEvent, data: currentData });
        currentEvent = 'message';
        currentData = '';
      }
    }
  };

  return {
    feed(chunk: string) {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        processLine(line);
      }
    },
    flush() {
      if (buffer.trim()) {
        const lines = buffer.split(/\r?\n/);
        buffer = '';
        for (const line of lines) {
          processLine(line);
        }
        if (currentData) {
          onEvent({ event: currentEvent, data: currentData });
          currentEvent = 'message';
          currentData = '';
        }
      }
    },
  };
}

/**
 * Send a message to Marty the AI Financial Advisor via Server-Sent Events (SSE).
 * Streams token deltas in real-time, with strict error propagation and no fallbacks.
 */
export async function streamChatMessage(
  message: string,
  history: HistoryItem[] = [],
  callbacks?: ChatStreamCallbacks,
): Promise<ChatApiResponse> {
  const token = await getAccessToken();
  const apiBaseUrl = getApiBaseUrl();

  if (!apiBaseUrl) {
    const error = new Error('Chat service URL is not configured (EXPO_PUBLIC_API_URL missing)');
    callbacks?.onError?.(error);
    throw error;
  }

  return new Promise<ChatApiResponse>(async (resolve, reject) => {
    let resolved = false;
    let accumulatedText = '';
    let finalActions: ChatApiResponse['actions'] = [];

    const handleEvent = (ev: ParsedEvent) => {
      try {
        const payload = JSON.parse(ev.data);
        if (ev.event === 'error' || payload.error) {
          const errMsg = payload.error || 'Server returned an error';
          const error = new Error(errMsg);
          if (!resolved) {
            resolved = true;
            callbacks?.onError?.(error);
            reject(error);
          }
          return;
        }

        if (ev.event === 'thinking' || payload.type === 'thinking') {
          callbacks?.onThinking?.();
        } else if (ev.event === 'delta' || payload.type === 'delta') {
          const delta = payload.text ?? '';
          accumulatedText += delta;
          callbacks?.onDelta?.(delta);
        } else if (ev.event === 'done' || payload.type === 'done') {
          const responseText = payload.response ?? accumulatedText;
          finalActions = payload.actions ?? [];
          const result: ChatApiResponse = {
            response: responseText,
            actions: finalActions,
          };
          if (!resolved) {
            resolved = true;
            callbacks?.onDone?.(result);
            resolve(result);
          }
        }
      } catch {
        if (ev.event === 'delta') {
          accumulatedText += ev.data;
          callbacks?.onDelta?.(ev.data);
        }
      }
    };

    const parser = createSseParser(handleEvent);

    // In React Native native environments (iOS / Android), use XMLHttpRequest for streaming SSE
    const isNativeMobile =
      typeof navigator !== 'undefined' &&
      (navigator as any).product === 'ReactNative' &&
      typeof XMLHttpRequest !== 'undefined';

    if (isNativeMobile) {
      try {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${apiBaseUrl}/chat`);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.setRequestHeader('Accept', 'text/event-stream');
        if (token) {
          xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        }
        xhr.timeout = REQUEST_TIMEOUT_MS;

        let seenIndex = 0;
        const processChunk = () => {
          const text = xhr.responseText || '';
          if (text.length > seenIndex) {
            const chunk = text.slice(seenIndex);
            seenIndex = text.length;
            parser.feed(chunk);
          }
        };

        xhr.onreadystatechange = () => {
          if (xhr.readyState === 3 || xhr.readyState === 4) {
            processChunk();
          }
          if (xhr.readyState === 4) {
            if (xhr.status >= 200 && xhr.status < 300) {
              parser.flush();
              if (!resolved) {
                resolved = true;
                const finalResult: ChatApiResponse = {
                  response: accumulatedText,
                  actions: finalActions,
                };
                callbacks?.onDone?.(finalResult);
                resolve(finalResult);
              }
            } else if (!resolved) {
              let errorDetail = xhr.statusText || `HTTP ${xhr.status}`;
              try {
                const errJson = JSON.parse(xhr.responseText);
                errorDetail = errJson.detail || errJson.error || errorDetail;
              } catch {
                if (xhr.responseText) errorDetail = xhr.responseText;
              }
              const error = new Error(`Chat error (${xhr.status}): ${errorDetail}`);
              resolved = true;
              callbacks?.onError?.(error);
              reject(error);
            }
          }
        };

        xhr.onprogress = () => {
          processChunk();
        };

        xhr.onerror = () => {
          if (!resolved) {
            resolved = true;
            const error = new Error('Network request failed connecting to chat service');
            callbacks?.onError?.(error);
            reject(error);
          }
        };

        xhr.ontimeout = () => {
          if (!resolved) {
            resolved = true;
            const error = new Error('Chat service request timed out');
            callbacks?.onError?.(error);
            reject(error);
          }
        };

        xhr.send(JSON.stringify({ message, history }));
      } catch (err: any) {
        if (!resolved) {
          resolved = true;
          const error = new Error(err?.message || 'Failed to dispatch chat request');
          callbacks?.onError?.(error);
          reject(error);
        }
      }
      return;
    }

    // Web and Node/Test environments use fetch with ReadableStream
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      const response = await fetch(`${apiBaseUrl}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ message, history }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        let errorDetail = `HTTP ${response.status} ${response.statusText}`;
        try {
          const errJson = await response.json();
          errorDetail = errJson.detail || errJson.error || errorDetail;
        } catch {
          const errText = await response.text();
          if (errText) errorDetail = errText;
        }
        const error = new Error(`Chat error (${response.status}): ${errorDetail}`);
        if (!resolved) {
          resolved = true;
          callbacks?.onError?.(error);
          reject(error);
        }
        return;
      }

      if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const textChunk = decoder.decode(value, { stream: true });
          parser.feed(textChunk);
        }

        parser.flush();

        if (!resolved) {
          resolved = true;
          const finalResult: ChatApiResponse = {
            response: accumulatedText,
            actions: finalActions,
          };
          callbacks?.onDone?.(finalResult);
          resolve(finalResult);
        }
        return;
      } else {
        const responseText = await response.text();
        parser.feed(responseText);
        parser.flush();
        if (!resolved) {
          resolved = true;
          const finalResult: ChatApiResponse = {
            response: accumulatedText,
            actions: finalActions,
          };
          callbacks?.onDone?.(finalResult);
          resolve(finalResult);
        }
        return;
      }
    } catch (err: any) {
      if (!resolved) {
        resolved = true;
        const error = new Error(err?.message || 'Network error connecting to chat service');
        callbacks?.onError?.(error);
        reject(error);
      }
    }
  });
}

/**
 * Convenience wrapper around streamChatMessage for non-streaming callers.
 */
export async function sendChatMessage(
  message: string,
  history: HistoryItem[] = [],
): Promise<ChatApiResponse> {
  return streamChatMessage(message, history);
}

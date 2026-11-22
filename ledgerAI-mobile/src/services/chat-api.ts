import { createParser, type EventSourceMessage } from 'eventsource-parser';
import { getAccessToken } from '@/context/auth';
import type { ChatApiResponse, ChatAction } from '@/components/chat/types';

const REQUEST_TIMEOUT_MS = 60_000;

export function getApiBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
}

export interface HistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export type ChatStreamEvent =
  | { type: 'thinking' }
  | { type: 'delta'; text: string }
  | { type: 'done'; response: string; actions: ChatAction[] };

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
 * Creates a Server-Sent Events (SSE) stream parser backed by eventsource-parser.
 */
export function createSseParser(onEvent: (ev: ParsedEvent) => void) {
  const parser = createParser({
    onEvent(event: EventSourceMessage) {
      onEvent({
        event: event.event ?? 'message',
        data: event.data,
      });
    },
  });

  return {
    feed(chunk: string) {
      parser.feed(chunk);
    },
    flush() {
      parser.feed('\n\n');
    },
  };
}

/**
 * Lightweight FIFO Async Queue to bridge push-based network stream events
 * to an AsyncIterable pull model without memory leaks or race conditions.
 */
class AsyncQueue<T> {
  private queue: T[] = [];
  private waiters: Array<{
    resolve: (result: IteratorResult<T>) => void;
    reject: (err: any) => void;
  }> = [];
  private error: Error | null = null;
  private closed = false;

  push(value: T) {
    if (this.closed) return;
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter.resolve({ value, done: false });
    } else {
      this.queue.push(value);
    }
  }

  fail(err: Error) {
    if (this.closed) return;
    this.closed = true;
    this.error = err;
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift()!;
      waiter.reject(err);
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift()!;
      waiter.resolve({ value: undefined as any, done: true });
    }
  }

  async next(): Promise<IteratorResult<T>> {
    if (this.error) {
      throw this.error;
    }
    if (this.queue.length > 0) {
      return { value: this.queue.shift()!, done: false };
    }
    if (this.closed) {
      return { value: undefined as any, done: true };
    }
    return new Promise<IteratorResult<T>>((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }

  [Symbol.asyncIterator]() {
    return this;
  }
}

function isReactNative(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    (navigator as any).product === 'ReactNative' &&
    typeof XMLHttpRequest !== 'undefined'
  );
}

/**
 * Native mobile React Native streaming via XMLHttpRequest onreadystatechange/onprogress.
 */
function readStreamWithXhr(
  url: string,
  headers: Record<string, string>,
  body: string,
  onChunk: (chunk: string) => void,
  signal?: AbortSignal,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let resolved = false;
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }
    xhr.timeout = timeoutMs;

    let seenIndex = 0;
    const processChunk = () => {
      const text = xhr.responseText || '';
      if (text.length > seenIndex) {
        const chunk = text.slice(seenIndex);
        seenIndex = text.length;
        onChunk(chunk);
      }
    };

    xhr.onreadystatechange = () => {
      if (xhr.readyState === 3 || xhr.readyState === 4) {
        processChunk();
      }
      if (xhr.readyState === 4) {
        if (resolved) return;
        resolved = true;
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          let errorDetail = xhr.statusText || `HTTP ${xhr.status}`;
          try {
            const errJson = JSON.parse(xhr.responseText);
            errorDetail = errJson.detail || errJson.error || errorDetail;
          } catch {
            if (xhr.responseText) errorDetail = xhr.responseText;
          }
          reject(new Error(`Chat error (${xhr.status}): ${errorDetail}`));
        }
      }
    };

    xhr.onprogress = processChunk;

    xhr.onerror = () => {
      if (resolved) return;
      resolved = true;
      reject(new Error('Network request failed connecting to chat service'));
    };

    xhr.ontimeout = () => {
      if (resolved) return;
      resolved = true;
      reject(new Error('Chat service request timed out'));
    };

    if (signal) {
      if (signal.aborted) {
        xhr.abort();
        reject(new Error('Request aborted'));
        return;
      }
      signal.addEventListener('abort', () => {
        xhr.abort();
        if (!resolved) {
          resolved = true;
          reject(new Error('Request aborted'));
        }
      });
    }

    try {
      xhr.send(body);
    } catch (err: any) {
      if (!resolved) {
        resolved = true;
        reject(new Error(err?.message || 'Failed to dispatch chat request'));
      }
    }
  });
}

/**
 * Standard Web / Modern Expo fetch streaming via ReadableStream reader.
 */
async function readStreamWithFetch(
  url: string,
  headers: Record<string, string>,
  body: string,
  onChunk: (chunk: string) => void,
  signal?: AbortSignal,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<void> {
  const controller = new AbortController();
  let didTimeout = false;
  const timeoutId = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  const abortHandler = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', abortHandler, { once: true });
    }
  }

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });

    if (!response.ok) {
      let errorDetail = `HTTP ${response.status} ${response.statusText}`.trim();
      try {
        const errJson = await response.json();
        errorDetail = errJson.detail || errJson.error || errorDetail;
      } catch {
        const errText = await response.text();
        if (errText) errorDetail = errText;
      }
      throw new Error(`Chat error (${response.status}): ${errorDetail}`);
    }

    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          onChunk(decoder.decode(value, { stream: true }));
        }
      } finally {
        reader.releaseLock();
      }
    } else {
      const text = await response.text();
      onChunk(text);
    }
  } catch (err: any) {
    if (didTimeout) {
      throw new Error('Chat service request timed out');
    }
    if (err.message && err.message.startsWith('Chat error (')) {
      throw err;
    }
    throw new Error(err?.message || 'Network error connecting to chat service');
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', abortHandler);
    }
  }
}

/**
 * Dispatches the HTTP request using the appropriate platform transport.
 */
function readStream(
  url: string,
  headers: Record<string, string>,
  body: string,
  onChunk: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (isReactNative()) {
    return readStreamWithXhr(url, headers, body, onChunk, signal);
  }
  return readStreamWithFetch(url, headers, body, onChunk, signal);
}

/**
 * Async Generator yielding typed chat events as they arrive from Milo.
 */
export async function* streamChatEvents(
  message: string,
  history: HistoryItem[] = [],
  signal?: AbortSignal,
): AsyncGenerator<ChatStreamEvent, ChatApiResponse, void> {
  const token = await getAccessToken();
  const apiBaseUrl = getApiBaseUrl();

  if (!apiBaseUrl) {
    throw new Error('Chat service URL is not configured (EXPO_PUBLIC_API_URL missing)');
  }

  const queue = new AsyncQueue<ChatStreamEvent>();
  let accumulatedText = '';
  let finalActions: ChatAction[] = [];
  let hasDone = false;

  const parser = createParser({
    onEvent(ev: EventSourceMessage) {
      try {
        const payload = JSON.parse(ev.data);
        if (ev.event === 'error' || payload.error) {
          queue.fail(new Error(payload.error || 'Server returned an error'));
          return;
        }

        if (ev.event === 'thinking' || payload.type === 'thinking') {
          queue.push({ type: 'thinking' });
        } else if (ev.event === 'delta' || payload.type === 'delta') {
          const delta = payload.text ?? '';
          accumulatedText += delta;
          queue.push({ type: 'delta', text: delta });
        } else if (ev.event === 'done' || payload.type === 'done') {
          hasDone = true;
          accumulatedText = payload.response ?? accumulatedText;
          finalActions = payload.actions ?? [];
          queue.push({ type: 'done', response: accumulatedText, actions: finalActions });
        }
      } catch {
        if (ev.event === 'delta') {
          accumulatedText += ev.data;
          queue.push({ type: 'delta', text: ev.data });
        }
      }
    },
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept': 'text/event-stream',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const body = JSON.stringify({ message, history });

  readStream(
    `${apiBaseUrl}/chat`,
    headers,
    body,
    (chunk) => parser.feed(chunk),
    signal,
  )
    .then(() => {
      parser.feed('\n\n');
      if (!hasDone) {
        queue.push({ type: 'done', response: accumulatedText, actions: finalActions });
      }
      queue.close();
    })
    .catch((err) => {
      queue.fail(err);
    });

  for await (const event of queue) {
    yield event;
  }

  return {
    response: accumulatedText,
    actions: finalActions,
  };
}

/**
 * Send a message to Milo the AI Financial Advisor via Server-Sent Events (SSE).
 * Streams token deltas in real-time, supporting callbacks and returning a promise of ChatApiResponse.
 */
export async function streamChatMessage(
  message: string,
  history: HistoryItem[] = [],
  callbacks?: ChatStreamCallbacks,
  signal?: AbortSignal,
): Promise<ChatApiResponse> {
  try {
    let finalResult: ChatApiResponse = { response: '', actions: [] };
    for await (const event of streamChatEvents(message, history, signal)) {
      if (event.type === 'thinking') {
        callbacks?.onThinking?.();
      } else if (event.type === 'delta') {
        callbacks?.onDelta?.(event.text);
      } else if (event.type === 'done') {
        finalResult = { response: event.response, actions: event.actions };
      }
    }
    callbacks?.onDone?.(finalResult);
    return finalResult;
  } catch (err: any) {
    callbacks?.onError?.(err);
    throw err;
  }
}

/**
 * Convenience wrapper around streamChatMessage for non-streaming callers.
 */
export async function sendChatMessage(
  message: string,
  history: HistoryItem[] = [],
  signal?: AbortSignal,
): Promise<ChatApiResponse> {
  return streamChatMessage(message, history, undefined, signal);
}

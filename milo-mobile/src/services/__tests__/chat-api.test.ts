import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { streamChatMessage, sendChatMessage, createSseParser, streamChatEvents } from '../chat-api';

vi.mock('@/context/auth', () => ({
  getAccessToken: vi.fn().mockResolvedValue('test-bearer-token'),
}));

function createMockSseResponse(chunks: string[], status = 200, statusText = 'OK') {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    statusText,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('chat-api createSseParser', () => {
  it('parses delta and done SSE events correctly', () => {
    const events: Array<{ event: string; data: string }> = [];
    const parser = createSseParser((ev) => events.push(ev));

    parser.feed('event: delta\ndata: {"text": "Hello"}\n\nevent: done\ndata: {"response": "Hello"}\n\n');

    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ event: 'delta', data: '{"text": "Hello"}' });
    expect(events[1]).toEqual({ event: 'done', data: '{"response": "Hello"}' });
  });

  it('keeps incomplete trailing data across chunks and flushes', () => {
    const events: Array<{ event: string; data: string }> = [];
    const parser = createSseParser((ev) => events.push(ev));

    parser.feed('event: delta\ndata: {"text": "Hel');
    expect(events).toHaveLength(0);

    parser.feed('lo"}\n\n');
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ event: 'delta', data: '{"text": "Hello"}' });
  });

  it('flushes incomplete trailing event with data even without trailing empty line', () => {
    const events: Array<{ event: string; data: string }> = [];
    const parser = createSseParser((ev) => events.push(ev));

    parser.feed('event: done\ndata: {"response": "All set"}');
    expect(events).toHaveLength(0);

    parser.flush();
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ event: 'done', data: '{"response": "All set"}' });
  });

  it('ignores SSE ping comments', () => {
    const events: Array<{ event: string; data: string }> = [];
    const parser = createSseParser((ev) => events.push(ev));

    parser.feed(': ping - 12345\n\nevent: delta\ndata: {"text": "Hi"}\n\n');
    expect(events).toHaveLength(1);
    expect(events[0].event).toBe('delta');
  });
});

describe('streamChatMessage & sendChatMessage SSE service', () => {
  const originalEnv = process.env.EXPO_PUBLIC_API_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.EXPO_PUBLIC_API_URL = 'http://test-api.milo.local';
  });

  afterEach(() => {
    process.env.EXPO_PUBLIC_API_URL = originalEnv;
    vi.restoreAllMocks();
  });

  it('streams delta tokens in real-time and completes with actions', async () => {
    const deltas: string[] = [];
    const chunks = [
      'event: delta\ndata: {"text": "Your net worth "}\n\n',
      'event: delta\ndata: {"text": "is $12,500.50."}\n\n',
      'event: done\ndata: {"response": "Your net worth is $12,500.50.", "actions": [{"label": "View Budgets", "action": "navigate", "target": "/(app)/budgets"}]}\n\n',
    ];

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(createMockSseResponse(chunks));

    let doneResult: any = null;
    const result = await streamChatMessage('What is my net worth?', [], {
      onDelta: (d) => deltas.push(d),
      onDone: (res) => {
        doneResult = res;
      },
    });

    expect(deltas).toEqual(['Your net worth ', 'is $12,500.50.']);
    expect(result.response).toBe('Your net worth is $12,500.50.');
    expect(result.actions).toHaveLength(1);
    expect(result.actions?.[0].label).toBe('View Budgets');
    expect(doneResult).toEqual(result);
  });

  it('streamChatEvents yields typed events sequentially via async iteration', async () => {
    const chunks = [
      'event: thinking\ndata: {"status": "thinking"}\n\n',
      'event: delta\ndata: {"text": "Budget "}\n\n',
      'event: delta\ndata: {"text": "update."}\n\n',
      'event: done\ndata: {"response": "Budget update.", "actions": []}\n\n',
    ];

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(createMockSseResponse(chunks));

    const events: any[] = [];
    for await (const ev of streamChatEvents('Update?')) {
      events.push(ev);
    }

    expect(events).toEqual([
      { type: 'thinking' },
      { type: 'delta', text: 'Budget ' },
      { type: 'delta', text: 'update.' },
      { type: 'done', response: 'Budget update.', actions: [] },
    ]);
  });

  it('throws descriptive error if EXPO_PUBLIC_API_URL is missing', async () => {
    delete process.env.EXPO_PUBLIC_API_URL;

    await expect(streamChatMessage('Hello')).rejects.toThrow(
      'Chat service URL is not configured (EXPO_PUBLIC_API_URL missing)',
    );
  });

  it('propagates HTTP error when backend returns non-200 with error detail', async () => {
    const errorResponse = new Response(
      JSON.stringify({ detail: 'Conversational agent service is unavailable at http://127.0.0.1:8001' }),
      { status: 502, statusText: 'Bad Gateway' },
    );
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(errorResponse);

    let errorCaught: any = null;
    await expect(
      streamChatMessage('Hello', [], {
        onError: (err) => {
          errorCaught = err;
        },
      }),
    ).rejects.toThrow('Chat error (502): Conversational agent service is unavailable at http://127.0.0.1:8001');

    expect(errorCaught?.message).toContain('Conversational agent service is unavailable');
  });

  it('propagates SSE event: error directly to caller and onError callback', async () => {
    const chunks = [
      'event: error\ndata: {"error": "Agent error: Model rate limit exceeded"}\n\n',
    ];
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(createMockSseResponse(chunks));

    let errorCaught: any = null;
    await expect(
      streamChatMessage('Hello', [], {
        onError: (err) => {
          errorCaught = err;
        },
      }),
    ).rejects.toThrow('Agent error: Model rate limit exceeded');

    expect(errorCaught?.message).toBe('Agent error: Model rate limit exceeded');
  });

  it('streams via XMLHttpRequest when in React Native mobile environment', async () => {
    // Mock navigator.product as 'ReactNative'
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: { product: 'ReactNative' },
      configurable: true,
      writable: true,
    });

    class MockXMLHttpRequest {
      open = vi.fn();
      setRequestHeader = vi.fn();
      timeout = 0;
      status = 200;
      statusText = 'OK';
      readyState = 1;
      responseText = '';
      onreadystatechange: (() => void) | null = null;
      onprogress: (() => void) | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      ontimeout: (() => void) | null = null;

      send = vi.fn(() => {
        // Step 1: readyState 3 with first chunk
        this.readyState = 3;
        this.responseText = 'event: delta\ndata: {"text": "Hello "}\n\n';
        this.onreadystatechange?.();

        // Step 2: readyState 3 with second chunk
        this.responseText += 'event: delta\ndata: {"text": "there!"}\n\n';
        this.onreadystatechange?.();

        // Step 3: readyState 4 with done event
        this.readyState = 4;
        this.responseText += 'event: done\ndata: {"response": "Hello there!", "actions": []}\n\n';
        this.onreadystatechange?.();
      });
    }

    const originalXHR = (globalThis as any).XMLHttpRequest;
    (globalThis as any).XMLHttpRequest = MockXMLHttpRequest;

    try {
      const deltas: string[] = [];
      const result = await streamChatMessage('Hi', [], {
        onDelta: (d) => deltas.push(d),
      });

      expect(deltas).toEqual(['Hello ', 'there!']);
      expect(result.response).toBe('Hello there!');
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true,
        writable: true,
      });
      (globalThis as any).XMLHttpRequest = originalXHR;
    }
  });

  it('sendChatMessage works as convenience wrapper returning full response', async () => {
    const chunks = [
      'event: delta\ndata: {"text": "Budget is good"}\n\n',
      'event: done\ndata: {"response": "Budget is good", "actions": []}\n\n',
    ];
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(createMockSseResponse(chunks));

    const result = await sendChatMessage('How are budgets?');
    expect(result.response).toBe('Budget is good');
    expect(result.actions).toEqual([]);
  });
});

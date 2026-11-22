import { describe, it, expect } from 'vitest';
import { AsyncQueue } from '../async-queue';

describe('AsyncQueue', () => {
  it('yields queued items in FIFO order', async () => {
    const queue = new AsyncQueue<number>();
    queue.push(1);
    queue.push(2);
    queue.push(3);
    queue.close();

    const results: number[] = [];
    for await (const item of queue) {
      results.push(item);
    }

    expect(results).toEqual([1, 2, 3]);
  });

  it('handles items pushed asynchronously while consumer is waiting', async () => {
    const queue = new AsyncQueue<string>();
    const results: string[] = [];

    setTimeout(() => queue.push('first'), 10);
    setTimeout(() => queue.push('second'), 20);
    setTimeout(() => queue.close(), 30);

    for await (const item of queue) {
      results.push(item);
    }

    expect(results).toEqual(['first', 'second']);
  });

  it('propagates errors to the consumer immediately', async () => {
    const queue = new AsyncQueue<string>();
    queue.fail(new Error('Network drop'));

    await expect(async () => {
      for await (const _ of queue) {
        // unreachable
      }
    }).rejects.toThrow('Network drop');
  });

  it('rejects pending waiter when failed mid-stream', async () => {
    const queue = new AsyncQueue<string>();
    setTimeout(() => queue.push('chunk'), 10);
    setTimeout(() => queue.fail(new Error('Stream aborted')), 20);

    const received: string[] = [];
    await expect(async () => {
      for await (const item of queue) {
        received.push(item);
      }
    }).rejects.toThrow('Stream aborted');

    expect(received).toEqual(['chunk']);
  });
});

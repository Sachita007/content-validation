import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Logger } from '@media/logger';
import type { JobDetail } from '@media/shared';
import { formatServerSentEvent, streamJobUpdates, type ServerSentEventWriter } from '../src/services/jobUpdateStream';

describe('job update SSE stream', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats server-sent events with JSON data', () => {
    expect(formatServerSentEvent('job.updated', { ok: true }, 'event-1')).toBe(
      'id: event-1\nevent: job.updated\ndata: {"ok":true}\n\n'
    );
  });

  it('strips newline characters from server-sent event ids', () => {
    const event = formatServerSentEvent('job.updated', { ok: true }, 'safe\nretry: 1\rid: bad');

    expect(event).toContain('id: saferetry: 1id: bad\n');
    expect(event).not.toContain('\nretry: 1');
  });

  it('sends an initial terminal job event and closes', async () => {
    const writer = new TestSseWriter();

    await streamJobUpdates({
      userId: 'user-1',
      jobId: 'job-1',
      loadJob: async () => createJob({ status: 'completed' }),
      writer,
      logger: createSilentLogger(),
      options: createOptions()
    });

    expect(writer.opened).toBe(true);
    expect(writer.closed).toBe(true);
    expect(writer.chunks).toHaveLength(2);
    expect(writer.chunks[0]).toBe('retry: 5000\n\n');
    expect(writer.chunks[1]).toContain('event: job.updated');
    expect(writer.chunks[1]).toContain('"status":"completed"');
  });

  it('suppresses unchanged poll snapshots and closes after a terminal update', async () => {
    vi.useFakeTimers();
    const writer = new TestSseWriter();
    const snapshots = [
      createJob({ status: 'processing', updatedAt: '2026-06-21T00:00:00.000Z' }),
      createJob({ status: 'processing', updatedAt: '2026-06-21T00:00:00.000Z' }),
      createJob({ status: 'completed', updatedAt: '2026-06-21T00:00:02.000Z' })
    ];
    let nextSnapshot = 0;

    const stream = streamJobUpdates({
      userId: 'user-1',
      jobId: 'job-1',
      loadJob: async () => snapshots[Math.min(nextSnapshot++, snapshots.length - 1)]!,
      writer,
      logger: createSilentLogger(),
      options: createOptions({ pollIntervalMs: 1000, heartbeatIntervalMs: 10000 })
    });

    await Promise.resolve();
    expect(writer.chunks.filter((chunk) => chunk.includes('event: job.updated'))).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(writer.chunks.filter((chunk) => chunk.includes('event: job.updated'))).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1000);
    await stream;

    expect(writer.closed).toBe(true);
    expect(writer.chunks.filter((chunk) => chunk.includes('event: job.updated'))).toHaveLength(2);
    expect(writer.chunks.at(-1)).toContain('"status":"completed"');
  });

  it('does not start overlapping polls when a poll is still in flight', async () => {
    vi.useFakeTimers();
    const writer = new TestSseWriter();
    const deferredPoll = createDeferred<JobDetail>();
    let calls = 0;

    const stream = streamJobUpdates({
      userId: 'user-1',
      jobId: 'job-1',
      loadJob: () => {
        calls += 1;
        if (calls === 1) {
          return Promise.resolve(createJob({ status: 'processing' }));
        }

        return deferredPoll.promise;
      },
      writer,
      logger: createSilentLogger(),
      options: createOptions({ pollIntervalMs: 1000 })
    });

    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toBe(2);

    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toBe(2);

    deferredPoll.resolve(createJob({ status: 'completed', updatedAt: '2026-06-21T00:00:02.000Z' }));
    await stream;

    expect(writer.closed).toBe(true);
    expect(writer.chunks.filter((chunk) => chunk.includes('event: job.updated'))).toHaveLength(2);
  });

  it('sends an error event and closes when polling fails after the stream opens', async () => {
    vi.useFakeTimers();
    const writer = new TestSseWriter();
    let calls = 0;

    const stream = streamJobUpdates({
      userId: 'user-1',
      jobId: 'job-1',
      loadJob: async () => {
        calls += 1;
        if (calls === 1) {
          return createJob({ status: 'processing' });
        }

        throw new Error('database unavailable');
      },
      writer,
      logger: createSilentLogger(),
      options: createOptions({ pollIntervalMs: 1000 })
    });

    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1000);
    await stream;

    expect(writer.closed).toBe(true);
    expect(writer.chunks.at(-1)).toContain('event: job.error');
  });
});

class TestSseWriter implements ServerSentEventWriter {
  readonly chunks: string[] = [];
  private closeListeners: Array<() => void> = [];
  opened = false;
  closed = false;

  open(): void {
    this.opened = true;
  }

  write(chunk: string): void {
    this.chunks.push(chunk);
  }

  close(): void {
    this.closed = true;
  }

  onClose(listener: () => void): void {
    this.closeListeners.push(listener);
  }

  triggerClientClose(): void {
    for (const listener of this.closeListeners) {
      listener();
    }
  }
}

function createOptions(overrides: Partial<Parameters<typeof streamJobUpdates>[0]['options']> = {}) {
  return {
    pollIntervalMs: 1000,
    heartbeatIntervalMs: 15000,
    clientRetryMs: 5000,
    ...overrides
  };
}

function createDeferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });

  return { promise, resolve };
}

function createSilentLogger(): Logger {
  const logger: Logger = {
    debug() {},
    info() {},
    warn() {},
    error() {},
    child() {
      return logger;
    }
  };

  return logger;
}

function createJob(overrides: Partial<JobDetail> = {}): JobDetail {
  return {
    id: 'job-1',
    status: 'queued',
    originalFilename: 'image.png',
    mimeType: 'image/png',
    sizeBytes: 123,
    flagged: false,
    createdAt: '2026-06-21T00:00:00.000Z',
    updatedAt: '2026-06-21T00:00:00.000Z',
    result: null,
    lastErrorCode: null,
    lastErrorMessage: null,
    attemptCount: 0,
    ...overrides
  };
}

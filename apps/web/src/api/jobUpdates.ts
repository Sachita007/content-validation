import type { JobDetail } from '@media/shared';
import { ApiError, getJobUpdatesUrl } from './client';

export type JobUpdateHandlers = {
  onUpdate(job: JobDetail): void;
  onError(error: Error): void;
  signal: AbortSignal;
};

export type ParsedSseEvent = {
  event: string;
  data: string;
};

export async function streamJobUpdates(accessToken: string, jobId: string, handlers: JobUpdateHandlers): Promise<void> {
  try {
    const response = await fetch(getJobUpdatesUrl(jobId), {
      credentials: 'include',
      headers: {
        Accept: 'text/event-stream',
        Authorization: `Bearer ${accessToken}`
      },
      signal: handlers.signal
    });

    if (!response.ok) {
      throw new ApiError(response.status, 'job_updates_failed', `Job updates failed with HTTP ${response.status}`);
    }

    if (!response.body) {
      throw new ApiError(0, 'job_updates_unavailable', 'This browser cannot stream job updates');
    }

    await readEventStream(response.body, (event) => {
      if (event.event === 'job.updated') {
        handlers.onUpdate(parseJobUpdatedEvent(event.data));
        return;
      }

      if (event.event === 'job.error') {
        handlers.onError(new Error('Job update stream failed'));
      }
    }, handlers.signal);
  } catch (error) {
    if (isAbortError(error)) {
      return;
    }

    handlers.onError(error instanceof Error ? error : new Error('Job update stream failed'));
  }
}

export async function readEventStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: ParsedSseEvent) => void,
  signal: AbortSignal
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      buffer = drainSseBuffer(buffer, onEvent);
    }

    buffer += decoder.decode();
    drainSseBuffer(`${buffer}\n\n`, onEvent);
  } finally {
    reader.releaseLock();
  }
}

export function drainSseBuffer(buffer: string, onEvent: (event: ParsedSseEvent) => void): string {
  let remaining = buffer;

  while (true) {
    const separatorIndex = findEventSeparator(remaining);
    if (separatorIndex === -1) {
      return remaining;
    }

    const rawEvent = remaining.slice(0, separatorIndex.index);
    remaining = remaining.slice(separatorIndex.index + separatorIndex.length);
    const event = parseSseEvent(rawEvent);

    if (event) {
      onEvent(event);
    }
  }
}

export function parseSseEvent(rawEvent: string): ParsedSseEvent | null {
  let event = 'message';
  const dataLines: string[] = [];

  for (const line of rawEvent.split(/\r\n|\r|\n/)) {
    if (!line || line.startsWith(':')) {
      continue;
    }

    const separatorIndex = line.indexOf(':');
    const field = separatorIndex === -1 ? line : line.slice(0, separatorIndex);
    const value = separatorIndex === -1 ? '' : line.slice(separatorIndex + 1).replace(/^ /, '');

    if (field === 'event') {
      event = value;
      continue;
    }

    if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  return {
    event,
    data: dataLines.join('\n')
  };
}

function parseJobUpdatedEvent(data: string): JobDetail {
  const parsed = JSON.parse(data) as unknown;

  if (!isJobUpdatedPayload(parsed)) {
    throw new Error('Job update payload was malformed');
  }

  return parsed.job;
}

function findEventSeparator(value: string): { index: number; length: number } | -1 {
  const lf = value.indexOf('\n\n');
  const crlf = value.indexOf('\r\n\r\n');

  if (lf === -1) {
    return crlf === -1 ? -1 : { index: crlf, length: 4 };
  }

  if (crlf === -1 || lf < crlf) {
    return { index: lf, length: 2 };
  }

  return { index: crlf, length: 4 };
}

function isJobUpdatedPayload(value: unknown): value is { job: JobDetail } {
  return typeof value === 'object' && value !== null && 'job' in value && typeof value.job === 'object' && value.job !== null;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

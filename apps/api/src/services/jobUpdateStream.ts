import type { Logger } from '@media/logger';
import type { JobDetail } from '@media/shared';

export type JobUpdateStreamOptions = {
  pollIntervalMs: number;
  heartbeatIntervalMs: number;
  clientRetryMs: number;
};

export type JobUpdateStreamInput = {
  userId: string;
  jobId: string;
  loadJob: () => Promise<JobDetail>;
  writer: ServerSentEventWriter;
  logger: Logger;
  options: JobUpdateStreamOptions;
};

export type ServerSentEventWriter = {
  open(): void;
  write(chunk: string): void;
  close(): void;
  onClose(listener: () => void): void;
};

export async function streamJobUpdates(input: JobUpdateStreamInput): Promise<void> {
  const initialJob = await input.loadJob();
  let lastEventKey = getJobEventKey(initialJob);
  let closed = false;
  let pollTimer: NodeJS.Timeout | undefined;
  let heartbeatTimer: NodeJS.Timeout | undefined;

  input.writer.open();
  input.writer.write(`retry: ${input.options.clientRetryMs}\n\n`);
  input.writer.write(formatServerSentEvent('job.updated', { job: initialJob }, getJobEventId(initialJob)));

  if (isTerminalJob(initialJob)) {
    input.writer.close();
    return;
  }

  await new Promise<void>((resolve) => {
    const close = () => {
      if (closed) {
        return;
      }

      closed = true;
      clearTimeout(pollTimer);
      clearInterval(heartbeatTimer);
      input.writer.close();
      resolve();
    };

    input.writer.onClose(close);

    const scheduleNextPoll = () => {
      pollTimer = setTimeout(() => {
        void pollOnce();
      }, input.options.pollIntervalMs);
    };

    const pollOnce = async () => {
      try {
        const job = await input.loadJob();
        if (closed) {
          return;
        }

        const eventKey = getJobEventKey(job);

        if (eventKey !== lastEventKey) {
          lastEventKey = eventKey;
          input.writer.write(formatServerSentEvent('job.updated', { job }, getJobEventId(job)));
        }

        if (isTerminalJob(job)) {
          close();
          return;
        }

        scheduleNextPoll();
      } catch (error) {
        if (closed) {
          return;
        }

        input.logger.error('jobs.updates_stream.poll_failed', {
          userId: input.userId,
          jobId: input.jobId,
          err: error
        });
        input.writer.write(formatServerSentEvent('job.error', { message: 'Job update stream failed' }));
        close();
      }
    };

    scheduleNextPoll();

    heartbeatTimer = setInterval(() => {
      input.writer.write(': keep-alive\n\n');
    }, input.options.heartbeatIntervalMs);
  });
}

export function formatServerSentEvent(event: string, data: unknown, id?: string): string {
  const lines: string[] = [];

  if (id) {
    lines.push(`id: ${sanitizeServerSentEventField(id)}`);
  }

  lines.push(`event: ${event}`);

  for (const line of JSON.stringify(data).split(/\r\n|\r|\n/)) {
    lines.push(`data: ${line}`);
  }

  return `${lines.join('\n')}\n\n`;
}

function getJobEventKey(job: JobDetail): string {
  return JSON.stringify([
    job.id,
    job.status,
    job.updatedAt,
    job.attemptCount,
    job.lastErrorCode,
    job.lastErrorMessage,
    job.result
  ]);
}

function getJobEventId(job: JobDetail): string {
  return `${job.id}-${job.status}-${Date.parse(job.updatedAt)}-${job.attemptCount}`;
}

function sanitizeServerSentEventField(value: string): string {
  return value.replaceAll('\0', '').replaceAll('\r', '').replaceAll('\n', '');
}

function isTerminalJob(job: JobDetail): boolean {
  return job.status === 'completed' || job.status === 'failed';
}

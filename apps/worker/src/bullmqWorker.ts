import { UnrecoverableError, Worker, type Job } from 'bullmq';
import type { Logger } from '@media/logger';
import {
  IMAGE_PROCESSING_JOB_NAME,
  IMAGE_PROCESSING_QUEUE_NAME,
  type ImageProcessingJobPayload
} from '@media/queue';
import type { ImageProcessingService } from './processing/service.js';

export type BullMqWorkerConfig = {
  redisUrl: string;
  concurrency: number;
};

export function createImageProcessingBullMqWorker(
  service: ImageProcessingService,
  config: BullMqWorkerConfig,
  logger: Logger
): Worker<ImageProcessingJobPayload, void, typeof IMAGE_PROCESSING_JOB_NAME> {
  const worker = new Worker<ImageProcessingJobPayload, void, typeof IMAGE_PROCESSING_JOB_NAME>(
    IMAGE_PROCESSING_QUEUE_NAME,
    async (job) => {
      assertImageProcessingJob(job);
      const outcome = await service.processImageJob(job.data, {
        attemptsMade: job.attemptsMade,
        maxAttempts: getMaxAttempts(job)
      });
      if (outcome.status === 'failed') {
        throw new UnrecoverableError(outcome.error.message);
      }
    },
    {
      connection: {
        url: config.redisUrl,
        maxRetriesPerRequest: null
      },
      concurrency: config.concurrency
    }
  );

  worker.on('completed', (job) => {
    logger.info('worker.queue_job_completed', {
      queueJobId: String(job.id),
      jobId: job.data.jobId
    });
  });

  worker.on('failed', (job, error) => {
    logger.warn('worker.queue_job_failed', {
      queueJobId: job?.id ? String(job.id) : null,
      jobId: getJobIdForLog(job),
      error
    });
  });

  worker.on('error', (error) => {
    logger.error('worker.queue_error', { error });
  });

  return worker;
}

function assertImageProcessingJob(job: Job<ImageProcessingJobPayload, void, string>): asserts job is Job<
  ImageProcessingJobPayload,
  void,
  typeof IMAGE_PROCESSING_JOB_NAME
> {
  if (job.name !== IMAGE_PROCESSING_JOB_NAME) {
    throw new UnrecoverableError(`Unsupported worker job name: ${job.name}`);
  }

  if (!isImageProcessingJobPayload(job.data)) {
    throw new UnrecoverableError(`Invalid process-image payload for queue job ${String(job.id)}: jobId is required`);
  }
}

function getMaxAttempts(job: Job<ImageProcessingJobPayload, void, string>): number {
  return typeof job.opts.attempts === 'number' && job.opts.attempts > 0 ? job.opts.attempts : 1;
}

function isImageProcessingJobPayload(value: unknown): value is ImageProcessingJobPayload {
  return typeof value === 'object' && value !== null && 'jobId' in value && typeof value.jobId === 'string' && value.jobId.length > 0;
}

function getJobIdForLog(job: Job<ImageProcessingJobPayload, void, string> | undefined): string | null {
  return isImageProcessingJobPayload(job?.data) ? job.data.jobId : null;
}

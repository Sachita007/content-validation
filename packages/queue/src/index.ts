import { randomUUID } from 'node:crypto';
import { Queue, type JobsOptions } from 'bullmq';

export const IMAGE_PROCESSING_QUEUE_NAME = 'image-processing' as const;
export const IMAGE_PROCESSING_JOB_NAME = 'process-image' as const;

export type ImageProcessingJobPayload = {
  jobId: string;
};

export type QueueConfig = {
  redisUrl: string;
  attempts: number;
  backoffDelayMs: number;
  removeOnCompleteCount: number;
  removeOnFailCount: number;
};

export type EnqueuedJob = {
  queueJobId: string;
};

export type ImageProcessingQueue = {
  enqueueImageProcessingJob(jobId: string): Promise<EnqueuedJob>;
  close(): Promise<void>;
};

export function createImageProcessingQueue(config: QueueConfig): ImageProcessingQueue {
  const queue = new Queue<ImageProcessingJobPayload, void, typeof IMAGE_PROCESSING_JOB_NAME>(
    IMAGE_PROCESSING_QUEUE_NAME,
    {
      connection: {
        url: config.redisUrl,
        maxRetriesPerRequest: null
      }
    }
  );

  return {
    async enqueueImageProcessingJob(jobId) {
      const options: JobsOptions = {
        jobId: `${jobId}-${randomUUID()}`,
        attempts: config.attempts,
        backoff: {
          type: 'exponential',
          delay: config.backoffDelayMs
        },
        removeOnComplete: {
          count: config.removeOnCompleteCount
        },
        removeOnFail: {
          count: config.removeOnFailCount
        }
      };
      const job = await queue.add(IMAGE_PROCESSING_JOB_NAME, { jobId }, options);

      return {
        queueJobId: String(job.id)
      };
    },

    close() {
      return queue.close();
    }
  };
}

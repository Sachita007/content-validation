import { JobStatus as DatabaseJobStatus } from '@media/database';
import type { Logger } from '@media/logger';
import type { EnqueuedJob } from '@media/queue';
import type { ObjectStorage } from '@media/storage';
import {
  isAllowedImageMimeType,
  type AllowedImageMimeType,
  type JobDetail,
  type JobResult,
  type JobStatus,
  type JobSummary,
  type LabelResult,
  type SafetyCategory,
  type SafetyLikelihood,
  type SafetyResult
} from '@media/shared';
import { AppError } from '../errors/appError.js';
import type { JobRecord, JobRepository } from '../repositories/jobRepository.js';

const SAFETY_CATEGORIES = ['adult', 'spoof', 'medical', 'violence', 'racy'] as const satisfies readonly SafetyCategory[];
const SAFETY_LIKELIHOODS = [
  'UNKNOWN',
  'VERY_UNLIKELY',
  'UNLIKELY',
  'POSSIBLE',
  'LIKELY',
  'VERY_LIKELY'
] as const satisfies readonly SafetyLikelihood[];

export type ListJobsInput = {
  limit: number;
};

export type JobFileResponse = {
  url: string;
  mediaFile: {
    mediaFileId: string;
    originalFilename: string;
    mimeType: AllowedImageMimeType;
    sizeBytes: number;
    checksum: string | null;
    createdAt: string;
  };
};

export type RetryJobResponse = {
  jobId: string;
  status: JobStatus;
};

export type JobQueuePort = {
  enqueueImageProcessingJob(jobId: string): Promise<EnqueuedJob>;
};

export class JobService {
  constructor(
    private readonly repository: JobRepositoryPort,
    private readonly storage: ObjectStorage,
    private readonly queue: JobQueuePort,
    private readonly logger: Logger
  ) {}

  async listJobs(userId: string, input: ListJobsInput): Promise<JobSummary[]> {
    const jobs = await this.repository.listJobsForUser(userId, input.limit);
    return jobs.map(toJobSummary);
  }

  async getJobDetail(userId: string, jobId: string): Promise<JobDetail> {
    const job = await this.findOwnedJob(userId, jobId);
    return toJobDetail(job);
  }

  async getJobResult(userId: string, jobId: string): Promise<JobResult> {
    const job = await this.findOwnedJob(userId, jobId);

    if (!job.result) {
      throw new AppError(404, 'job_result_not_found', 'Job result is not available');
    }

    return toJobResult(job.result);
  }

  async getJobFile(userId: string, jobId: string): Promise<JobFileResponse> {
    const job = await this.findOwnedJob(userId, jobId);
    const url = await this.storage.getSignedReadUrl(job.mediaFile.storageKey);

    return {
      url,
      mediaFile: {
        mediaFileId: job.mediaFile.id,
        originalFilename: job.mediaFile.originalFilename,
        mimeType: toAllowedMimeType(job.mediaFile.mimeType),
        sizeBytes: job.mediaFile.sizeBytes,
        checksum: job.mediaFile.checksum,
        createdAt: job.mediaFile.createdAt.toISOString()
      }
    };
  }

  async retryJob(userId: string, jobId: string): Promise<RetryJobResponse> {
    const job = await this.findOwnedJob(userId, jobId);

    if (job.status !== DatabaseJobStatus.failed) {
      throw new AppError(409, 'job_not_retryable', 'Only failed jobs can be retried');
    }

    const prepared = await this.repository.prepareJobRetry(userId, jobId);
    if (!prepared) {
      throw new AppError(409, 'job_not_retryable', 'Only failed jobs can be retried');
    }

    const queuedJob = await this.enqueueRetry(jobId, userId);
    const queued = await this.repository.markJobRetryQueued(jobId, queuedJob.queueJobId);

    this.logger.info('jobs.retry.accepted', {
      userId,
      jobId,
      queueJobId: queued.queueJobId
    });

    return {
      jobId: queued.id,
      status: toJobStatus(queued.status)
    };
  }

  private async findOwnedJob(userId: string, jobId: string): Promise<JobRecord> {
    const job = await this.repository.findJobForUser(userId, jobId);

    if (!job) {
      throw new AppError(404, 'job_not_found', 'Job was not found');
    }

    return job;
  }

  private async enqueueRetry(jobId: string, userId: string): Promise<EnqueuedJob> {
    try {
      return await this.queue.enqueueImageProcessingJob(jobId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Queue enqueue failed';

      try {
        await this.repository.markJobRetryQueueFailed(jobId, message);
      } catch (markError) {
        this.logger.error('jobs.retry_queue_failure_mark_failed', {
          userId,
          jobId,
          err: markError,
          originalError: error
        });
      }

      this.logger.error('jobs.retry_enqueue_failed', {
        userId,
        jobId,
        err: error
      });

      throw new AppError(503, 'queue_enqueue_failed', 'Processing retry could not be queued');
    }
  }
}

export type JobRepositoryPort = Pick<
  JobRepository,
  | 'listJobsForUser'
  | 'findJobForUser'
  | 'prepareJobRetry'
  | 'markJobRetryQueued'
  | 'markJobRetryQueueFailed'
>;

function toJobSummary(job: JobRecord): JobSummary {
  return {
    id: job.id,
    status: toJobStatus(job.status),
    originalFilename: job.mediaFile.originalFilename,
    mimeType: toAllowedMimeType(job.mediaFile.mimeType),
    sizeBytes: job.mediaFile.sizeBytes,
    flagged: job.result?.flagged ?? false,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString()
  };
}

function toJobDetail(job: JobRecord): JobDetail {
  return {
    ...toJobSummary(job),
    result: job.result ? toJobResult(job.result) : null,
    lastErrorCode: job.lastErrorCode,
    lastErrorMessage: job.lastErrorMessage,
    attemptCount: job.attemptCount
  };
}

function toJobResult(result: NonNullable<JobRecord['result']>): JobResult {
  return {
    jobId: result.jobId,
    caption: result.caption,
    labels: toLabelResults(result.labels),
    safety: result.safetyResult === null ? null : toSafetyResult(result.safetyResult),
    flagged: result.flagged,
    flaggedCategories: toSafetyCategories(result.flaggedCategories)
  };
}

function toAllowedMimeType(value: string): AllowedImageMimeType {
  if (!isAllowedImageMimeType(value)) {
    throw new Error(`Unexpected media MIME type in database: ${value}`);
  }

  return value;
}

function toJobStatus(status: DatabaseJobStatus): JobStatus {
  return status;
}

function toLabelResults(value: unknown): LabelResult[] {
  if (!Array.isArray(value)) {
    throw new Error('Unexpected labels value in database');
  }

  return value.map((label) => {
    if (!isRecord(label) || typeof label.name !== 'string') {
      throw new Error('Unexpected label value in database');
    }

    const score = label.score;
    if (score !== null && (typeof score !== 'number' || !Number.isFinite(score))) {
      throw new Error('Unexpected label score in database');
    }

    return {
      name: label.name,
      score
    };
  });
}

function toSafetyResult(value: unknown): SafetyResult {
  if (!isRecord(value)) {
    throw new Error('Unexpected safety result in database');
  }

  return Object.fromEntries(
    SAFETY_CATEGORIES.map((category) => {
      const likelihood = value[category];
      if (!isSafetyLikelihood(likelihood)) {
        throw new Error(`Unexpected safety likelihood for ${category} in database`);
      }

      return [category, likelihood];
    })
  ) as SafetyResult;
}

function toSafetyCategories(values: string[]): SafetyCategory[] {
  return values.map((value) => {
    if (!isSafetyCategory(value)) {
      throw new Error(`Unexpected flagged category in database: ${value}`);
    }

    return value;
  });
}

function isSafetyCategory(value: string): value is SafetyCategory {
  return (SAFETY_CATEGORIES as readonly string[]).includes(value);
}

function isSafetyLikelihood(value: unknown): value is SafetyLikelihood {
  return typeof value === 'string' && (SAFETY_LIKELIHOODS as readonly string[]).includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

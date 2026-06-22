import type { Logger } from '@media/logger';
import type { SafetyCategory } from '@media/shared';
import { getFlaggedCategories } from '@media/shared';
import { JobStatus } from '@media/database';
import type {
  ImageCaptionProvider,
  ImageLabelProvider,
  ImageSafetyProvider,
  ProviderImageInput
} from '../providers/types.js';
import {
  ProcessingFailure,
  type ProcessingStep,
  runProcessingStep,
  toProcessingFailure
} from './errors.js';
import type { AttemptFailureInput, JobForProcessing, WorkerJobRepository } from './repository.js';

export type ImageProcessingPayload = {
  jobId: string;
};

export type ProcessingRetryState = {
  attemptsMade: number;
  maxAttempts: number;
};

export type ObjectStorageReader = {
  getObjectBytes(key: string): Promise<Uint8Array>;
};

export type ImageProcessingProviders = {
  caption: ImageCaptionProvider;
  labels: ImageLabelProvider;
  safety: ImageSafetyProvider;
};

export type ImageProcessingOutcome =
  | {
      status: 'completed';
      jobId: string;
      flagged: boolean;
      flaggedCategories: SafetyCategory[];
    }
  | {
      status: 'failed';
      jobId: string;
      error: ProcessingFailureSummary;
    }
  | {
      status: 'skipped';
      jobId: string;
      reason: 'already_completed' | 'job_not_found' | 'not_processable';
    };

export type ProcessingFailureSummary = {
  step: ProcessingStep;
  code: string;
  message: string;
  transient: boolean;
};

export class ImageProcessingService {
  constructor(
    private readonly repository: WorkerJobRepository,
    private readonly storage: ObjectStorageReader,
    private readonly providers: ImageProcessingProviders,
    private readonly logger: Logger
  ) {}

  async processImageJob(
    payload: ImageProcessingPayload,
    retryState: ProcessingRetryState = { attemptsMade: 0, maxAttempts: 1 }
  ): Promise<ImageProcessingOutcome> {
    const job = await runProcessingStep('load_job', () => this.repository.findJobForProcessing(payload.jobId));

    if (!job) {
      this.logger.warn('worker.job_not_found', { jobId: payload.jobId });
      return { status: 'skipped', jobId: payload.jobId, reason: 'job_not_found' };
    }

    if (job.status === JobStatus.completed) {
      this.logger.info('worker.job_already_completed', { jobId: job.id });
      return { status: 'skipped', jobId: job.id, reason: 'already_completed' };
    }

    const attempt = await runProcessingStep('start_attempt', () => this.repository.startJobAttempt(job.id));
    if (!attempt) {
      this.logger.info('worker.job_not_processable', { jobId: job.id, status: job.status });
      return { status: 'skipped', jobId: job.id, reason: 'not_processable' };
    }

    try {
      const image = await this.downloadImage(job);
      const caption = await runProcessingStep('generate_caption', () => this.providers.caption.generateCaption(image));
      const labels = await runProcessingStep('detect_labels', () => this.providers.labels.detectLabels(image));
      const safety = await runProcessingStep('detect_safety', () => this.providers.safety.detectSafety(image));
      const flaggedCategories = getFlaggedCategories(safety);

      await runProcessingStep('save_result', () =>
        this.repository.completeJob({
          jobId: job.id,
          userId: job.userId,
          attemptId: attempt.id,
          caption,
          labels,
          safety,
          flaggedCategories
        })
      );

      this.logger.info('worker.job_completed', {
        jobId: job.id,
        attemptNumber: attempt.attemptNumber,
        flagged: flaggedCategories.length > 0,
        flaggedCategories
      });

      return {
        status: 'completed',
        jobId: job.id,
        flagged: flaggedCategories.length > 0,
        flaggedCategories
      };
    } catch (error) {
      const failure = toProcessingFailure('record_failure', error);
      const failureInput: AttemptFailureInput = {
        jobId: job.id,
        userId: job.userId,
        attemptId: attempt.id,
        failedStep: failure.step,
        errorCode: failure.code,
        errorMessage: failure.message
      };

      if (failure.kind === 'transient' && shouldRetry(retryState)) {
        await this.recordTransientFailure(failureInput, failure, attempt.attemptNumber);
        throw failure;
      }

      await this.recordFinalFailure(failureInput, failure, attempt.attemptNumber);

      return {
        status: 'failed',
        jobId: job.id,
        error: summarizeFailure(failure)
      };
    }
  }

  private async downloadImage(job: JobForProcessing): Promise<ProviderImageInput> {
    const bytes = await runProcessingStep('download_media', () => this.storage.getObjectBytes(job.mediaFile.storageKey));

    return {
      bytes,
      mimeType: job.mediaFile.mimeType
    };
  }

  private async recordTransientFailure(
    input: AttemptFailureInput,
    failure: ProcessingFailure,
    attemptNumber: number
  ): Promise<void> {
    try {
      await runProcessingStep('record_failure', () => this.repository.recordTransientFailure(input));
    } catch (recordError) {
      this.logger.error('worker.transient_failure_record_failed', {
        jobId: input.jobId,
        failedStep: failure.step,
        errorCode: failure.code,
        errorMessage: failure.message,
        err: recordError,
        originalError: failure
      });
      throw toProcessingFailure('record_failure', recordError);
    }

    this.logger.warn('worker.job_failed_transiently', {
      jobId: input.jobId,
      attemptNumber,
      failedStep: failure.step,
      errorCode: failure.code,
      errorMessage: failure.message
    });
  }

  private async recordFinalFailure(
    input: AttemptFailureInput,
    failure: ProcessingFailure,
    attemptNumber: number
  ): Promise<void> {
    try {
      await runProcessingStep('record_failure', () => this.repository.failJob(input));
    } catch (recordError) {
      this.logger.error('worker.final_failure_record_failed', {
        jobId: input.jobId,
        attemptNumber,
        failedStep: failure.step,
        errorCode: failure.code,
        errorMessage: failure.message,
        err: recordError,
        originalError: failure
      });
      throw toProcessingFailure('record_failure', recordError);
    }

    this.logger.warn('worker.job_failed_permanently', {
      jobId: input.jobId,
      attemptNumber,
      failedStep: failure.step,
      errorCode: failure.code,
      errorMessage: failure.message,
      err: failure
    });
  }
}

function shouldRetry(retryState: ProcessingRetryState): boolean {
  return retryState.attemptsMade + 1 < retryState.maxAttempts;
}

function summarizeFailure(failure: ProcessingFailure): ProcessingFailureSummary {
  return {
    step: failure.step,
    code: failure.code,
    message: failure.message,
    transient: failure.kind === 'transient'
  };
}

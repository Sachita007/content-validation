import {
  AttemptStatus,
  JobStatus,
  NotificationType,
  type Prisma,
  type PrismaClient
} from '@media/database';
import type { LabelResult, SafetyCategory, SafetyResult } from '@media/shared';
import type { ProcessingStep } from './errors.js';

const jobForProcessingSelect = {
  id: true,
  userId: true,
  status: true,
  attemptCount: true,
  mediaFile: {
    select: {
      id: true,
      storageKey: true,
      mimeType: true
    }
  }
} satisfies Prisma.JobSelect;

const attemptSelect = {
  id: true,
  attemptNumber: true
} satisfies Prisma.JobAttemptSelect;

export type JobForProcessing = Prisma.JobGetPayload<{ select: typeof jobForProcessingSelect }>;
export type StartedJobAttempt = Prisma.JobAttemptGetPayload<{ select: typeof attemptSelect }>;

export type CompleteJobInput = {
  jobId: string;
  userId: string;
  attemptId: string;
  caption: string | null;
  labels: LabelResult[];
  safety: SafetyResult;
  flaggedCategories: SafetyCategory[];
};

export type AttemptFailureInput = {
  jobId: string;
  userId: string;
  attemptId: string;
  failedStep: ProcessingStep;
  errorCode: string;
  errorMessage: string;
};

export interface WorkerJobRepository {
  findJobForProcessing(jobId: string): Promise<JobForProcessing | null>;
  startJobAttempt(jobId: string): Promise<StartedJobAttempt | null>;
  completeJob(input: CompleteJobInput): Promise<void>;
  recordTransientFailure(input: AttemptFailureInput): Promise<void>;
  failJob(input: AttemptFailureInput): Promise<void>;
}

export class PrismaWorkerJobRepository implements WorkerJobRepository {
  constructor(private readonly db: PrismaClient) {}

  findJobForProcessing(jobId: string): Promise<JobForProcessing | null> {
    return this.db.job.findUnique({
      where: { id: jobId },
      select: jobForProcessingSelect
    });
  }

  startJobAttempt(jobId: string): Promise<StartedJobAttempt | null> {
    return this.db.$transaction(async (transaction) => {
      const job = await transaction.job.findUnique({
        where: { id: jobId },
        select: {
          id: true,
          status: true,
          attemptCount: true
        }
      });

      if (!job || job.status === JobStatus.completed || job.status === JobStatus.failed) {
        return null;
      }

      const attemptNumber = job.attemptCount + 1;
      await transaction.job.update({
        where: { id: job.id },
        data: {
          status: JobStatus.processing,
          attemptCount: attemptNumber,
          lastErrorCode: null,
          lastErrorMessage: null,
          processingStartedAt: new Date(),
          processingFinishedAt: null
        },
        select: { id: true }
      });

      return transaction.jobAttempt.create({
        data: {
          jobId: job.id,
          attemptNumber,
          status: AttemptStatus.started
        },
        select: attemptSelect
      });
    });
  }

  completeJob(input: CompleteJobInput): Promise<void> {
    return this.db.$transaction(async (transaction) => {
      const finishedAt = new Date();
      const flagged = input.flaggedCategories.length > 0;

      await transaction.jobResult.upsert({
        where: { jobId: input.jobId },
        create: {
          jobId: input.jobId,
          caption: input.caption,
          labels: toInputJson(input.labels),
          safetyResult: toInputJson(input.safety),
          flagged,
          flaggedCategories: input.flaggedCategories
        },
        update: {
          caption: input.caption,
          labels: toInputJson(input.labels),
          safetyResult: toInputJson(input.safety),
          flagged,
          flaggedCategories: input.flaggedCategories
        }
      });

      await transaction.jobAttempt.update({
        where: { id: input.attemptId },
        data: {
          status: AttemptStatus.succeeded,
          finishedAt,
          failedStep: null,
          errorCode: null,
          errorMessage: null
        },
        select: { id: true }
      });

      await transaction.job.update({
        where: { id: input.jobId },
        data: {
          status: JobStatus.completed,
          lastErrorCode: null,
          lastErrorMessage: null,
          processingFinishedAt: finishedAt
        },
        select: { id: true }
      });

      await transaction.notification.create({
        data: {
          userId: input.userId,
          jobId: input.jobId,
          type: NotificationType.job_completed,
          message: 'Media processing completed.'
        },
        select: { id: true }
      });

      if (flagged) {
        await transaction.notification.create({
          data: {
            userId: input.userId,
            jobId: input.jobId,
            type: NotificationType.job_flagged,
            message: 'Media processing completed with flagged content.'
          },
          select: { id: true }
        });
      }
    });
  }

  recordTransientFailure(input: AttemptFailureInput): Promise<void> {
    return this.db.$transaction(async (transaction) => {
      await markAttemptFailed(transaction, input);
      await transaction.job.update({
        where: { id: input.jobId },
        data: {
          status: JobStatus.queued,
          lastErrorCode: input.errorCode,
          lastErrorMessage: input.errorMessage
        },
        select: { id: true }
      });
    });
  }

  failJob(input: AttemptFailureInput): Promise<void> {
    return this.db.$transaction(async (transaction) => {
      const finishedAt = new Date();
      await markAttemptFailed(transaction, input, finishedAt);
      await transaction.job.update({
        where: { id: input.jobId },
        data: {
          status: JobStatus.failed,
          lastErrorCode: input.errorCode,
          lastErrorMessage: input.errorMessage,
          processingFinishedAt: finishedAt
        },
        select: { id: true }
      });
      await transaction.notification.create({
        data: {
          userId: input.userId,
          jobId: input.jobId,
          type: NotificationType.job_failed,
          message: 'We could not process this image. Please try again later or upload a different image if the problem continues.'
        },
        select: { id: true }
      });
    });
  }
}

type TransactionClient = Prisma.TransactionClient;

function toInputJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

async function markAttemptFailed(
  transaction: TransactionClient,
  input: AttemptFailureInput,
  finishedAt = new Date()
): Promise<void> {
  await transaction.jobAttempt.update({
    where: { id: input.attemptId },
    data: {
      status: AttemptStatus.failed,
      finishedAt,
      failedStep: input.failedStep,
      errorCode: input.errorCode,
      errorMessage: input.errorMessage
    },
    select: { id: true }
  });
}

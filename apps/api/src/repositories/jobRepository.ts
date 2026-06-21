import { JobStatus, type Prisma, type PrismaClient } from '@media/database';

const jobResultSelect = {
  jobId: true,
  caption: true,
  labels: true,
  safetyResult: true,
  flagged: true,
  flaggedCategories: true
} satisfies Prisma.JobResultSelect;

const jobSelect = {
  id: true,
  status: true,
  queueJobId: true,
  attemptCount: true,
  lastErrorCode: true,
  lastErrorMessage: true,
  createdAt: true,
  updatedAt: true,
  mediaFile: {
    select: {
      id: true,
      originalFilename: true,
      storageKey: true,
      mimeType: true,
      sizeBytes: true,
      checksum: true,
      createdAt: true
    }
  },
  result: {
    select: jobResultSelect
  }
} satisfies Prisma.JobSelect;

export type JobRecord = Prisma.JobGetPayload<{ select: typeof jobSelect }>;
export type JobResultRecord = Prisma.JobResultGetPayload<{ select: typeof jobResultSelect }>;

export class JobRepository {
  constructor(private readonly db: PrismaClient) {}

  listJobsForUser(userId: string, limit: number): Promise<JobRecord[]> {
    return this.db.job.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: jobSelect
    });
  }

  findJobForUser(userId: string, jobId: string): Promise<JobRecord | null> {
    return this.db.job.findFirst({
      where: { id: jobId, userId },
      select: jobSelect
    });
  }

  async prepareJobRetry(userId: string, jobId: string): Promise<boolean> {
    const result = await this.db.job.updateMany({
      where: {
        id: jobId,
        userId,
        status: JobStatus.failed
      },
      data: {
        status: JobStatus.pending,
        queueJobId: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        processingStartedAt: null,
        processingFinishedAt: null
      }
    });

    return result.count === 1;
  }

  markJobRetryQueued(jobId: string, queueJobId: string): Promise<JobRecord> {
    return this.db.$transaction(async (transaction) => {
      await transaction.job.updateMany({
        where: {
          id: jobId,
          status: JobStatus.pending
        },
        data: {
          status: JobStatus.queued,
          queueJobId,
          lastErrorCode: null,
          lastErrorMessage: null
        }
      });

      const job = await transaction.job.findUnique({
        where: { id: jobId },
        select: jobSelect
      });

      if (!job) {
        throw new Error(`Job disappeared while marking retry queued: ${jobId}`);
      }

      return job;
    });
  }

  markJobRetryQueueFailed(jobId: string, errorMessage: string): Promise<JobRecord> {
    return this.db.job.update({
      where: { id: jobId },
      data: {
        status: JobStatus.failed,
        lastErrorCode: 'queue_enqueue_failed',
        lastErrorMessage: errorMessage,
        processingFinishedAt: new Date()
      },
      select: jobSelect
    });
  }
}

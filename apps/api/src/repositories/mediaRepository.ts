import { JobStatus, type PrismaClient } from '@media/database';
import type { AllowedImageMimeType } from '@media/shared';

export type CreateMediaFileInput = {
  userId: string;
  originalFilename: string;
  storageKey: string;
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  checksum: string;
};

export type MediaFileRecord = {
  id: string;
  userId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string | null;
  createdAt: Date;
};

export type JobRecord = {
  id: string;
  status: JobStatus;
  queueJobId: string | null;
  createdAt: Date;
};

export type CreatedUploadJobRecord = {
  mediaFile: MediaFileRecord;
  job: JobRecord;
};

export class MediaRepository {
  constructor(private readonly db: PrismaClient) {}

  createMediaFileWithJob(input: CreateMediaFileInput): Promise<CreatedUploadJobRecord> {
    return this.db.$transaction(async (transaction) => {
      const mediaFile = await transaction.mediaFile.create({
        data: input,
        select: {
          id: true,
          userId: true,
          originalFilename: true,
          mimeType: true,
          sizeBytes: true,
          checksum: true,
          createdAt: true
        }
      });
      const job = await transaction.job.create({
        data: {
          userId: input.userId,
          mediaFileId: mediaFile.id,
          status: JobStatus.pending
        },
        select: {
          id: true,
          status: true,
          queueJobId: true,
          createdAt: true
        }
      });

      return { mediaFile, job };
    });
  }

  markJobQueued(jobId: string, queueJobId: string): Promise<JobRecord> {
    return this.db.job.update({
      where: { id: jobId },
      data: {
        status: JobStatus.queued,
        queueJobId,
        lastErrorCode: null,
        lastErrorMessage: null
      },
      select: {
        id: true,
        status: true,
        queueJobId: true,
        createdAt: true
      }
    });
  }

  markJobQueueFailed(jobId: string, errorMessage: string): Promise<JobRecord> {
    return this.db.job.update({
      where: { id: jobId },
      data: {
        status: JobStatus.failed,
        lastErrorCode: 'queue_enqueue_failed',
        lastErrorMessage: errorMessage,
        processingFinishedAt: new Date()
      },
      select: {
        id: true,
        status: true,
        queueJobId: true,
        createdAt: true
      }
    });
  }
}

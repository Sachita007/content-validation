import { createHash, randomUUID } from 'node:crypto';
import type { Logger } from '@media/logger';
import type { EnqueuedJob } from '@media/queue';
import type { ObjectStorage } from '@media/storage';
import { AppError } from '../errors/appError.js';
import type {
  CreateMediaFileInput,
  CreatedUploadJobRecord,
  JobRecord,
  MediaFileRecord
} from '../repositories/mediaRepository.js';
import { validateImageUpload, type UploadCandidate } from './uploadValidation.js';

export type MediaUploadResponse = {
  jobId: string;
  status: string;
  mediaFile: UploadedMediaResponse;
};

export type UploadedMediaResponse = {
  mediaFileId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  createdAt: string;
};

export type MediaRepositoryPort = {
  createMediaFileWithJob(input: CreateMediaFileInput): Promise<CreatedUploadJobRecord>;
  markJobQueued(jobId: string, queueJobId: string): Promise<JobRecord>;
  markJobQueueFailed(jobId: string, errorMessage: string): Promise<JobRecord>;
};

export type ImageProcessingQueuePort = {
  enqueueImageProcessingJob(jobId: string): Promise<EnqueuedJob>;
};

export class MediaService {
  constructor(
    private readonly repository: MediaRepositoryPort,
    private readonly storage: ObjectStorage,
    private readonly queue: ImageProcessingQueuePort,
    private readonly logger: Logger
  ) {}

  async uploadMedia(userId: string, file: UploadCandidate | undefined): Promise<MediaUploadResponse> {
    const validated = await validateImageUpload(file);
    const checksum = createHash('sha256').update(validated.buffer).digest('hex');
    const storageKey = `media/${userId}/${randomUUID()}.${validated.extension}`;

    await this.storage.uploadObject({
      key: storageKey,
      body: validated.buffer,
      contentType: validated.mimeType,
      contentLength: validated.sizeBytes
    });

    let createdUpload: CreatedUploadJobRecord;

    try {
      createdUpload = await this.repository.createMediaFileWithJob({
        userId,
        originalFilename: validated.originalFilename,
        storageKey,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        checksum
      });
    } catch (error) {
      await this.deleteStoredObject(storageKey, userId);
      throw error;
    }

    const queuedJob = await this.enqueueJob(createdUpload.job.id, userId);
    const job = await this.repository.markJobQueued(createdUpload.job.id, queuedJob.queueJobId);

    this.logger.info('media.upload.succeeded', {
      userId,
      mediaFileId: createdUpload.mediaFile.id,
      jobId: job.id,
      queueJobId: job.queueJobId,
      mimeType: createdUpload.mediaFile.mimeType,
      sizeBytes: createdUpload.mediaFile.sizeBytes
    });

    return {
      jobId: job.id,
      status: job.status,
      mediaFile: toUploadResponse(createdUpload.mediaFile, checksum)
    };
  }

  private async enqueueJob(jobId: string, userId: string): Promise<EnqueuedJob> {
    try {
      return await this.queue.enqueueImageProcessingJob(jobId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Queue enqueue failed';

      await this.repository.markJobQueueFailed(jobId, message);
      this.logger.error('media.job_enqueue_failed', {
        userId,
        jobId,
        err: error
      });

      throw new AppError(503, 'queue_enqueue_failed', 'Upload was stored but processing could not be queued');
    }
  }

  private async deleteStoredObject(storageKey: string, userId: string): Promise<void> {
    try {
      await this.storage.deleteObject(storageKey);
    } catch (error) {
      this.logger.error('media.upload_orphan_cleanup_failed', {
        userId,
        storageKey,
        err: error
      });

      throw new AppError(500, 'media_metadata_failed', 'Upload metadata could not be saved');
    }
  }
}

function toUploadResponse(mediaFile: MediaFileRecord, checksum: string): UploadedMediaResponse {
  return {
    mediaFileId: mediaFile.id,
    originalFilename: mediaFile.originalFilename,
    mimeType: mediaFile.mimeType,
    sizeBytes: mediaFile.sizeBytes,
    checksum,
    createdAt: mediaFile.createdAt.toISOString()
  };
}

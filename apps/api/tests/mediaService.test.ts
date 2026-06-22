import { describe, expect, it } from 'vitest';
import type { Logger } from '@media/logger';
import type { EnqueuedJob } from '@media/queue';
import type { ObjectStorage } from '@media/storage';
import { JobStatus } from '@media/database';
import type {
  CreateMediaFileInput,
  JobRecord,
  MediaFileRecord
} from '../src/repositories/mediaRepository';
import { MediaService, type ImageProcessingQueuePort, type MediaRepositoryPort } from '../src/services/mediaService';
import type { UploadCandidate } from '../src/services/uploadValidation';

const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
  'base64'
);

function createUpload(): UploadCandidate {
  return {
    originalname: 'image.png',
    mimetype: 'image/png',
    size: onePixelPng.byteLength,
    buffer: onePixelPng
  };
}

type LoggedMessage = {
  message: string;
  meta: Record<string, unknown> | undefined;
};

function createLogger(logs: { errors?: LoggedMessage[] } = {}): Logger {
  const logger: Logger = {
    debug() {},
    info() {},
    warn() {},
    error(message, meta) {
      logs.errors?.push({ message, meta });
    },
    child() {
      return logger;
    }
  };

  return logger;
}

describe('MediaService', () => {
  it('stores media metadata, creates a job, and enqueues processing', async () => {
    const uploadedKeys: string[] = [];
    const enqueuedJobIds: string[] = [];
    const storage = createStorage({ uploadedKeys });
    const queue: ImageProcessingQueuePort = {
      enqueueImageProcessingJob(jobId) {
        enqueuedJobIds.push(jobId);
        return Promise.resolve({ queueJobId: `queue-${jobId}` });
      }
    };
    const repository = createRepository();
    const service = new MediaService(repository, storage, queue, createLogger());

    const response = await service.uploadMedia('user-1', createUpload());

    expect(uploadedKeys).toHaveLength(1);
    expect(uploadedKeys[0]).toMatch(/^media\/user-1\/.+\.png$/);
    expect(enqueuedJobIds).toEqual(['job-1']);
    expect(response).toMatchObject({
      jobId: 'job-1',
      status: JobStatus.queued,
      mediaFile: {
        mediaFileId: 'media-file-1',
        originalFilename: 'image.png',
        mimeType: 'image/png',
        sizeBytes: onePixelPng.byteLength
      }
    });
  });

  it('deletes the uploaded object when metadata and job creation fails', async () => {
    const deletedKeys: string[] = [];
    const storage = createStorage({ deletedKeys });
    const queue = createQueue();
    const repository: MediaRepositoryPort = {
      createMediaFileWithJob() {
        return Promise.reject(new Error('database unavailable'));
      },
      markJobQueued() {
        throw new Error('Unexpected queue success');
      },
      markJobQueueFailed() {
        throw new Error('Unexpected queue failure mark');
      }
    };
    const service = new MediaService(repository, storage, queue, createLogger());

    await expect(service.uploadMedia('user-1', createUpload())).rejects.toThrow('database unavailable');
    expect(deletedKeys).toHaveLength(1);
  });

  it('logs cleanup failures when metadata creation leaves an orphaned upload', async () => {
    const uploadedKeys: string[] = [];
    const deletedKeys: string[] = [];
    const loggedErrors: LoggedMessage[] = [];
    const deleteError = new Error('storage unavailable');
    const storage = createStorage({ uploadedKeys, deletedKeys, deleteError });
    const queue = createQueue();
    const repository: MediaRepositoryPort = {
      createMediaFileWithJob() {
        return Promise.reject(new Error('database unavailable'));
      },
      markJobQueued() {
        throw new Error('Unexpected queue success');
      },
      markJobQueueFailed() {
        throw new Error('Unexpected queue failure mark');
      }
    };
    const service = new MediaService(repository, storage, queue, createLogger({ errors: loggedErrors }));

    await expect(service.uploadMedia('user-1', createUpload())).rejects.toMatchObject({
      code: 'media_metadata_failed',
      statusCode: 500
    });
    expect(uploadedKeys).toHaveLength(1);
    expect(deletedKeys).toEqual(uploadedKeys);
    expect(loggedErrors).toEqual([
      {
        message: 'media.upload_orphan_cleanup_failed',
        meta: {
          userId: 'user-1',
          storageKey: uploadedKeys[0],
          err: deleteError
        }
      }
    ]);
  });

  it('marks the job failed when enqueue fails', async () => {
    const failedJobs: string[] = [];
    const storage = createStorage();
    const queue: ImageProcessingQueuePort = {
      enqueueImageProcessingJob() {
        return Promise.reject(new Error('redis unavailable'));
      }
    };
    const repository = createRepository({ failedJobs });
    const service = new MediaService(repository, storage, queue, createLogger());

    await expect(service.uploadMedia('user-1', createUpload())).rejects.toMatchObject({
      code: 'queue_enqueue_failed'
    });
    expect(failedJobs).toEqual(['job-1:redis unavailable']);
  });
});

function createStorage(state: { uploadedKeys?: string[]; deletedKeys?: string[]; deleteError?: Error } = {}): ObjectStorage {
  return {
    async uploadObject(input) {
      state.uploadedKeys?.push(input.key);
    },
    async deleteObject(key) {
      state.deletedKeys?.push(key);
      if (state.deleteError) {
        throw state.deleteError;
      }
    },
    async getObjectBytes() {
      return new Uint8Array();
    },
    async getSignedReadUrl() {
      return 'https://storage.example/signed-url';
    }
  };
}

function createQueue(result: EnqueuedJob = { queueJobId: 'queue-job-1' }): ImageProcessingQueuePort {
  return {
    enqueueImageProcessingJob() {
      return Promise.resolve(result);
    }
  };
}

function createRepository(state: { failedJobs?: string[] } = {}): MediaRepositoryPort {
  return {
    createMediaFileWithJob(input) {
      return Promise.resolve({
        mediaFile: toMediaFileRecord(input),
        job: toJobRecord({ status: JobStatus.pending })
      });
    },
    markJobQueued(jobId, queueJobId) {
      return Promise.resolve(toJobRecord({ id: jobId, status: JobStatus.queued, queueJobId }));
    },
    markJobQueueFailed(jobId, errorMessage) {
      state.failedJobs?.push(`${jobId}:${errorMessage}`);
      return Promise.resolve(toJobRecord({ id: jobId, status: JobStatus.failed }));
    }
  };
}

function toMediaFileRecord(input: CreateMediaFileInput): MediaFileRecord {
  return {
    id: 'media-file-1',
    userId: input.userId,
    originalFilename: input.originalFilename,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    checksum: input.checksum,
    createdAt: new Date('2026-06-21T00:00:00.000Z')
  };
}

function toJobRecord(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    id: 'job-1',
    status: JobStatus.pending,
    queueJobId: null,
    createdAt: new Date('2026-06-21T00:00:00.000Z'),
    ...overrides
  };
}

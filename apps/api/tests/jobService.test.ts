import { describe, expect, it } from 'vitest';
import { JobStatus } from '@media/database';
import type { Logger } from '@media/logger';
import type { ObjectStorage } from '@media/storage';
import type { SafetyResult } from '@media/shared';
import type { JobRecord } from '../src/repositories/jobRepository';
import { JobService, type JobQueuePort, type JobRepositoryPort } from '../src/services/jobService';

const userId = '11111111-1111-4111-8111-111111111111';
const jobId = '22222222-2222-4222-8222-222222222222';
const safeResult: SafetyResult = {
  adult: 'VERY_UNLIKELY',
  spoof: 'VERY_UNLIKELY',
  medical: 'UNKNOWN',
  violence: 'UNLIKELY',
  racy: 'UNLIKELY'
};

describe('JobService', () => {
  it('lists jobs as user-facing summaries', async () => {
    const state = createState({ jobs: [createJob({ status: JobStatus.completed, result: createResult({ flagged: true }) })] });
    const service = createService(state);

    const jobs = await service.listJobs(userId, { limit: 25 });

    expect(jobs).toEqual([
      {
        id: jobId,
        status: JobStatus.completed,
        originalFilename: 'image.png',
        mimeType: 'image/png',
        sizeBytes: 123,
        flagged: true,
        createdAt: '2026-06-21T00:00:00.000Z',
        updatedAt: '2026-06-21T00:01:00.000Z'
      }
    ]);
  });

  it('returns job detail with normalized result data', async () => {
    const state = createState({ job: createJob({ status: JobStatus.completed, result: createResult({ flagged: false }) }) });
    const service = createService(state);

    const detail = await service.getJobDetail(userId, jobId);

    expect(detail).toMatchObject({
      id: jobId,
      status: JobStatus.completed,
      result: {
        jobId,
        caption: 'a cat sitting near a window',
        labels: [{ name: 'cat', score: 0.98 }],
        safety: safeResult,
        flagged: false,
        flaggedCategories: []
      },
      attemptCount: 2,
      lastErrorCode: null,
      lastErrorMessage: null
    });
  });

  it('rejects unavailable job results', async () => {
    const state = createState({ job: createJob({ status: JobStatus.processing, result: null }) });
    const service = createService(state);

    await expect(service.getJobResult(userId, jobId)).rejects.toMatchObject({
      code: 'job_result_not_found',
      statusCode: 404
    });
  });

  it('returns a signed source file URL for an owned job', async () => {
    const signedKeys: string[] = [];
    const state = createState({ signedKeys });
    const service = createService(state);

    const file = await service.getJobFile(userId, jobId);

    expect(signedKeys).toEqual(['media/user/image.png']);
    expect(file).toEqual({
      url: 'https://storage.example/signed-url',
      mediaFile: {
        mediaFileId: 'media-file-1',
        originalFilename: 'image.png',
        mimeType: 'image/png',
        sizeBytes: 123,
        checksum: 'checksum-1',
        createdAt: '2026-06-21T00:00:00.000Z'
      }
    });
  });

  it('retries failed jobs by resetting state and enqueueing processing', async () => {
    const preparedJobs: string[] = [];
    const enqueuedJobs: string[] = [];
    const queuedJobs: string[] = [];
    const state = createState({
      job: createJob({ status: JobStatus.failed, lastErrorCode: 'provider_http_transient' }),
      preparedJobs,
      enqueuedJobs,
      queuedJobs
    });
    const service = createService(state);

    const retry = await service.retryJob(userId, jobId);

    expect(preparedJobs).toEqual([jobId]);
    expect(enqueuedJobs).toEqual([jobId]);
    expect(queuedJobs).toEqual([`${jobId}:queue-job-1`]);
    expect(retry).toEqual({ jobId, status: JobStatus.queued });
  });

  it('rejects retry for jobs that are not failed', async () => {
    const enqueuedJobs: string[] = [];
    const state = createState({ job: createJob({ status: JobStatus.completed }), enqueuedJobs });
    const service = createService(state);

    await expect(service.retryJob(userId, jobId)).rejects.toMatchObject({
      code: 'job_not_retryable',
      statusCode: 409
    });
    expect(enqueuedJobs).toEqual([]);
  });

  it('marks retry jobs failed when enqueueing fails', async () => {
    const failedQueueMarks: string[] = [];
    const state = createState({
      job: createJob({ status: JobStatus.failed }),
      failedQueueMarks,
      queueError: new Error('redis unavailable')
    });
    const service = createService(state);

    await expect(service.retryJob(userId, jobId)).rejects.toMatchObject({
      code: 'queue_enqueue_failed',
      statusCode: 503
    });
    expect(failedQueueMarks).toEqual([`${jobId}:redis unavailable`]);
  });
});

type TestState = {
  job: JobRecord | null;
  jobs: JobRecord[];
  signedKeys: string[];
  preparedJobs: string[];
  enqueuedJobs: string[];
  queuedJobs: string[];
  failedQueueMarks: string[];
  queueError?: Error;
  prepareResult: boolean;
};

function createState(overrides: Partial<TestState> = {}): TestState {
  const job = createJob();

  return {
    job,
    jobs: [job],
    signedKeys: [],
    preparedJobs: [],
    enqueuedJobs: [],
    queuedJobs: [],
    failedQueueMarks: [],
    prepareResult: true,
    ...overrides
  };
}

function createService(state: TestState): JobService {
  return new JobService(createRepository(state), createStorage(state), createQueue(state), createSilentLogger());
}

function createRepository(state: TestState): JobRepositoryPort {
  return {
    listJobsForUser(_userId, limit) {
      return Promise.resolve(state.jobs.slice(0, limit));
    },
    findJobForUser() {
      return Promise.resolve(state.job);
    },
    prepareJobRetry(_userId, requestedJobId) {
      state.preparedJobs.push(requestedJobId);
      return Promise.resolve(state.prepareResult);
    },
    markJobRetryQueued(requestedJobId, queueJobId) {
      state.queuedJobs.push(`${requestedJobId}:${queueJobId}`);
      return Promise.resolve(createJob({ status: JobStatus.queued, queueJobId }));
    },
    markJobRetryQueueFailed(requestedJobId, errorMessage) {
      state.failedQueueMarks.push(`${requestedJobId}:${errorMessage}`);
      return Promise.resolve(createJob({ status: JobStatus.failed, lastErrorMessage: errorMessage }));
    }
  };
}

function createStorage(state: TestState): ObjectStorage {
  return {
    async uploadObject() {},
    async deleteObject() {},
    async getObjectBytes() {
      return new Uint8Array();
    },
    async getSignedReadUrl(key) {
      state.signedKeys.push(key);
      return 'https://storage.example/signed-url';
    }
  };
}

function createQueue(state: TestState): JobQueuePort {
  return {
    enqueueImageProcessingJob(requestedJobId) {
      if (state.queueError) {
        return Promise.reject(state.queueError);
      }

      state.enqueuedJobs.push(requestedJobId);
      return Promise.resolve({ queueJobId: 'queue-job-1' });
    }
  };
}

function createSilentLogger(): Logger {
  const logger: Logger = {
    debug() {},
    info() {},
    warn() {},
    error() {},
    child() {
      return logger;
    }
  };

  return logger;
}

function createJob(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    id: jobId,
    status: JobStatus.queued,
    attemptCount: 2,
    lastErrorCode: null,
    lastErrorMessage: null,
    createdAt: new Date('2026-06-21T00:00:00.000Z'),
    updatedAt: new Date('2026-06-21T00:01:00.000Z'),
    mediaFile: {
      id: 'media-file-1',
      originalFilename: 'image.png',
      storageKey: 'media/user/image.png',
      mimeType: 'image/png',
      sizeBytes: 123,
      checksum: 'checksum-1',
      createdAt: new Date('2026-06-21T00:00:00.000Z')
    },
    result: null,
    ...overrides
  };
}

function createResult(overrides: Partial<NonNullable<JobRecord['result']>> = {}): NonNullable<JobRecord['result']> {
  return {
    jobId,
    caption: 'a cat sitting near a window',
    labels: [{ name: 'cat', score: 0.98 }],
    safetyResult: safeResult,
    flagged: false,
    flaggedCategories: [],
    ...overrides
  };
}

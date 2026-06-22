import { describe, expect, it } from 'vitest';
import { JobStatus } from '@media/database';
import type { Logger } from '@media/logger';
import type { SafetyResult } from '@media/shared';
import { PermanentProviderError, TransientProviderError } from '../src/providers/types';
import type {
  AttemptFailureInput,
  CompleteJobInput,
  JobForProcessing,
  StartedJobAttempt,
  WorkerJobRepository
} from '../src/processing/repository';
import { ImageProcessingService, type ObjectStorageReader } from '../src/processing/service';

const safeResult: SafetyResult = {
  adult: 'VERY_UNLIKELY',
  spoof: 'UNLIKELY',
  medical: 'UNKNOWN',
  violence: 'VERY_UNLIKELY',
  racy: 'UNLIKELY'
};

const flaggedResult: SafetyResult = {
  ...safeResult,
  violence: 'LIKELY',
  racy: 'VERY_LIKELY'
};

describe('ImageProcessingService', () => {
  it('skips jobs that already completed', async () => {
    const state = createState({ job: createJob(JobStatus.completed) });
    const service = createService(state);

    const outcome = await service.processImageJob({ jobId: 'job-1' });

    expect(outcome).toEqual({ status: 'skipped', jobId: 'job-1', reason: 'already_completed' });
    expect(state.startedJobs).toEqual([]);
    expect(state.downloadedKeys).toEqual([]);
  });

  it('skips and logs jobs that are no longer processable by the worker', async () => {
    const loggedWarnings: LoggedMessage[] = [];
    const state = createState({ job: null });
    const service = createService(state, { warnings: loggedWarnings });

    const outcome = await service.processImageJob({ jobId: 'job-1' });

    expect(outcome).toEqual({ status: 'skipped', jobId: 'job-1', reason: 'job_not_found' });
    expect(state.startedJobs).toEqual([]);
    expect(state.downloadedKeys).toEqual([]);
    expect(loggedWarnings).toEqual([
      {
        message: 'worker.job_not_found',
        meta: { jobId: 'job-1' }
      }
    ]);
  });

  it('processes queued jobs and completes flagged results', async () => {
    const state = createState({ safety: flaggedResult });
    const service = createService(state);

    const outcome = await service.processImageJob({ jobId: 'job-1' });

    expect(outcome).toEqual({
      status: 'completed',
      jobId: 'job-1',
      flagged: true,
      flaggedCategories: ['violence', 'racy']
    });
    expect(state.startedJobs).toEqual(['job-1']);
    expect(state.downloadedKeys).toEqual(['media/key.png']);
    expect(state.completedJobs).toHaveLength(1);
    expect(state.completedJobs[0]).toMatchObject({
      jobId: 'job-1',
      attemptId: 'attempt-1',
      caption: 'a test image',
      labels: [{ name: 'cat', score: 0.98 }],
      flaggedCategories: ['violence', 'racy']
    });
  });

  it('records and rethrows transient failures for BullMQ retry', async () => {
    const state = createState({
      labelError: new TransientProviderError('vision temporarily unavailable', 'provider_fetch_failed')
    });
    const service = createService(state);

    await expect(service.processImageJob({ jobId: 'job-1' }, { attemptsMade: 0, maxAttempts: 3 })).rejects.toMatchObject({
      step: 'detect_labels',
      code: 'provider_fetch_failed',
      kind: 'transient'
    });
    expect(state.transientFailures).toEqual([
      {
        jobId: 'job-1',
        userId: 'user-1',
        attemptId: 'attempt-1',
        failedStep: 'detect_labels',
        errorCode: 'provider_fetch_failed',
        errorMessage: 'vision temporarily unavailable'
      }
    ]);
    expect(state.failedJobs).toEqual([]);
    expect(state.completedJobs).toEqual([]);
  });

  it('surfaces transient failure persistence errors instead of hiding them', async () => {
    const state = createState({
      labelError: new TransientProviderError('vision temporarily unavailable', 'provider_fetch_failed'),
      transientFailureRecordError: new Error('database unavailable')
    });
    const service = createService(state);

    await expect(service.processImageJob({ jobId: 'job-1' }, { attemptsMade: 0, maxAttempts: 3 })).rejects.toMatchObject({
      step: 'record_failure',
      code: 'record_failure_failed',
      kind: 'transient',
      message: 'database unavailable'
    });
    expect(state.transientFailures).toEqual([]);
    expect(state.failedJobs).toEqual([]);
  });

  it('marks transient failures failed on the final attempt', async () => {
    const state = createState({
      labelError: new TransientProviderError('vision still unavailable', 'provider_fetch_failed')
    });
    const service = createService(state);

    const outcome = await service.processImageJob({ jobId: 'job-1' }, { attemptsMade: 2, maxAttempts: 3 });

    expect(outcome).toEqual({
      status: 'failed',
      jobId: 'job-1',
      error: {
        step: 'detect_labels',
        code: 'provider_fetch_failed',
        message: 'vision still unavailable',
        transient: true
      }
    });
    expect(state.transientFailures).toEqual([]);
    expect(state.failedJobs).toEqual([
      {
        jobId: 'job-1',
        userId: 'user-1',
        attemptId: 'attempt-1',
        failedStep: 'detect_labels',
        errorCode: 'provider_fetch_failed',
        errorMessage: 'vision still unavailable'
      }
    ]);
  });

  it('marks permanent failures without retrying', async () => {
    const state = createState({
      safetyError: new PermanentProviderError('vision rejected the request', 'provider_http_permanent')
    });
    const service = createService(state);

    const outcome = await service.processImageJob({ jobId: 'job-1' });

    expect(outcome).toEqual({
      status: 'failed',
      jobId: 'job-1',
      error: {
        step: 'detect_safety',
        code: 'provider_http_permanent',
        message: 'vision rejected the request',
        transient: false
      }
    });
    expect(state.failedJobs).toEqual([
      {
        jobId: 'job-1',
        userId: 'user-1',
        attemptId: 'attempt-1',
        failedStep: 'detect_safety',
        errorCode: 'provider_http_permanent',
        errorMessage: 'vision rejected the request'
      }
    ]);
    expect(state.transientFailures).toEqual([]);
    expect(state.completedJobs).toEqual([]);
  });

  it('surfaces final failure persistence errors instead of completing the queue job', async () => {
    const state = createState({
      safetyError: new PermanentProviderError('vision rejected the request', 'provider_http_permanent'),
      finalFailureRecordError: new Error('database unavailable')
    });
    const service = createService(state);

    await expect(service.processImageJob({ jobId: 'job-1' })).rejects.toMatchObject({
      step: 'record_failure',
      code: 'record_failure_failed',
      kind: 'transient',
      message: 'database unavailable'
    });
    expect(state.failedJobs).toEqual([]);
    expect(state.completedJobs).toEqual([]);
  });
});

type TestState = {
  job: JobForProcessing | null;
  bytes: Uint8Array;
  caption: string | null;
  safety: SafetyResult;
  captionError?: Error;
  labelError?: Error;
  safetyError?: Error;
  transientFailureRecordError?: Error;
  finalFailureRecordError?: Error;
  startedJobs: string[];
  downloadedKeys: string[];
  completedJobs: CompleteJobInput[];
  transientFailures: AttemptFailureInput[];
  failedJobs: AttemptFailureInput[];
};

type LoggedMessage = {
  message: string;
  meta: Record<string, unknown> | undefined;
};

function createState(overrides: Partial<TestState> = {}): TestState {
  return {
    job: createJob(JobStatus.queued),
    bytes: new Uint8Array([1, 2, 3]),
    caption: 'a test image',
    safety: safeResult,
    startedJobs: [],
    downloadedKeys: [],
    completedJobs: [],
    transientFailures: [],
    failedJobs: [],
    ...overrides
  };
}

function createService(state: TestState, logs: { warnings?: LoggedMessage[]; errors?: LoggedMessage[] } = {}): ImageProcessingService {
  return new ImageProcessingService(createRepository(state), createStorage(state), createProviders(state), createLogger(logs));
}

function createRepository(state: TestState): WorkerJobRepository {
  return {
    async findJobForProcessing() {
      return state.job;
    },
    async startJobAttempt(jobId) {
      state.startedJobs.push(jobId);
      const attempt: StartedJobAttempt = { id: 'attempt-1', attemptNumber: 1 };
      return attempt;
    },
    async completeJob(input) {
      state.completedJobs.push(input);
    },
    async recordTransientFailure(input) {
      if (state.transientFailureRecordError) {
        throw state.transientFailureRecordError;
      }

      state.transientFailures.push(input);
    },
    async failJob(input) {
      if (state.finalFailureRecordError) {
        throw state.finalFailureRecordError;
      }

      state.failedJobs.push(input);
    }
  };
}

function createStorage(state: TestState): ObjectStorageReader {
  return {
    async getObjectBytes(key) {
      state.downloadedKeys.push(key);
      return state.bytes;
    }
  };
}

function createProviders(state: TestState) {
  return {
    caption: {
      async generateCaption() {
        if (state.captionError) {
          throw state.captionError;
        }

        return state.caption;
      }
    },
    labels: {
      async detectLabels() {
        if (state.labelError) {
          throw state.labelError;
        }

        return [{ name: 'cat', score: 0.98 }];
      }
    },
    safety: {
      async detectSafety() {
        if (state.safetyError) {
          throw state.safetyError;
        }

        return state.safety;
      }
    }
  };
}

function createLogger(logs: { warnings?: LoggedMessage[]; errors?: LoggedMessage[] } = {}): Logger {
  const logger: Logger = {
    debug() {},
    info() {},
    warn(message, meta) {
      logs.warnings?.push({ message, meta });
    },
    error(message, meta) {
      logs.errors?.push({ message, meta });
    },
    child() {
      return logger;
    }
  };

  return logger;
}

function createJob(status: JobStatus): JobForProcessing {
  return {
    id: 'job-1',
    userId: 'user-1',
    status,
    attemptCount: 0,
    mediaFile: {
      id: 'media-1',
      storageKey: 'media/key.png',
      mimeType: 'image/png'
    }
  };
}

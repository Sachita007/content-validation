import { Router, type Response } from 'express';
import type { Logger } from '@media/logger';
import { z } from 'zod';
import type { ApiConfig } from '../config/env.js';
import { AppError } from '../errors/appError.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthenticateMiddleware } from '../middleware/authenticate.js';
import { streamJobUpdates, type ServerSentEventWriter } from '../services/jobUpdateStream.js';
import type { JobService } from '../services/jobService.js';

const jobParamsSchema = z.object({
  jobId: z.string().uuid()
});

const listJobsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export function createJobRouter(jobService: JobService, config: ApiConfig, logger: Logger): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(config);

  router.use(authenticate);

  router.get(
    '/',
    asyncHandler(async (request, response) => {
      const userId = readAuthenticatedUserId(request.user);
      const query = listJobsQuerySchema.parse(request.query);
      const jobs = await jobService.listJobs(userId, query);

      logger.debug('jobs.list.succeeded', { userId, count: jobs.length });
      response.json({ jobs });
    })
  );


  router.get(
    '/:jobId/events',
    asyncHandler(async (request, response) => {
      const userId = readAuthenticatedUserId(request.user);
      const { jobId } = jobParamsSchema.parse(request.params);

      logger.info('jobs.updates_stream.opened', { userId, jobId });
      await streamJobUpdates({
        userId,
        jobId,
        loadJob: () => jobService.getJobDetail(userId, jobId),
        writer: createExpressSseWriter(response),
        logger,
        options: {
          pollIntervalMs: config.JOB_UPDATES_POLL_INTERVAL_MS,
          heartbeatIntervalMs: config.JOB_UPDATES_HEARTBEAT_INTERVAL_MS,
          clientRetryMs: config.JOB_UPDATES_CLIENT_RETRY_MS
        }
      });
      logger.info('jobs.updates_stream.closed', { userId, jobId });
    })
  );
  router.get(
    '/:jobId',
    asyncHandler(async (request, response) => {
      const userId = readAuthenticatedUserId(request.user);
      const { jobId } = jobParamsSchema.parse(request.params);
      const job = await jobService.getJobDetail(userId, jobId);

      logger.debug('jobs.detail.succeeded', { userId, jobId });
      response.json({ job });
    })
  );

  router.get(
    '/:jobId/result',
    asyncHandler(async (request, response) => {
      const userId = readAuthenticatedUserId(request.user);
      const { jobId } = jobParamsSchema.parse(request.params);
      const result = await jobService.getJobResult(userId, jobId);

      logger.debug('jobs.result.succeeded', { userId, jobId });
      response.json({ result });
    })
  );

  router.get(
    '/:jobId/file',
    asyncHandler(async (request, response) => {
      const userId = readAuthenticatedUserId(request.user);
      const { jobId } = jobParamsSchema.parse(request.params);
      const file = await jobService.getJobFile(userId, jobId);

      logger.debug('jobs.file_url.succeeded', { userId, jobId });
      response.json({ file });
    })
  );

  router.post(
    '/:jobId/retry',
    asyncHandler(async (request, response) => {
      const userId = readAuthenticatedUserId(request.user);
      const { jobId } = jobParamsSchema.parse(request.params);
      const retry = await jobService.retryJob(userId, jobId);

      logger.info('jobs.retry.succeeded', { userId, jobId });
      response.status(202).json(retry);
    })
  );

  return router;
}

function readAuthenticatedUserId(user: Express.User | undefined): string {
  if (!user) {
    throw new AppError(401, 'unauthenticated', 'Authentication is required');
  }

  return user.id;
}

function createExpressSseWriter(response: Response): ServerSentEventWriter {
  return {
    open() {
      response.status(200);
      response.setHeader('Content-Type', 'text/event-stream');
      response.setHeader('Cache-Control', 'no-cache, no-transform');
      response.setHeader('Connection', 'keep-alive');
      response.setHeader('X-Accel-Buffering', 'no');
      response.flushHeaders();
    },
    write(chunk) {
      response.write(chunk);
    },
    close() {
      response.end();
    },
    onClose(listener) {
      response.on('close', listener);
    }
  };
}

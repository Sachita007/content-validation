import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { getPrismaClient } from '@media/database';
import type { Logger } from '@media/logger';
import { createImageProcessingQueue } from '@media/queue';
import { createS3ObjectStorage } from '@media/storage';
import type { ApiConfig } from './config/env.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { AuthRepository } from './repositories/authRepository.js';
import { JobRepository } from './repositories/jobRepository.js';
import { MediaRepository } from './repositories/mediaRepository.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createDocsRouter } from './routes/docsRoutes.js';
import { createJobRouter } from './routes/jobRoutes.js';
import { createMediaRouter } from './routes/mediaRoutes.js';
import { AuthService } from './services/authService.js';
import { JobService } from './services/jobService.js';
import { MediaService } from './services/mediaService.js';

export function createApp(config: ApiConfig, logger: Logger) {
  const app = express();
  const prisma = getPrismaClient();
  const authRepository = new AuthRepository(prisma);
  const authService = new AuthService(authRepository, {
    jwtAccessSecret: config.JWT_ACCESS_SECRET,
    accessTokenTtlSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: config.REFRESH_TOKEN_TTL_DAYS
  });
  const storage = createS3ObjectStorage({
    endpoint: config.S3_ENDPOINT,
    publicEndpoint: config.S3_PUBLIC_ENDPOINT,
    region: config.S3_REGION,
    bucket: config.S3_BUCKET,
    accessKeyId: config.S3_ACCESS_KEY_ID,
    secretAccessKey: config.S3_SECRET_ACCESS_KEY,
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
    signedUrlTtlSeconds: config.SIGNED_URL_TTL_SECONDS
  });
  const mediaRepository = new MediaRepository(prisma);
  const imageProcessingQueue = createImageProcessingQueue({
    redisUrl: config.REDIS_URL,
    attempts: config.QUEUE_ATTEMPTS,
    backoffDelayMs: config.QUEUE_BACKOFF_DELAY_MS,
    removeOnCompleteCount: config.QUEUE_REMOVE_ON_COMPLETE_COUNT,
    removeOnFailCount: config.QUEUE_REMOVE_ON_FAIL_COUNT
  });
  const mediaService = new MediaService(mediaRepository, storage, imageProcessingQueue, logger);
  const jobRepository = new JobRepository(prisma);
  const jobService = new JobService(jobRepository, storage, imageProcessingQueue, logger);
  app.use(
    cors({
      origin: config.CORS_ORIGIN,
      credentials: true
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });
  app.use('/api', createDocsRouter());

  app.use('/api/auth', createAuthRouter(authService, config, logger));
  app.use('/api/media', createMediaRouter(mediaService, config, logger));
  app.use('/api/jobs', createJobRouter(jobService, config, logger));
  app.use(createErrorHandler(logger));

  return app;
}

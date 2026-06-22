import { pathToFileURL } from 'node:url';
import { getPrismaClient } from '@media/database';
import { createLogger } from '@media/logger';
import { createS3ObjectStorage } from '@media/storage';
import { createImageProcessingBullMqWorker } from './bullmqWorker.js';
import { loadWorkerConfig } from './config.js';
import { GoogleVisionClient, HuggingFaceCaptionClient } from './providers/index.js';
import { PrismaWorkerJobRepository } from './processing/repository.js';
import { ImageProcessingService } from './processing/service.js';

export * from './providers/index.js';
export * from './processing/errors.js';
export * from './processing/repository.js';
export * from './processing/service.js';
export * from './bullmqWorker.js';
export * from './config.js';

export function startImageProcessingWorker(): void {
  const config = loadWorkerConfig();
  const logger = createLogger('worker', config.LOG_LEVEL);
  const db = getPrismaClient(config.DATABASE_URL);
  const storage = createS3ObjectStorage(config.storage);
  const captionProvider = HuggingFaceCaptionClient.fromEnv();
  const visionProvider = GoogleVisionClient.fromEnv();
  const repository = new PrismaWorkerJobRepository(db);
  const service = new ImageProcessingService(
    repository,
    storage,
    {
      caption: captionProvider,
      labels: visionProvider,
      safety: visionProvider
    },
    logger
  );
  const worker = createImageProcessingBullMqWorker(
    service,
    {
      redisUrl: config.REDIS_URL,
      concurrency: config.BULLMQ_CONCURRENCY
    },
    logger
  );

  logger.info('worker.started', { concurrency: config.BULLMQ_CONCURRENCY });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void (async () => {
        try {
          logger.info('worker.stopping', { signal });
          await worker.close();
          await db.$disconnect();
          logger.info('worker.stopped', { signal });
        } catch (error) {
          logger.error('worker.stop_failed', { signal, err: error });
          process.exitCode = 1;
        }
      })();
    });
  }
}

const entrypointUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entrypointUrl === import.meta.url) {
  startImageProcessingWorker();
}

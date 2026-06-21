import 'dotenv/config';
import { z } from 'zod';
import type { LogLevel } from '@media/logger';
import type { ObjectStorageConfig } from '@media/storage';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  REDIS_URL: z.string().url(),
  BULLMQ_CONCURRENCY: z.coerce.number().int().positive().default(5),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(300)
});

export type WorkerConfig = {
  DATABASE_URL: string;
  LOG_LEVEL: LogLevel;
  REDIS_URL: string;
  BULLMQ_CONCURRENCY: number;
  storage: ObjectStorageConfig;
};

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const parsed = envSchema.safeParse(env);

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid worker configuration: ${issues.join(', ')}`);
  }

  const data = parsed.data;

  return {
    DATABASE_URL: data.DATABASE_URL,
    LOG_LEVEL: data.LOG_LEVEL,
    REDIS_URL: data.REDIS_URL,
    BULLMQ_CONCURRENCY: data.BULLMQ_CONCURRENCY,
    storage: {
      ...(data.S3_ENDPOINT ? { endpoint: data.S3_ENDPOINT } : {}),
      region: data.S3_REGION,
      bucket: data.S3_BUCKET,
      accessKeyId: data.S3_ACCESS_KEY_ID,
      secretAccessKey: data.S3_SECRET_ACCESS_KEY,
      forcePathStyle: data.S3_FORCE_PATH_STYLE,
      signedUrlTtlSeconds: data.SIGNED_URL_TTL_SECONDS
    }
  };
}

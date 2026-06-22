import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  API_PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  REDIS_URL: z.string().url(),
  QUEUE_ATTEMPTS: z.coerce.number().int().positive().default(3),
  QUEUE_BACKOFF_DELAY_MS: z.coerce.number().int().positive().default(5000),
  QUEUE_REMOVE_ON_COMPLETE_COUNT: z.coerce.number().int().positive().default(1000),
  QUEUE_REMOVE_ON_FAIL_COUNT: z.coerce.number().int().positive().default(5000),
  JOB_UPDATES_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(1000),
  JOB_UPDATES_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().positive().default(15000),
  JOB_UPDATES_CLIENT_RETRY_MS: z.coerce.number().int().positive().default(5000),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  REFRESH_COOKIE_NAME: z.string().min(1).default('refresh_token'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  CORS_ORIGIN: z.string().url().default('http://localhost:5173'),
  S3_ENDPOINT: z.string().url().optional(),
  S3_PUBLIC_ENDPOINT: z.string().url().optional(),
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

export type ApiConfig = z.infer<typeof envSchema>;

export function loadConfig(): ApiConfig {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid API configuration: ${issues.join(', ')}`);
  }

  return parsed.data;
}

import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { prisma } from '@media/database';
import type { Logger } from '@media/logger';
import type { ApiConfig } from './config/env.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { AuthRepository } from './repositories/authRepository.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { AuthService } from './services/authService.js';

export function createApp(config: ApiConfig, logger: Logger) {
  const app = express();
  const authRepository = new AuthRepository(prisma);
  const authService = new AuthService(authRepository, {
    jwtAccessSecret: config.JWT_ACCESS_SECRET,
    accessTokenTtlSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: config.REFRESH_TOKEN_TTL_DAYS
  });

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

  app.use('/api/auth', createAuthRouter(authService, config, logger));
  app.use(createErrorHandler(logger));

  return app;
}

import { Router } from 'express';
import type { Logger } from '@media/logger';
import { z } from 'zod';
import type { ApiConfig } from '../config/env.js';
import { AppError } from '../errors/appError.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthenticateMiddleware } from '../middleware/authenticate.js';
import type { AuthService } from '../services/authService.js';
import { clearRefreshCookie, setRefreshCookie } from './authCookies.js';

const signupSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(256)
});

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(256)
});

export function createAuthRouter(authService: AuthService, config: ApiConfig, logger: Logger): Router {
  const router = Router();
  const authenticate = createAuthenticateMiddleware(config);

  router.post(
    '/signup',
    asyncHandler(async (request, response) => {
      const input = signupSchema.parse(request.body);
      const session = await authService.signup(input);

      logger.info('auth.signup.succeeded', { userId: session.user.id });
      setRefreshCookie(response, config, session.refreshToken);
      response.status(201).json({ accessToken: session.accessToken, user: session.user });
    })
  );

  router.post(
    '/login',
    asyncHandler(async (request, response) => {
      const input = loginSchema.parse(request.body);
      const session = await authService.login(input);

      logger.info('auth.login.succeeded', { userId: session.user.id });
      setRefreshCookie(response, config, session.refreshToken);
      response.json({ accessToken: session.accessToken, user: session.user });
    })
  );

  router.post(
    '/refresh',
    asyncHandler(async (request, response) => {
      const refreshToken = readRefreshToken(request.cookies, config.REFRESH_COOKIE_NAME);
      const session = await authService.refresh(refreshToken);

      logger.info('auth.refresh.succeeded', { userId: session.user.id });
      setRefreshCookie(response, config, session.refreshToken);
      response.json({ accessToken: session.accessToken, user: session.user });
    })
  );

  router.post(
    '/logout',
    asyncHandler(async (request, response) => {
      const refreshToken = readOptionalRefreshToken(request.cookies, config.REFRESH_COOKIE_NAME);

      await authService.logout(refreshToken);
      logger.info('auth.logout.succeeded');
      clearRefreshCookie(response, config);
      response.status(204).send();
    })
  );

  router.get(
    '/me',
    authenticate,
    asyncHandler(async (request, response) => {
      if (!request.user) {
        throw new AppError(401, 'unauthenticated', 'Authentication is required');
      }

      const user = await authService.getCurrentUser(request.user.id);
      logger.debug('auth.me.succeeded', { userId: user.id });
      response.json({ user });
    })
  );

  return router;
}

function readRefreshToken(cookies: unknown, cookieName: string): string {
  const refreshToken = readOptionalRefreshToken(cookies, cookieName);

  if (!refreshToken) {
    throw new AppError(401, 'missing_refresh_token', 'Refresh token cookie is required');
  }

  return refreshToken;
}

function readOptionalRefreshToken(cookies: unknown, cookieName: string): string | undefined {
  if (!cookies || typeof cookies !== 'object') {
    return undefined;
  }

  const value = (cookies as Record<string, unknown>)[cookieName];
  return typeof value === 'string' ? value : undefined;
}

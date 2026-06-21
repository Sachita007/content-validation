import type { NextFunction, Request, Response } from 'express';
import type { ApiConfig } from '../config/env.js';
import { AppError } from '../errors/appError.js';
import { verifyAccessToken } from '../services/authTokens.js';

export function createAuthenticateMiddleware(config: ApiConfig) {
  return (request: Request, _response: Response, next: NextFunction) => {
    const header = request.header('authorization');

    if (!header?.startsWith('Bearer ')) {
      next(new AppError(401, 'unauthenticated', 'Authentication is required'));
      return;
    }

    try {
      const token = header.slice('Bearer '.length);
      const payload = verifyAccessToken(token, config.JWT_ACCESS_SECRET);

      request.user = {
        id: payload.sub,
        email: payload.email
      };

      next();
    } catch {
      next(new AppError(401, 'invalid_access_token', 'Access token is invalid or expired'));
    }
  };
}

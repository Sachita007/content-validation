import type { Response } from 'express';
import type { ApiConfig } from '../config/env.js';

export function setRefreshCookie(response: Response, config: ApiConfig, refreshToken: string): void {
  response.cookie(config.REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
  });
}

export function clearRefreshCookie(response: Response, config: ApiConfig): void {
  response.clearCookie(config.REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/api/auth'
  });
}

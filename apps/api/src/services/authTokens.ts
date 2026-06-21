import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';

export type AccessTokenUser = {
  id: string;
  email: string;
};

export type AccessTokenPayload = {
  sub: string;
  email: string;
};

export function createAccessToken(
  user: AccessTokenUser,
  secret: string,
  ttlSeconds: number
): string {
  return jwt.sign(
    {
      email: user.email
    },
    secret,
    {
      expiresIn: ttlSeconds,
      subject: user.id
    }
  );
}

export function verifyAccessToken(token: string, secret: string): AccessTokenPayload {
  const decoded = jwt.verify(token, secret);

  if (typeof decoded === 'string' || typeof decoded.sub !== 'string' || typeof decoded.email !== 'string') {
    throw new Error('Invalid access token payload');
  }

  return {
    sub: decoded.sub,
    email: decoded.email
  };
}

export function createRefreshTokenValue(): string {
  return randomBytes(48).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function getRefreshTokenExpiry(ttlDays: number, now = new Date()): Date {
  const expiresAt = new Date(now);
  expiresAt.setDate(expiresAt.getDate() + ttlDays);
  return expiresAt;
}

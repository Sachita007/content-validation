import { describe, expect, it } from 'vitest';
import {
  createAccessToken,
  getRefreshTokenExpiry,
  hashRefreshToken,
  verifyAccessToken
} from '../src/services/authTokens';
import { hashPassword, verifyPassword } from '../src/services/passwords';

const secret = 'test-secret-with-more-than-thirty-two-characters';

describe('auth token utilities', () => {
  it('creates verifiable access tokens with user identity', () => {
    const token = createAccessToken({ id: 'user-1', email: 'user@example.com' }, secret, 60);
    const payload = verifyAccessToken(token, secret);

    expect(payload).toEqual({ sub: 'user-1', email: 'user@example.com' });
  });

  it('hashes refresh tokens without keeping the raw token value', () => {
    const token = 'refresh-token-value';
    const hash = hashRefreshToken(token);

    expect(hash).not.toBe(token);
    expect(hash).toBe(hashRefreshToken(token));
  });

  it('computes refresh token expiry from the configured ttl', () => {
    const now = new Date('2026-06-21T00:00:00.000Z');

    expect(getRefreshTokenExpiry(30, now).toISOString()).toBe('2026-07-21T00:00:00.000Z');
  });
});

describe('password utilities', () => {
  it('hashes and verifies passwords', async () => {
    const passwordHash = await hashPassword('correct-password');

    await expect(verifyPassword('correct-password', passwordHash)).resolves.toBe(true);
    await expect(verifyPassword('wrong-password', passwordHash)).resolves.toBe(false);
  });
});

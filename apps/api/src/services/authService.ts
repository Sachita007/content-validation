import { AppError } from '../errors/appError.js';
import type { AuthRepository, AuthUserRecord } from '../repositories/authRepository.js';
import {
  createAccessToken,
  createRefreshTokenValue,
  getRefreshTokenExpiry,
  hashRefreshToken
} from './authTokens.js';
import { hashPassword, verifyPassword } from './passwords.js';

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
};

export type PublicUser = {
  id: string;
  name: string;
  email: string;
};

export type AuthServiceConfig = {
  jwtAccessSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
};

export type SignupInput = {
  name: string;
  email: string;
  password: string;
};

export type LoginInput = {
  email: string;
  password: string;
};

type CreatedSession = AuthSession & {
  refreshTokenRecordId: string;
};

export class AuthService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly config: AuthServiceConfig
  ) {}

  async signup(input: SignupInput): Promise<AuthSession> {
    const email = input.email.toLowerCase().trim();
    const existingUser = await this.repository.findUserByEmail(email);

    if (existingUser) {
      throw new AppError(409, 'email_already_registered', 'Email is already registered');
    }

    const passwordHash = await hashPassword(input.password);
    const user = await this.repository.createUser({
      name: input.name.trim(),
      email,
      passwordHash
    });

    return this.createSession(user);
  }

  async login(input: LoginInput): Promise<AuthSession> {
    const email = input.email.toLowerCase().trim();
    const user = await this.repository.findUserByEmail(email);

    if (!user) {
      throw new AppError(401, 'invalid_credentials', 'Invalid email or password');
    }

    const passwordMatches = await verifyPassword(input.password, user.passwordHash);

    if (!passwordMatches) {
      throw new AppError(401, 'invalid_credentials', 'Invalid email or password');
    }

    return this.createSession(user);
  }

  async refresh(refreshToken: string): Promise<AuthSession> {
    const tokenHash = hashRefreshToken(refreshToken);
    const storedToken = await this.repository.findRefreshTokenByHash(tokenHash);

    if (!storedToken || storedToken.revokedAt || storedToken.expiresAt <= new Date()) {
      throw new AppError(401, 'invalid_refresh_token', 'Refresh token is invalid or expired');
    }

    const session = await this.createSessionWithRecordId(storedToken.user);

    await this.repository.revokeRefreshToken(storedToken.id, session.refreshTokenRecordId);

    return this.toPublicSession(session);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) {
      return;
    }

    const storedToken = await this.repository.findRefreshTokenByHash(hashRefreshToken(refreshToken));

    if (storedToken && !storedToken.revokedAt) {
      await this.repository.revokeRefreshToken(storedToken.id);
    }
  }

  async getCurrentUser(userId: string): Promise<PublicUser> {
    const user = await this.repository.findUserById(userId);

    if (!user) {
      throw new AppError(404, 'user_not_found', 'User was not found');
    }

    return user;
  }

  private async createSession(user: AuthUserRecord): Promise<AuthSession> {
    const session = await this.createSessionWithRecordId(user);

    return this.toPublicSession(session);
  }

  private async createSessionWithRecordId(user: AuthUserRecord): Promise<CreatedSession> {
    const refreshToken = createRefreshTokenValue();
    const tokenHash = hashRefreshToken(refreshToken);
    const expiresAt = getRefreshTokenExpiry(this.config.refreshTokenTtlDays);

    const refreshTokenRecord = await this.repository.createRefreshToken({
      userId: user.id,
      tokenHash,
      expiresAt
    });

    return {
      accessToken: createAccessToken(user, this.config.jwtAccessSecret, this.config.accessTokenTtlSeconds),
      refreshToken,
      refreshTokenRecordId: refreshTokenRecord.id,
      user: {
        id: user.id,
        name: user.name,
        email: user.email
      }
    };
  }

  private toPublicSession(session: CreatedSession): AuthSession {
    return {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      user: session.user
    };
  }
}

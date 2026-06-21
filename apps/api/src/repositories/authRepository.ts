import type { PrismaClient } from '@media/database';

export type AuthUserRecord = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
};

export type RefreshTokenRecord = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  user: AuthUserRecord;
};

export type CreateUserInput = {
  name: string;
  email: string;
  passwordHash: string;
};

export type CreateRefreshTokenInput = {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
};

export class AuthRepository {
  constructor(private readonly db: PrismaClient) {}

  findUserByEmail(email: string): Promise<AuthUserRecord | null> {
    return this.db.user.findUnique({
      where: { email }
    });
  }

  findUserById(id: string): Promise<Omit<AuthUserRecord, 'passwordHash'> | null> {
    return this.db.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true
      }
    });
  }

  createUser(input: CreateUserInput): Promise<AuthUserRecord> {
    return this.db.user.create({
      data: input
    });
  }

  createRefreshToken(input: CreateRefreshTokenInput): Promise<{ id: string }> {
    return this.db.refreshToken.create({
      data: input,
      select: { id: true }
    });
  }

  findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return this.db.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true }
    });
  }

  revokeRefreshToken(id: string, replacedByTokenId?: string): Promise<void> {
    return this.db.refreshToken
      .update({
        where: { id },
        data: {
          revokedAt: new Date(),
          replacedByTokenId: replacedByTokenId ?? null
        }
      })
      .then(() => undefined);
  }
}

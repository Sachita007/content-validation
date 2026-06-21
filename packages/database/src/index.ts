import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

export type { Prisma, PrismaClient } from '@prisma/client';
export { AttemptStatus, JobStatus, NotificationType } from '@prisma/client';

type GlobalWithPrisma = typeof globalThis & {
  prismaClient?: PrismaClient;
};

const globalWithPrisma = globalThis as GlobalWithPrisma;

export function getPrismaClient(databaseUrl = process.env.DATABASE_URL): PrismaClient {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to create a Prisma client');
  }

  if (globalWithPrisma.prismaClient) {
    return globalWithPrisma.prismaClient;
  }

  const prismaClient = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: databaseUrl
    })
  });

  if (process.env.NODE_ENV !== 'production') {
    globalWithPrisma.prismaClient = prismaClient;
  }

  return prismaClient;
}

export async function disconnectPrisma(): Promise<void> {
  await globalWithPrisma.prismaClient?.$disconnect();
  delete globalWithPrisma.prismaClient;
}

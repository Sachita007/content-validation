import { PrismaClient } from '@prisma/client';
export type { Prisma, PrismaClient } from '@prisma/client';
export { AttemptStatus, JobStatus, NotificationType } from '@prisma/client';

type GlobalWithPrisma = typeof globalThis & {
  prismaClient?: PrismaClient;
};

const globalWithPrisma = globalThis as GlobalWithPrisma;

export const prisma = globalWithPrisma.prismaClient ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalWithPrisma.prismaClient = prisma;
}

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
}

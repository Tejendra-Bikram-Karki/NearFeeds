import { createPrismaClient, type PrismaClient } from '@nearfeeds/database';
import { WORKER_CONFIG } from '../config/config.module';
import type { WorkerEnv } from '../config/env';

export const WORKER_PRISMA = Symbol('WORKER_PRISMA');

export const workerPrismaProvider = {
  provide: WORKER_PRISMA,
  inject: [WORKER_CONFIG],
  useFactory: (config: WorkerEnv): PrismaClient =>
    createPrismaClient({
      connectionString: config.DATABASE_URL,
      applicationName: 'nearfeeds-worker',
    }),
};

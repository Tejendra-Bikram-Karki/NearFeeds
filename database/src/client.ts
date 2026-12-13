import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

export interface CreatePrismaClientOptions {
  connectionString: string;
  /** Maximum pooled connections for this process. */
  maxConnections?: number;
  /** Abort statements that run longer than this, in milliseconds. */
  statementTimeoutMs?: number;
  /** Name shown in pg_stat_activity, e.g. "nearfeeds-api". */
  applicationName?: string;
}

/** Creates a Prisma client backed by node-postgres. One per process. */
export function createPrismaClient(options: CreatePrismaClientOptions): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: options.connectionString,
    max: options.maxConnections ?? 10,
    statement_timeout: options.statementTimeoutMs ?? 15_000,
    application_name: options.applicationName ?? 'nearfeeds',
  });
  return new PrismaClient({ adapter });
}

export { PrismaClient };

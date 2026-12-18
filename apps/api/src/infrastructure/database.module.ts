import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createPrismaClient, PrismaClient } from '@nearfeeds/database';
import { API_CONFIG } from '../config/config.module';
import type { ApiEnv } from '../config/env';

/** Injection token for the process-wide Prisma client. */
export const PRISMA = Symbol('PRISMA');

@Global()
@Module({
  providers: [
    {
      provide: PRISMA,
      inject: [API_CONFIG],
      useFactory: (config: ApiEnv): PrismaClient =>
        createPrismaClient({
          connectionString: config.DATABASE_URL,
          maxConnections: config.DB_POOL_MAX,
          applicationName: 'nearfeeds-api',
        }),
    },
  ],
  exports: [PRISMA],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async onApplicationShutdown(): Promise<void> {
    await this.prisma.$disconnect();
  }
}

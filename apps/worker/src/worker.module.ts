import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { ConfigModule, WORKER_CONFIG } from './config/config.module';
import type { WorkerEnv } from './config/env';
import { JobImportModule } from './job-import/job-import.module';
import { RedisModule } from './redis.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SystemModule } from './system/system.module';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [WORKER_CONFIG],
      useFactory: (config: WorkerEnv) => ({
        pinoHttp: {
          level: config.LOG_LEVEL,
          customProps: () => ({ service: 'worker' }),
          ...(config.NODE_ENV === 'development'
            ? { transport: { target: 'pino-pretty', options: { singleLine: true } } }
            : {}),
        },
      }),
    }),
    BullModule.forRootAsync({
      inject: [WORKER_CONFIG],
      useFactory: (config: WorkerEnv) => ({
        connection: { url: config.REDIS_URL, connectionName: 'nearfeeds-worker' },
        prefix: 'nearfeeds',
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 5_000 },
          removeOnComplete: 1_000,
          removeOnFail: 5_000,
        },
      }),
    }),
    RedisModule,
    SystemModule,
    NotificationsModule,
    JobImportModule,
  ],
})
export class WorkerModule {}

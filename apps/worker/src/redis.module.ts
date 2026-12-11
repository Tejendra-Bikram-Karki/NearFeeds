import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import { WORKER_CONFIG } from './config/config.module';
import type { WorkerEnv } from './config/env';

/** Plain Redis connection for worker state (BullMQ keeps its own connections). */
export const REDIS = Symbol('REDIS');

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [WORKER_CONFIG],
      useFactory: (config: WorkerEnv): Redis =>
        new Redis(config.REDIS_URL, { connectionName: 'nearfeeds-worker-state' }),
    },
  ],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit().catch(() => this.redis.disconnect());
  }
}

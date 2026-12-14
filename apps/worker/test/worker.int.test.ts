import 'reflect-metadata';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { WORKER_HEARTBEAT_KEY } from '@nearfeeds/constants';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLocalEnvFile } from '../src/config/env';
import { MAILER } from '../src/notifications/mailer';
import { WorkerModule } from '../src/worker.module';

/** Starts the real worker against Redis and waits for the scheduled heartbeat job. */
describe('worker foundation', () => {
  let app: INestApplicationContext;
  let redis: Redis;

  beforeAll(async () => {
    loadLocalEnvFile();
    process.env['LOG_LEVEL'] = 'warn';
    redis = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379');
    await redis.del(WORKER_HEARTBEAT_KEY);
    // Emails go nowhere here; the outbox itself is covered in notifications.int.test.ts.
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(MAILER)
      .useValue({ send: async () => undefined })
      .compile();
    app = moduleRef;
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await redis.quit();
  });

  it('runs the heartbeat scheduler and records a fresh heartbeat', async () => {
    const deadline = Date.now() + 15_000;
    let value: string | null = null;
    while (Date.now() < deadline && !value) {
      value = await redis.get(WORKER_HEARTBEAT_KEY);
      if (!value) await new Promise((r) => setTimeout(r, 250));
    }
    expect(value).not.toBeNull();
    expect(Date.now() - Number(value)).toBeLessThan(20_000);
  });
});

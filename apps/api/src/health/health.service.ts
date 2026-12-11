import { Inject, Injectable } from '@nestjs/common';
import { WORKER_HEARTBEAT_KEY, WORKER_HEARTBEAT_STALE_MS } from '@nearfeeds/constants';
import { PrismaClient } from '@nearfeeds/database';
import { Redis } from 'ioredis';
import { PRISMA } from '../infrastructure/database.module';
import { REDIS } from '../infrastructure/redis.module';

export type CheckStatus = 'up' | 'down';

export interface ReadinessReport {
  status: 'ok' | 'degraded' | 'down';
  checks: {
    database: { status: CheckStatus; postgis?: string; latencyMs?: number };
    redis: { status: CheckStatus; latencyMs?: number };
    worker: { status: CheckStatus; lastHeartbeatAt?: string };
  };
}

const CHECK_TIMEOUT_MS = 2_000;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('check timed out')), CHECK_TIMEOUT_MS).unref(),
    ),
  ]);
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /**
   * Database and Redis are required to serve traffic. A missing worker only
   * degrades the service (background jobs wait in the queue), so it does not
   * take the API out of rotation.
   */
  async readiness(): Promise<ReadinessReport> {
    const [database, redis, worker] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkWorker(),
    ]);
    const required = database.status === 'up' && redis.status === 'up';
    return {
      status: !required ? 'down' : worker.status === 'up' ? 'ok' : 'degraded',
      checks: { database, redis, worker },
    };
  }

  private async checkDatabase(): Promise<ReadinessReport['checks']['database']> {
    const started = performance.now();
    try {
      const [row] = await withTimeout(
        this.prisma.$queryRaw<{ postgis: string }[]>`SELECT postgis_lib_version() AS postgis`,
      );
      return {
        status: 'up',
        ...(row ? { postgis: row.postgis } : {}),
        latencyMs: Math.round(performance.now() - started),
      };
    } catch {
      return { status: 'down' };
    }
  }

  private async checkRedis(): Promise<ReadinessReport['checks']['redis']> {
    const started = performance.now();
    try {
      await withTimeout(this.redis.ping());
      return { status: 'up', latencyMs: Math.round(performance.now() - started) };
    } catch {
      return { status: 'down' };
    }
  }

  private async checkWorker(): Promise<ReadinessReport['checks']['worker']> {
    try {
      const value = await withTimeout(this.redis.get(WORKER_HEARTBEAT_KEY));
      const at = value ? Number(value) : Number.NaN;
      if (!Number.isFinite(at)) return { status: 'down' };
      const fresh = Date.now() - at <= WORKER_HEARTBEAT_STALE_MS;
      return { status: fresh ? 'up' : 'down', lastHeartbeatAt: new Date(at).toISOString() };
    } catch {
      return { status: 'down' };
    }
  }
}

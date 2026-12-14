import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ERROR_CODES } from '@nearfeeds/constants';
import type { Redis } from 'ioredis';
import { API_CONFIG } from '../config/config.module';
import type { ApiEnv } from '../config/env';
import { REDIS } from '../infrastructure/redis.module';
import { ProblemException } from './problem-details';

export class RateLimitedException extends ProblemException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      HttpStatus.TOO_MANY_REQUESTS,
      ERROR_CODES.RATE_LIMITED,
      'Too many attempts. Please wait and try again.',
    );
  }
}

/**
 * Fixed-window counters in Redis. If Redis is unreachable the limiter
 * lets the request through and logs it, so an outage does not lock
 * everyone out; argon2 hashing still bounds password guessing speed.
 */
@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);

  private readonly enabled: boolean;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(API_CONFIG) config: ApiEnv,
  ) {
    this.enabled = config.RATE_LIMITS_ENABLED;
  }

  /** Counts one attempt and throws 429 once `max` is exceeded in the window. */
  async consume(bucket: string, key: string, [max, windowSeconds]: readonly [number, number]) {
    if (!this.enabled) return;
    const redisKey = `rl:${bucket}:${key}`;
    let count: number;
    let ttl: number;
    try {
      const results = await this.redis
        .multi()
        .incr(redisKey)
        .expire(redisKey, windowSeconds, 'NX')
        .ttl(redisKey)
        .exec();
      count = Number(results?.[0]?.[1] ?? 0);
      ttl = Number(results?.[2]?.[1] ?? windowSeconds);
    } catch (error) {
      this.logger.warn({ err: error, bucket }, 'Rate limiter unavailable; allowing request');
      return;
    }
    if (count > max) throw new RateLimitedException(ttl > 0 ? ttl : windowSeconds);
  }

  async reset(bucket: string, key: string): Promise<void> {
    await this.redis.del(`rl:${bucket}:${key}`).catch(() => undefined);
  }
}

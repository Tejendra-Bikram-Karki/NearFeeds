import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { QUEUES, WORKER_HEARTBEAT_INTERVAL_MS } from '@nearfeeds/constants';
import { type Job, Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { REDIS } from '../redis.module';
import { writeHeartbeat } from './heartbeat';

export const SYSTEM_JOBS = {
  HEARTBEAT: 'heartbeat',
} as const;

/** Processes platform-level jobs on the `system` queue. */
@Processor(QUEUES.SYSTEM)
export class SystemProcessor extends WorkerHost {
  private readonly logger = new Logger(SystemProcessor.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {
    super();
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case SYSTEM_JOBS.HEARTBEAT: {
        await writeHeartbeat(this.redis);
        return;
      }
      default:
        // Unknown jobs fail loudly instead of being silently dropped.
        this.logger.error({ jobName: job.name, jobId: job.id }, 'Unknown system job');
        throw new Error(`Unknown system job: ${job.name}`);
    }
  }
}

/**
 * Registers recurring jobs with BullMQ Job Schedulers (BullMQ 6 removed the
 * legacy repeat option). Upserting is idempotent, so restarts and several
 * worker instances never create duplicates.
 */
@Injectable()
export class SystemScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue(QUEUES.SYSTEM) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      SYSTEM_JOBS.HEARTBEAT,
      { every: WORKER_HEARTBEAT_INTERVAL_MS, immediately: true },
      {
        name: SYSTEM_JOBS.HEARTBEAT,
        opts: { removeOnComplete: 10, removeOnFail: 100 },
      },
    );
  }
}

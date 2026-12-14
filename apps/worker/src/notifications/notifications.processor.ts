import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { NOTIFICATION_DISPATCH_INTERVAL_MS, QUEUES } from '@nearfeeds/constants';
import { type Job, Queue } from 'bullmq';
import { NotificationDispatcher } from './notification-dispatcher';

export const NOTIFICATION_JOBS = {
  DISPATCH_EMAILS: 'dispatch-emails',
} as const;

/** Runs notification jobs on the `notifications` queue. */
@Processor(QUEUES.NOTIFICATIONS)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(private readonly dispatcher: NotificationDispatcher) {
    super();
  }

  async process(job: Job): Promise<number> {
    switch (job.name) {
      case NOTIFICATION_JOBS.DISPATCH_EMAILS:
        return this.dispatcher.dispatch();
      default:
        this.logger.error({ jobName: job.name, jobId: job.id }, 'Unknown notifications job');
        throw new Error(`Unknown notifications job: ${job.name}`);
    }
  }
}

/** Sends pending emails every few seconds (idempotent scheduler upsert). */
@Injectable()
export class NotificationsScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue(QUEUES.NOTIFICATIONS) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      NOTIFICATION_JOBS.DISPATCH_EMAILS,
      { every: NOTIFICATION_DISPATCH_INTERVAL_MS, immediately: true },
      {
        name: NOTIFICATION_JOBS.DISPATCH_EMAILS,
        opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 100 },
      },
    );
  }
}

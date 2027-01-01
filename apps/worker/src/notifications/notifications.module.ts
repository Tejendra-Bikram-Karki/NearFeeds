import { BullModule } from '@nestjs/bullmq';
import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { QUEUES } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { WORKER_CONFIG } from '../config/config.module';
import { WORKER_PRISMA, workerPrismaProvider } from './database.provider';
import { MAILER, type Mailer, createMailer } from './mailer';
import { Cleanup } from './cleanup';
import { Housekeeping } from './housekeeping';
import { NotificationDispatcher } from './notification-dispatcher';
import { NotificationsProcessor, NotificationsScheduler } from './notifications.processor';

/** Delivers notification emails from the outbox table. */
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.NOTIFICATIONS })],
  providers: [
    workerPrismaProvider,
    { provide: MAILER, inject: [WORKER_CONFIG], useFactory: createMailer },
    NotificationDispatcher,
    Housekeeping,
    Cleanup,
    NotificationsProcessor,
    NotificationsScheduler,
  ],
  exports: [NotificationDispatcher, WORKER_PRISMA],
})
export class NotificationsModule implements OnApplicationShutdown {
  constructor(
    @Inject(WORKER_PRISMA) private readonly prisma: PrismaClient,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    this.mailer.close?.();
    await this.prisma.$disconnect();
  }
}

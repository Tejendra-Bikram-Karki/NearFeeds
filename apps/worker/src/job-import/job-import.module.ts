import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { JOB_IMPORT_CHECK_INTERVAL_MS, QUEUES } from '@nearfeeds/constants';
import { Queue } from 'bullmq';
import { NotificationsModule } from '../notifications/notifications.module';
import { JOB_IMPORT_FETCH, JobImporter } from './job-importer';

const CHECK = 'check';

/** Its own queue, so a slow site never holds up emails. */
@Processor(QUEUES.JOB_IMPORT)
export class JobImportProcessor extends WorkerHost {
  constructor(private readonly importer: JobImporter) {
    super();
  }

  async process(): Promise<boolean> {
    return (await this.importer.runIfDue()) !== null;
  }
}

/** Every minute: starts an import when the admin's schedule (or "Import now") says so. */
@Injectable()
export class JobImportScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue(QUEUES.JOB_IMPORT) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      CHECK,
      { every: JOB_IMPORT_CHECK_INTERVAL_MS, immediately: true },
      { name: CHECK, opts: { attempts: 1, removeOnComplete: 10, removeOnFail: 100 } },
    );
  }
}

/** Brings jobs in from other sites while an admin has it switched on. */
@Module({
  imports: [
    BullModule.registerQueue({ name: QUEUES.JOB_IMPORT }),
    // Shares the worker's one database pool.
    NotificationsModule,
  ],
  providers: [
    { provide: JOB_IMPORT_FETCH, useValue: fetch },
    JobImporter,
    JobImportProcessor,
    JobImportScheduler,
  ],
})
export class JobImportModule {}

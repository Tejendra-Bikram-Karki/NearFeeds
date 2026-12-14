import { Inject, Injectable, Logger } from '@nestjs/common';
import { NOTIFICATION_DISPATCH_BATCH, NOTIFICATION_EMAIL_MAX_ATTEMPTS } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { WORKER_CONFIG } from '../config/config.module';
import type { WorkerEnv } from '../config/env';
import { WORKER_PRISMA } from './database.provider';
import { MAILER, type Mailer, renderNotificationEmail } from './mailer';

/**
 * Sends the emails for pending notifications. Rows are claimed with a short lease
 * (FOR UPDATE SKIP LOCKED), so several workers never send the same email, and a worker
 * that dies mid-send leaves the row to be retried after the lease.
 */
@Injectable()
export class NotificationDispatcher {
  private readonly logger = new Logger(NotificationDispatcher.name);

  constructor(
    @Inject(WORKER_PRISMA) private readonly prisma: PrismaClient,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(WORKER_CONFIG) private readonly config: WorkerEnv,
  ) {}

  /** Sends one batch. Returns how many emails were sent. */
  async dispatch(batch = NOTIFICATION_DISPATCH_BATCH): Promise<number> {
    const claimed = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "ops"."notifications"
         SET "email_next_attempt_at" = now() + interval '2 minutes'
       WHERE "id" IN (
         SELECT "id" FROM "ops"."notifications"
          WHERE "email_status" = 'pending' AND "email_next_attempt_at" <= now()
          ORDER BY "email_next_attempt_at"
          LIMIT ${batch}
          FOR UPDATE SKIP LOCKED)
      RETURNING "id"`;
    if (!claimed.length) return 0;

    const rows = await this.prisma.notification.findMany({
      where: { id: { in: claimed.map((c) => c.id) } },
      select: {
        id: true,
        title: true,
        body: true,
        link: true,
        emailAttempts: true,
        user: { select: { email: true, emailVerifiedAt: true, status: true, fullName: true } },
      },
    });
    const web = this.config.WEB_PUBLIC_URL.replace(/\/$/, '');
    let sent = 0;
    for (const row of rows) {
      const { user } = row;
      if (!user.email || !user.emailVerifiedAt || user.status !== 'active') {
        await this.prisma.notification.update({
          where: { id: row.id },
          data: { emailStatus: 'skipped', emailError: 'No verified email or account not active.' },
        });
        continue;
      }
      try {
        await this.mailer.send({
          to: user.email,
          ...renderNotificationEmail({
            name: user.fullName,
            title: row.title,
            body: row.body,
            url: row.link ? `${web}${row.link}` : null,
            settingsUrl: `${web}/account`,
          }),
        });
        await this.prisma.notification.update({
          where: { id: row.id },
          data: { emailStatus: 'sent', emailedAt: new Date(), emailError: null },
        });
        sent += 1;
      } catch (error) {
        const attempts = row.emailAttempts + 1;
        const failed = attempts >= NOTIFICATION_EMAIL_MAX_ATTEMPTS;
        this.logger.warn({ err: error, notificationId: row.id, attempts }, 'Email send failed');
        await this.prisma.notification.update({
          where: { id: row.id },
          data: {
            emailAttempts: attempts,
            emailStatus: failed ? 'failed' : 'pending',
            emailError: String((error as Error)?.message ?? error).slice(0, 500),
            emailNextAttemptAt: new Date(Date.now() + 2 ** attempts * 60_000),
          },
        });
      }
    }
    return sent;
  }
}

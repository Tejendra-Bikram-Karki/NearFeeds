import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import type { PrismaClient } from '@nearfeeds/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConfigModule } from '../src/config/config.module';
import { loadLocalEnvFile } from '../src/config/env';
import { WORKER_PRISMA, workerPrismaProvider } from '../src/notifications/database.provider';
import { MAILER, type MailMessage } from '../src/notifications/mailer';
import { NotificationDispatcher } from '../src/notifications/notification-dispatcher';

/** The email outbox: pending notifications are sent once, skipped or retried. */
describe('notification emails', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaClient;
  let dispatcher: NotificationDispatcher;
  const sent: MailMessage[] = [];
  let failNext = false;

  beforeAll(async () => {
    loadLocalEnvFile();
    process.env['LOG_LEVEL'] = 'warn';
    moduleRef = await Test.createTestingModule({
      imports: [ConfigModule],
      providers: [
        workerPrismaProvider,
        {
          provide: MAILER,
          useValue: {
            send: async (m: MailMessage) => {
              if (failNext) {
                failNext = false;
                throw new Error('SMTP is down');
              }
              sent.push(m);
            },
          },
        },
        NotificationDispatcher,
      ],
    }).compile();
    prisma = moduleRef.get(WORKER_PRISMA);
    dispatcher = moduleRef.get(NotificationDispatcher);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await moduleRef.close();
  });

  async function user(verified: boolean) {
    return prisma.user.create({
      data: {
        email: `worker-${randomUUID()}@example.com`,
        fullName: 'Asha Lama',
        status: 'active',
        emailVerifiedAt: verified ? new Date() : null,
      },
    });
  }

  it('sends pending emails once, skips unverified addresses and retries failures', async () => {
    const asha = await user(true);
    const unverified = await user(false);
    const notification = (userId: string, email = true) =>
      prisma.notification.create({
        data: {
          userId,
          type: 'application.status',
          title: "You're shortlisted for Cashier",
          body: 'Bhatbhateni shortlisted you for Cashier.',
          link: '/applications',
          emailStatus: email ? 'pending' : 'skipped',
        },
      });
    const good = await notification(asha.id);
    const inAppOnly = await notification(asha.id, false);
    const noEmail = await notification(unverified.id);

    // Drain everything due (other tests' rows may be pending too).
    while ((await dispatcher.dispatch()) > 0);

    const mine = sent.filter((m) => m.to === asha.email);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ subject: "You're shortlisted for Cashier" });
    expect(mine[0]!.text).toContain('Namaste Asha,');
    expect(mine[0]!.html).toContain('http://localhost:3000/applications');
    const after = await prisma.notification.findMany({
      where: { id: { in: [good.id, inAppOnly.id, noEmail.id] } },
      select: { id: true, emailStatus: true, emailedAt: true },
    });
    const by = Object.fromEntries(after.map((n) => [n.id, n]));
    expect(by[good.id]!.emailStatus).toBe('sent');
    expect(by[good.id]!.emailedAt).not.toBeNull();
    expect(by[inAppOnly.id]!.emailStatus).toBe('skipped');
    expect(by[noEmail.id]!.emailStatus).toBe('skipped');

    // Sending again does nothing.
    await dispatcher.dispatch();
    expect(sent.filter((m) => m.to === asha.email)).toHaveLength(1);

    // A failed send stays pending with a back-off.
    const retry = await notification(asha.id);
    failNext = true;
    await dispatcher.dispatch();
    const pending = await prisma.notification.findUniqueOrThrow({ where: { id: retry.id } });
    expect(pending).toMatchObject({
      emailStatus: 'pending',
      emailAttempts: 1,
      emailError: 'SMTP is down',
    });
    expect(pending.emailNextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 60_000);
  });
});

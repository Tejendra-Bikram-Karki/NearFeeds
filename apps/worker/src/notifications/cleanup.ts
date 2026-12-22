import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@nearfeeds/database';
import { WORKER_PRISMA } from './database.provider';

export const CLEANUP_INTERVAL_MS = 24 * 60 * 60_000;
const SESSION_KEEP_DAYS = 30;
const CODE_KEEP_DAYS = 7;

/**
 * Once a day: deletes sessions and one-time codes that stopped working long ago,
 * so they don't fill a small disk or keep old addresses. The sign-in history
 * people see in Account security is a separate table and is not touched.
 */
@Injectable()
export class Cleanup {
  constructor(@Inject(WORKER_PRISMA) private readonly prisma: PrismaClient) {}

  async run(now = new Date()): Promise<{ sessions: number; codes: number }> {
    const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
    const sessions = await this.prisma.userSession.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: daysAgo(SESSION_KEEP_DAYS) } },
          { revokedAt: { lt: daysAgo(SESSION_KEEP_DAYS) } },
        ],
      },
    });
    const codes = await this.prisma.userVerification.deleteMany({
      where: { expiresAt: { lt: daysAgo(CODE_KEEP_DAYS) } },
    });
    return { sessions: sessions.count, codes: codes.count };
  }
}

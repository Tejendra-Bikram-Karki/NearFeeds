import { Inject, Injectable } from '@nestjs/common';
import { SAVED_JOBS_MAX } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { conflict, notFound } from '../common/errors';
import { PRISMA } from '../infrastructure/database.module';
import { JOB_CARD_SELECT, jobCard } from './discovery.service';

/** Jobs a member bookmarked, like LinkedIn's "Saved jobs". */
@Injectable()
export class SavedJobsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  /** Saved jobs, newest first. Closed or expired ones stay, marked as no longer open. */
  async list(userId: string) {
    const rows = await this.prisma.savedListing.findMany({
      where: { userId, listing: { job: { isNot: null } } },
      orderBy: { createdAt: 'desc' },
      select: {
        createdAt: true,
        listing: {
          select: {
            ...JOB_CARD_SELECT,
            status: true,
            applications: { where: { userId }, select: { id: true } },
          },
        },
      },
    });
    const now = Date.now();
    return rows.map(({ createdAt, listing }) => ({
      savedAt: createdAt,
      open:
        listing.status === 'published' &&
        (listing.expiresAt === null || listing.expiresAt.getTime() > now),
      applied: listing.applications.length > 0,
      job: jobCard(listing, null, null),
    }));
  }

  async ids(userId: string) {
    const rows = await this.prisma.savedListing.findMany({
      where: { userId },
      select: { listingId: true },
    });
    return rows.map((r) => r.listingId);
  }

  async save(userId: string, jobId: string) {
    const job = await this.prisma.listing.findFirst({
      where: {
        id: jobId,
        status: 'published',
        expiresAt: { gt: new Date() },
        job: { isNot: null },
      },
      select: { id: true },
    });
    if (!job) throw notFound('This job is no longer open.');
    const exists = await this.prisma.savedListing.findUnique({
      where: { userId_listingId: { userId, listingId: jobId } },
    });
    if (exists) return;
    if ((await this.prisma.savedListing.count({ where: { userId } })) >= SAVED_JOBS_MAX) {
      throw conflict(`You can keep up to ${SAVED_JOBS_MAX} saved jobs. Remove some first.`);
    }
    await this.prisma.savedListing
      .create({ data: { userId, listingId: jobId } })
      .catch((e: unknown) => {
        // Saved twice at the same moment: already saved.
        if ((e as { code?: string } | null)?.code !== 'P2002') throw e;
      });
  }

  async remove(userId: string, jobId: string) {
    await this.prisma.savedListing.deleteMany({ where: { userId, listingId: jobId } });
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@nearfeeds/database';
import { PRISMA } from '../infrastructure/database.module';
import { JOB_CARD_SELECT, jobCard } from './discovery.service';

const CACHE_MS = 60_000;

/**
 * Public numbers and fresh jobs for the landing page. Cached in memory for a
 * minute so a busy home page costs a handful of queries a minute.
 */
@Injectable()
export class HomeStatsService {
  private cached: { at: number; value: Awaited<ReturnType<HomeStatsService['load']>> } | null =
    null;

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async get() {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.value;
    const value = await this.load();
    this.cached = { at: Date.now(), value };
    return value;
  }

  private async load() {
    const now = new Date();
    const live = {
      status: 'published' as const,
      expiresAt: { gt: now },
      organization: { status: 'active' as const },
      job: { isNot: null },
    };
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const [liveJobs, companies, categories, latest, areas, postsThisWeek, recentPosts, members] =
      await Promise.all([
        this.prisma.listing.count({ where: live }),
        this.prisma.organization.count({
          where: {
            status: 'active',
            listings: {
              some: { status: 'published', expiresAt: { gt: now }, job: { isNot: null } },
            },
          },
        }),
        this.prisma.category.findMany({
          where: { isActive: true, sector: { slug: 'jobs' } },
          select: {
            id: true,
            slug: true,
            name: true,
            _count: { select: { listings: { where: live } } },
          },
          orderBy: { sortOrder: 'asc' },
        }),
        this.prisma.listing.findMany({
          where: live,
          select: JOB_CARD_SELECT,
          orderBy: { publishedAt: 'desc' },
          take: 6,
        }),
        this.prisma.$queryRaw<{ district: string; jobs: bigint }[]>`
        SELECT l.district, count(*) AS jobs
        FROM market.listings li
        JOIN org.branches b ON b.id = li.branch_id
        JOIN geo.locations l ON l.id = b.location_id
        JOIN org.organizations o ON o.id = li.organization_id
        JOIN jobs.job_postings jp ON jp.listing_id = li.id
        WHERE li.status = 'published' AND li.expires_at > now() AND o.status = 'active'
          AND l.district IS NOT NULL
        GROUP BY l.district
        ORDER BY jobs DESC, l.district
        LIMIT 12`,
        this.prisma.post.count({ where: { status: 'published', createdAt: { gte: weekAgo } } }),
        // Only the kind, area and time: the feed itself stays behind sign-in.
        this.prisma.post.findMany({
          where: { status: 'published', repostOfId: null },
          orderBy: { id: 'desc' },
          take: 6,
          select: {
            id: true,
            kind: true,
            createdAt: true,
            reactionCount: true,
            commentCount: true,
            locality: { select: { name: true } },
          },
        }),
        this.prisma.user.count({ where: { status: 'active' } }),
      ]);
    return {
      liveJobs,
      companies,
      categories: categories.map(({ _count, ...c }) => ({ ...c, jobs: _count.listings })),
      latest: latest.map((row) => jobCard(row, null, null)),
      areas: areas.map((a) => ({ district: a.district, jobs: Number(a.jobs) })),
      community: {
        members,
        postsThisWeek,
        recent: recentPosts.map((p) => ({
          id: p.id,
          kind: p.kind,
          area: p.locality.name,
          at: p.createdAt,
          reactions: p.reactionCount,
          comments: p.commentCount,
        })),
      },
    };
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import { notFound } from '../common/errors';
import { PRISMA } from '../infrastructure/database.module';
import { JOB_CARD_SELECT, jobCard } from './discovery.service';

export const BROWSE_PAGE_SIZE = 20;

/**
 * "Kathmandu" -> "kathmandu", "Nawalparasi West" -> "nawalparasi-west",
 * "São Paulo" -> "sao-paulo". Accents are dropped so URLs stay plain ASCII.
 */
export function placeSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Crawlable job lists by district and by category, for search-engine landing
 * pages such as /jobs/in/pokhara and /jobs/category/it-software.
 */
@Injectable()
export class BrowseService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  private live(): Prisma.ListingWhereInput {
    return {
      status: 'published',
      expiresAt: { gt: new Date() },
      organization: { status: 'active' },
      job: { isNot: null },
    };
  }

  /** Known districts with their live job counts. */
  async districts() {
    // Every district in the place gazetteer or with an address, with live jobs counted.
    const rows = await this.prisma.$queryRaw<{ district: string; jobs: bigint }[]>`
      WITH d AS (
        SELECT DISTINCT district FROM geo.localities
        UNION
        SELECT DISTINCT district FROM geo.locations
        WHERE district IS NOT NULL AND district <> ''
      ),
      live AS (
        SELECT l.district, count(*) AS jobs
        FROM market.listings li
        JOIN org.branches b ON b.id = li.branch_id
        JOIN geo.locations l ON l.id = b.location_id
        JOIN org.organizations o ON o.id = li.organization_id
        JOIN jobs.job_postings jp ON jp.listing_id = li.id
        WHERE li.status = 'published' AND li.expires_at > now() AND o.status = 'active'
        GROUP BY l.district
      )
      SELECT d.district, coalesce(live.jobs, 0) AS jobs
      FROM d LEFT JOIN live ON live.district = d.district
      ORDER BY d.district`;
    const merged = new Map<string, { name: string; slug: string; jobs: number }>();
    for (const r of rows) {
      const slug = placeSlug(r.district);
      if (!slug) continue;
      const cur = merged.get(slug);
      if (cur) cur.jobs += Number(r.jobs);
      else merged.set(slug, { name: r.district, slug, jobs: Number(r.jobs) });
    }
    return [...merged.values()];
  }

  async categories() {
    const rows = await this.prisma.category.findMany({
      where: { isActive: true, sector: { slug: 'jobs' } },
      select: {
        slug: true,
        name: true,
        _count: { select: { listings: { where: this.live() } } },
      },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map(({ _count, ...c }) => ({ ...c, jobs: _count.listings }));
  }

  async byDistrict(slug: string, page: number) {
    const district = (await this.districts()).find((d) => d.slug === slug);
    if (!district) throw notFound('We do not know this place yet.');
    const where: Prisma.ListingWhereInput = {
      ...this.live(),
      branch: { location: { district: { equals: district.name, mode: 'insensitive' } } },
    };
    return { place: district, ...(await this.page(where, page)) };
  }

  async byCategory(slug: string, page: number) {
    const category = await this.prisma.category.findFirst({
      where: { slug, isActive: true, sector: { slug: 'jobs' } },
      select: { id: true, slug: true, name: true },
    });
    if (!category) throw notFound('We do not know this category.');
    const where: Prisma.ListingWhereInput = { ...this.live(), categoryId: category.id };
    return { category, ...(await this.page(where, page)) };
  }

  private async page(where: Prisma.ListingWhereInput, page: number) {
    const [total, rows] = await Promise.all([
      this.prisma.listing.count({ where }),
      this.prisma.listing.findMany({
        where,
        select: JOB_CARD_SELECT,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * BROWSE_PAGE_SIZE,
        take: BROWSE_PAGE_SIZE,
      }),
    ]);
    return {
      jobs: rows.map((r) => jobCard(r, null, null)),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / BROWSE_PAGE_SIZE)),
    };
  }
}

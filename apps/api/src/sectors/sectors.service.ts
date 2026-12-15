import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_ACTIONS, SECTOR_SLUGS, type SectorKind } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import type { SectorUpdateInput } from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { badRequest, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';

const SELECT = {
  id: true,
  slug: true,
  name: true,
  description: true,
  icon: true,
  isActive: true,
  sortOrder: true,
  config: true,
} as const;

function shape(row: {
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  isActive: boolean;
  sortOrder: number;
  config: unknown;
}) {
  const config = (row.config ?? {}) as { kind?: SectorKind };
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    icon: row.icon,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    kind: config.kind ?? 'place',
  };
}

/**
 * The sector registry: which kinds of listings the platform offers. Jobs is
 * always on; platform admins switch the others on when they are ready.
 */
@Injectable()
export class SectorsService {
  private cache: { at: number; value: ReturnType<typeof shape>[] } | null = null;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  /** Active sectors, cached for 30 seconds (they change rarely). */
  async active() {
    if (this.cache && Date.now() - this.cache.at < 30_000) return this.cache.value;
    const rows = await this.prisma.sector.findMany({
      where: { isActive: true },
      select: SELECT,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    const value = rows.map(shape);
    this.cache = { at: Date.now(), value };
    return value;
  }

  /** One active sector with its categories; 404 when it is off. */
  async publicSector(slug: string) {
    const row = await this.prisma.sector.findFirst({
      where: { slug, isActive: true },
      select: {
        ...SELECT,
        categories: {
          where: { isActive: true },
          select: { id: true, slug: true, name: true },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
    if (!row) throw notFound('This section is not open yet.');
    return { ...shape(row), categories: row.categories };
  }

  async adminList() {
    const now = new Date();
    const rows = await this.prisma.sector.findMany({
      select: {
        ...SELECT,
        _count: {
          select: {
            categories: true,
            listings: { where: { status: 'published', expiresAt: { gt: now } } },
          },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map((r) => ({
      ...shape(r),
      categories: r._count.categories,
      liveListings: r._count.listings,
    }));
  }

  async update(slug: string, input: SectorUpdateInput, actorUserId: string, meta: RequestMeta) {
    const row = await this.prisma.sector.findUnique({ where: { slug }, select: SELECT });
    if (!row) throw notFound('Sector not found.');
    if (slug === SECTOR_SLUGS.JOBS && input.isActive === false) {
      throw badRequest('Jobs is the core of NearFeeds and cannot be switched off.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.sector.update({
        where: { id: row.id },
        data: {
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description || null } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.SECTOR_UPDATED,
          actorUserId,
          targetType: 'sector',
          targetId: slug,
          metadata: {
            changes: Object.fromEntries(
              Object.entries(input).filter(([, v]) => v !== undefined),
            ) as Record<string, string | number | boolean>,
          },
        },
        meta,
        tx,
      );
    });
    this.cache = null;
    return (await this.adminList()).find((s) => s.slug === slug)!;
  }
}

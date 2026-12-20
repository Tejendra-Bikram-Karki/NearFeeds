import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  BUILT_IN_SECTOR_SLUGS,
  SECTOR_SLUGS,
  type SectorField,
  type SectorKind,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import type { z } from 'zod';
import type {
  SectorCreateInput,
  SectorUpdateInput,
  categoryCreateSchema,
  categoryUpdateSchema,
} from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { badRequest, conflict, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';

type CategoryCreate = z.output<typeof categoryCreateSchema>;
type CategoryUpdate = z.output<typeof categoryUpdateSchema>;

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

interface SectorConfig {
  kind?: SectorKind;
  fields?: SectorField[];
}

/** The extra fields a sector's config defines (empty when none). */
export function sectorFields(config: unknown): SectorField[] {
  const fields = (config as SectorConfig | null)?.fields;
  return Array.isArray(fields) ? fields : [];
}

function shape(row: {
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  isActive: boolean;
  sortOrder: number;
  config: unknown;
}) {
  const config = (row.config ?? {}) as SectorConfig;
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    icon: row.icon,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    kind: config.kind ?? 'place',
    fields: sectorFields(config),
    isBuiltIn: BUILT_IN_SECTOR_SLUGS.includes(row.slug),
  };
}

/** "Car rentals & hire" -> "car-rentals-hire". */
const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70) || 'category';

/**
 * The sector registry: which kinds of listings the platform offers. Jobs is
 * always on; platform admins switch the others on when they are ready, add
 * their own sectors, and define the extra fields and categories each one has.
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
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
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

  /** One sector with everything an admin can change, including all categories. */
  async adminGet(slug: string) {
    const now = new Date();
    const row = await this.prisma.sector.findUnique({
      where: { slug },
      select: {
        ...SELECT,
        categories: {
          select: {
            id: true,
            slug: true,
            name: true,
            isActive: true,
            sortOrder: true,
            _count: { select: { listings: true } },
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        },
        _count: {
          select: {
            listings: true,
          },
        },
      },
    });
    if (!row) throw notFound('Sector not found.');
    const live = await this.prisma.listing.count({
      where: { sectorId: row.id, status: 'published', expiresAt: { gt: now } },
    });
    return {
      ...shape(row),
      liveListings: live,
      totalListings: row._count.listings,
      categories: row.categories.map(({ _count, ...c }) => ({ ...c, listings: _count.listings })),
    };
  }

  async create(input: SectorCreateInput, actorUserId: string, meta: RequestMeta) {
    const taken = await this.prisma.sector.findUnique({ where: { slug: input.slug } });
    if (taken) throw conflict(`A sector with the address "${input.slug}" already exists.`);
    await this.prisma.$transaction(async (tx) => {
      await tx.sector.create({
        data: {
          slug: input.slug,
          name: input.name,
          description: input.description || null,
          icon: input.icon,
          sortOrder: input.sortOrder,
          isActive: false,
          config: { kind: input.kind, fields: [] },
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.SECTOR_CREATED,
          actorUserId,
          targetType: 'sector',
          targetId: input.slug,
          metadata: { name: input.name, kind: input.kind },
        },
        meta,
        tx,
      );
    });
    this.cache = null;
    return this.adminGet(input.slug);
  }

  async update(slug: string, input: SectorUpdateInput, actorUserId: string, meta: RequestMeta) {
    const row = await this.prisma.sector.findUnique({
      where: { slug },
      select: { ...SELECT, _count: { select: { listings: true } } },
    });
    if (!row) throw notFound('Sector not found.');
    if (slug === SECTOR_SLUGS.JOBS && input.isActive === false) {
      throw badRequest('Jobs is the core of NearFeeds and cannot be switched off.');
    }
    const config = { ...((row.config ?? {}) as SectorConfig) };
    if (input.kind !== undefined && input.kind !== (config.kind ?? 'place')) {
      if (!['place', 'offer', 'tour'].includes(config.kind ?? 'place')) {
        throw badRequest('This sector has its own pages, so its kind cannot change.');
      }
      if (row._count.listings > 0) {
        throw conflict(
          `This sector already has ${row._count.listings} listings, so its kind cannot change.`,
        );
      }
      config.kind = input.kind;
    }
    if (input.fields !== undefined) {
      if (['people', 'media', 'event'].includes(config.kind ?? '')) {
        throw badRequest(
          'Extra fields are for jobs and business sectors (places, offers and tours).',
        );
      }
      config.fields = input.fields;
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.sector.update({
        where: { id: row.id },
        data: {
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description || null } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          ...(input.icon !== undefined ? { icon: input.icon } : {}),
          config: config as unknown as Prisma.InputJsonObject,
        },
      });
      const { fields, ...rest } = input;
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.SECTOR_UPDATED,
          actorUserId,
          targetType: 'sector',
          targetId: slug,
          metadata: {
            changes: Object.fromEntries(
              Object.entries(rest).filter(([, v]) => v !== undefined),
            ) as Record<string, string | number | boolean>,
            ...(fields ? { fields: fields.map((f) => f.key) } : {}),
          },
        },
        meta,
        tx,
      );
    });
    this.cache = null;
    return (await this.adminList()).find((s) => s.slug === slug)!;
  }

  /** Deletes a sector an admin added, once nothing is listed in it. */
  async remove(slug: string, actorUserId: string, meta: RequestMeta) {
    const row = await this.prisma.sector.findUnique({
      where: { slug },
      select: { id: true, name: true, _count: { select: { listings: true } } },
    });
    if (!row) throw notFound('Sector not found.');
    if (BUILT_IN_SECTOR_SLUGS.includes(slug)) {
      throw badRequest(
        'Sectors that come with NearFeeds cannot be deleted. Switch it off instead.',
      );
    }
    if (row._count.listings > 0) {
      throw conflict(
        `${row.name} still has ${row._count.listings} listings. Switch it off instead, so they stay on record.`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.sector.delete({ where: { id: row.id } });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.SECTOR_DELETED,
          actorUserId,
          targetType: 'sector',
          targetId: slug,
          metadata: { name: row.name },
        },
        meta,
        tx,
      );
    });
    this.cache = null;
  }

  async addCategory(slug: string, input: CategoryCreate, actorUserId: string, meta: RequestMeta) {
    const sector = await this.prisma.sector.findUnique({ where: { slug }, select: { id: true } });
    if (!sector) throw notFound('Sector not found.');
    const base = slugify(input.name);
    const taken = new Set(
      (
        await this.prisma.category.findMany({
          where: { sectorId: sector.id, slug: { startsWith: base } },
          select: { slug: true },
        })
      ).map((c) => c.slug),
    );
    let categorySlug = base;
    for (let i = 2; taken.has(categorySlug); i++) categorySlug = `${base}-${i}`;
    const sameName = await this.prisma.category.findFirst({
      where: { sectorId: sector.id, name: { equals: input.name, mode: 'insensitive' } },
    });
    if (sameName) throw conflict(`There is already a category called ${sameName.name}.`);
    await this.prisma.$transaction(async (tx) => {
      await tx.category.create({
        data: {
          sectorId: sector.id,
          slug: categorySlug,
          name: input.name,
          sortOrder: input.sortOrder,
        },
      });
      await this.categoryAudit(tx, slug, 'added', input.name, actorUserId, meta);
    });
    return this.adminGet(slug);
  }

  async updateCategory(
    slug: string,
    categoryId: string,
    input: CategoryUpdate,
    actorUserId: string,
    meta: RequestMeta,
  ) {
    const category = await this.category(slug, categoryId);
    await this.prisma.$transaction(async (tx) => {
      await tx.category.update({
        where: { id: category.id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        },
      });
      await this.categoryAudit(tx, slug, 'updated', input.name ?? category.name, actorUserId, meta);
    });
    return this.adminGet(slug);
  }

  /** Deletes a category. Its listings stay, without a category. */
  async removeCategory(slug: string, categoryId: string, actorUserId: string, meta: RequestMeta) {
    const category = await this.category(slug, categoryId);
    await this.prisma.$transaction(async (tx) => {
      await tx.category.delete({ where: { id: category.id } });
      await this.categoryAudit(tx, slug, 'deleted', category.name, actorUserId, meta);
    });
    return this.adminGet(slug);
  }

  private async category(slug: string, categoryId: string) {
    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, sector: { slug } },
      select: { id: true, name: true },
    });
    if (!category) throw notFound('Category not found.');
    return category;
  }

  private categoryAudit(
    tx: Prisma.TransactionClient,
    slug: string,
    change: string,
    name: string,
    actorUserId: string,
    meta: RequestMeta,
  ) {
    return this.audit.record(
      {
        action: AUDIT_ACTIONS.CATEGORY_CHANGED,
        actorUserId,
        targetType: 'sector',
        targetId: slug,
        metadata: { change, category: name },
      },
      meta,
      tx,
    );
  }
}

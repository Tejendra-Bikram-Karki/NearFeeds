import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  BUSINESS_KINDS,
  BUSINESS_LISTING_RULES,
  type BusinessKind,
  ORGANIZATION_PERMISSIONS,
  PLATFORM_PERMISSIONS,
  type SectorField,
  type SectorFieldValue,
  currencyForCountry,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import {
  type adminListingQuerySchema,
  type businessListingSchema,
  checkSectorFieldValues,
  type exploreQuerySchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import { badRequest, conflict, invalid, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { LOCATION_SUMMARY_SELECT, LocationService } from '../geo/location.service';
import { PRISMA } from '../infrastructure/database.module';
import { StorageService } from '../infrastructure/storage.service';
import { effectiveStatus } from '../jobs/jobs.service';
import { OrgAccessService } from '../organizations/org-access.service';
import { SettingsService } from '../platform/settings.service';
import { sectorFields } from '../sectors/sectors.service';

type ListingInput = z.output<typeof businessListingSchema>;
type ExploreQuery = z.output<typeof exploreQuerySchema>;
type AdminQuery = z.output<typeof adminListingQuerySchema>;
type Action = 'publish' | 'pause' | 'resume' | 'close';
type Point = { lat: number; lng: number };

const point = (p: Point) =>
  Prisma.sql`ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography`;

const BUSINESS_SELECT = {
  kind: true,
  priceMin: true,
  priceMax: true,
  currency: true,
  priceUnit: true,
  discountPercent: true,
  offerCode: true,
  startsAt: true,
  endsAt: true,
  durationDays: true,
  phone: true,
  website: true,
  openingHours: true,
  features: true,
  customFields: true,
  location: { select: LOCATION_SUMMARY_SELECT },
  imageIds: true,
  source: true,
  externalId: true,
} as const satisfies Prisma.BusinessListingSelect;

export const LISTING_SELECT = {
  id: true,
  organizationId: true,
  title: true,
  description: true,
  status: true,
  moderationReason: true,
  lifetimeDays: true,
  publishedAt: true,
  expiresAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  promotionTier: true,
  promotedUntil: true,
  sector: { select: { slug: true, name: true, icon: true, config: true } },
  category: { select: { id: true, slug: true, name: true } },
  branch: { select: { id: true, name: true, location: { select: LOCATION_SUMMARY_SELECT } } },
  business: { select: BUSINESS_SELECT },
} as const satisfies Prisma.ListingSelect;

type ListingRow = Prisma.ListingGetPayload<{ select: typeof LISTING_SELECT }>;

/** A listing's extra field values with their labels, in the sector's field order. */
export function fieldDetails(config: unknown, values: unknown, onlyCard = false) {
  const saved = (values ?? {}) as Record<string, SectorFieldValue>;
  return sectorFields(config)
    .filter((f: SectorField) => saved[f.key] !== undefined && (!onlyCard || f.showOnCard))
    .map((f) => ({ key: f.key, label: f.label, type: f.type, value: saved[f.key]! }));
}

export function shapeListing(row: ListingRow) {
  const { business, sector, ...listing } = row;
  if (!business) throw new Error(`Listing ${row.id} has no business details`);
  const { config, ...sectorInfo } = sector;
  const { location: spot, ...details } = business;
  return {
    ...listing,
    sector: sectorInfo,
    ...details,
    /** The listing's own map pin, when it is not at the branch. */
    spot,
    customFields: (business.customFields ?? {}) as Record<string, SectorFieldValue>,
    details: fieldDetails(config, business.customFields),
    displayStatus: effectiveStatus(row),
  };
}

const CARD_SELECT = {
  id: true,
  title: true,
  publishedAt: true,
  promotionTier: true,
  promotedUntil: true,
  sector: { select: { slug: true, name: true, config: true } },
  category: { select: { slug: true, name: true } },
  organization: { select: { name: true, slug: true, verification: true } },
  branch: { select: { location: { select: { municipality: true, district: true } } } },
  business: {
    select: {
      kind: true,
      priceMin: true,
      priceMax: true,
      currency: true,
      priceUnit: true,
      discountPercent: true,
      endsAt: true,
      durationDays: true,
      imageIds: true,
      customFields: true,
      location: { select: { municipality: true, district: true } },
    },
  },
} as const satisfies Prisma.ListingSelect;
type CardRow = Prisma.ListingGetPayload<{ select: typeof CARD_SELECT }>;

function card(
  row: CardRow,
  meters: number | null,
  pin: { lat: number; lng: number } | null = null,
) {
  const b = row.business!;
  const loc = b.location ?? row.branch?.location;
  const area =
    loc?.municipality && loc.district && loc.municipality !== loc.district
      ? `${loc.municipality}, ${loc.district}`
      : (loc?.municipality ?? loc?.district ?? null);
  return {
    id: row.id,
    title: row.title,
    publishedAt: row.publishedAt,
    sector: { slug: row.sector.slug, name: row.sector.name },
    category: row.category,
    organization: row.organization,
    area,
    kind: b.kind,
    priceMin: b.priceMin,
    priceMax: b.priceMax,
    currency: b.currency,
    priceUnit: b.priceUnit,
    discountPercent: b.discountPercent,
    endsAt: b.endsAt,
    durationDays: b.durationDays,
    imageId: b.imageIds[0] ?? null,
    highlights: fieldDetails(row.sector.config, b.customFields, true),
    distanceKm: meters === null ? null : Math.round(meters / 100) / 10,
    /** Where the place is (its own pin, else its branch), for the explore map. */
    pin,
    boost:
      row.promotedUntil && row.promotedUntil > new Date()
        ? (row.promotionTier ?? 'featured')
        : null,
  };
}

const MODERATED_FIELDS = ['title', 'description'] as const;

/**
 * Business listings: places, offers and tours that organizations post in the
 * sectors a platform admin has switched on. They follow the jobs lifecycle:
 * Business Verified organizations publish at once, others wait for a moderator.
 */
@Injectable()
export class ListingsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly orgAccess: OrgAccessService,
    private readonly access: AccessService,
    private readonly locations: LocationService,
    private readonly billing: BillingService,
    private readonly settings: SettingsService,
  ) {}

  /** An open sector that businesses list in, with its kind. */
  private async sector(slug: string) {
    const sector = await this.prisma.sector.findUnique({
      where: { slug },
      select: { id: true, slug: true, isActive: true, config: true },
    });
    const kind = (sector?.config as { kind?: string } | undefined)?.kind;
    if (
      !sector ||
      !sector.isActive ||
      !(BUSINESS_KINDS as readonly string[]).includes(kind ?? '')
    ) {
      throw badRequest('This sector is not open for listings.');
    }
    return {
      id: sector.id,
      slug: sector.slug,
      kind: kind as BusinessKind,
      fields: sectorFields(sector.config),
    };
  }

  private async checkRefs(
    orgId: string,
    userId: string,
    sectorId: string,
    kind: BusinessKind,
    input: ListingInput,
    currentImages: string[] = [],
  ): Promise<string> {
    if (input.categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: input.categoryId, sectorId, isActive: true },
      });
      if (!category) throw badRequest('Choose a category from the list.');
    }
    const branch = await this.prisma.branch.findFirst({
      where: { id: input.branchId, organizationId: orgId, isActive: true },
      select: { location: { select: { countryCode: true } } },
    });
    if (!branch) throw badRequest('Choose an active branch of this organization.');
    if (kind === 'offer' && !input.endsAt) throw badRequest('Give the offer an end date.');
    const fresh = input.imageIds.filter((id) => !currentImages.includes(id));
    if (fresh.length) {
      const ready = await this.prisma.document.count({
        where: {
          id: { in: fresh },
          ownerUserId: userId,
          kind: 'listing_image',
          status: 'ready',
        },
      });
      if (ready !== new Set(fresh).size) {
        throw badRequest('One of the photos is not uploaded yet. Add it again.');
      }
    }
    return input.currency ?? currencyForCountry(branch.location?.countryCode);
  }

  /** The listing's extra field values, checked against the sector's fields. */
  private customFields(fields: SectorField[], input: ListingInput) {
    const checked = checkSectorFieldValues(fields, input.fields);
    if (checked.errors.length) {
      throw invalid(checked.errors[0]!.message, checked.errors);
    }
    return checked.values;
  }

  private details(
    kind: BusinessKind,
    input: ListingInput,
    currency: string,
    customFields: Record<string, SectorFieldValue>,
  ) {
    return {
      customFields,
      kind,
      priceMin: input.priceMin ?? null,
      priceMax: input.priceMax ?? null,
      currency,
      priceUnit: input.priceUnit ?? null,
      discountPercent: kind === 'offer' ? (input.discountPercent ?? null) : null,
      offerCode: kind === 'offer' ? (input.offerCode ?? null) : null,
      startsAt: kind === 'place' ? null : (input.startsAt ?? null),
      endsAt: kind === 'place' ? null : (input.endsAt ?? null),
      durationDays: kind === 'tour' ? (input.durationDays ?? null) : null,
      phone: input.phone ?? null,
      website: input.website ?? null,
      openingHours: kind === 'tour' ? null : (input.openingHours ?? null),
      features: [...new Set(input.features)],
      imageIds: [...new Set(input.imageIds)],
    };
  }

  async list(orgId: string, status?: string) {
    const rows = await this.prisma.listing.findMany({
      where: {
        organizationId: orgId,
        business: { isNot: null },
        ...(status ? { status: status as never } : {}),
      },
      select: LISTING_SELECT,
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });
    return rows.map(shapeListing);
  }

  async get(orgId: string, listingId: string) {
    const row = await this.prisma.listing.findFirst({
      where: { id: listingId, organizationId: orgId, business: { isNot: null } },
      select: LISTING_SELECT,
    });
    if (!row) throw notFound('Listing not found.');
    return shapeListing(row);
  }

  async create(orgId: string, userId: string, input: ListingInput, meta: RequestMeta) {
    const sector = await this.sector(input.sector);
    const customFields = this.customFields(sector.fields, input);
    const currency = await this.checkRefs(orgId, userId, sector.id, sector.kind, input);
    const id = await this.prisma.$transaction(async (tx) => {
      const locationId = input.location
        ? await this.locations.create(input.location, { snap: false }, tx)
        : null;
      const listing = await tx.listing.create({
        data: {
          sectorId: sector.id,
          organizationId: orgId,
          branchId: input.branchId,
          categoryId: input.categoryId ?? null,
          createdById: userId,
          title: input.title,
          description: input.description,
          lifetimeDays: input.lifetimeDays,
          business: {
            create: { ...this.details(sector.kind, input, currency, customFields), locationId },
          },
        },
        select: { id: true },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.LISTING_CREATED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'listing',
          targetId: listing.id,
          metadata: { sector: sector.slug },
        },
        meta,
        tx,
      );
      return listing.id;
    });
    return this.get(orgId, id);
  }

  async update(
    orgId: string,
    listingId: string,
    userId: string,
    input: ListingInput,
    meta: RequestMeta,
  ) {
    const current = await this.get(orgId, listingId);
    if (current.status === 'closed') throw conflict('A closed listing cannot be edited.');
    if (current.status === 'removed') {
      throw conflict('NearFeeds removed this listing, so it cannot be edited. Contact support.');
    }
    if (input.sector !== current.sector.slug) {
      throw badRequest('A listing stays in its sector. Create a new one instead.');
    }
    const sector = await this.sector(input.sector);
    const customFields = this.customFields(sector.fields, input);
    const currency = await this.checkRefs(
      orgId,
      userId,
      sector.id,
      sector.kind,
      input,
      current.imageIds,
    );
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const textChanged = MODERATED_FIELDS.some((f) => current[f] !== input[f]);
    const photosAdded = input.imageIds.some((id) => !current.imageIds.includes(id));
    const backToReview =
      org.verification !== 'verified' &&
      (textChanged || photosAdded) &&
      (current.status === 'published' || current.status === 'paused');

    const oldSpot = current.spot?.id ?? null;
    await this.prisma.$transaction(async (tx) => {
      // A new pin replaces the old one; null goes back to the branch address.
      let locationId: string | null | undefined;
      if (input.location)
        locationId = await this.locations.create(input.location, { snap: false }, tx);
      else if (input.location === null) locationId = null;
      await tx.listing.update({
        where: { id: listingId },
        data: {
          branchId: input.branchId,
          categoryId: input.categoryId ?? null,
          title: input.title,
          description: input.description,
          lifetimeDays: input.lifetimeDays,
          ...(backToReview ? { status: 'pending_approval', moderationReason: null } : {}),
          business: {
            update: {
              ...this.details(sector.kind, input, currency, customFields),
              ...(locationId !== undefined ? { locationId } : {}),
            },
          },
        },
      });
      if (locationId !== undefined && oldSpot && oldSpot !== locationId) {
        await this.locations.remove(oldSpot, tx);
      }
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.LISTING_UPDATED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'listing',
          targetId: listingId,
          metadata: backToReview ? { status: 'pending_approval' } : {},
        },
        meta,
        tx,
      );
    });
    return this.get(orgId, listingId);
  }

  /** When a listing going live comes down: an offer at its end date, others after their lifetime. */
  private liveUntil(listing: { kind: BusinessKind; endsAt: Date | null; lifetimeDays: number }) {
    const now = new Date();
    if (listing.kind === 'offer' && listing.endsAt) return listing.endsAt;
    return new Date(now.getTime() + listing.lifetimeDays * 86_400_000);
  }

  async act(orgId: string, listingId: string, userId: string, action: Action, meta: RequestMeta) {
    const listing = await this.get(orgId, listingId);
    const shown = listing.displayStatus;
    const now = new Date();
    let data: Prisma.ListingUpdateInput;

    switch (action) {
      case 'publish': {
        if (!['draft', 'rejected', 'expired', 'awaiting_payment'].includes(shown)) {
          throw conflict('Only drafts, declined or expired listings can be published.');
        }
        await this.sector(listing.sector.slug);
        if (listing.kind === 'offer' && (!listing.endsAt || listing.endsAt <= now)) {
          throw badRequest('This offer has ended. Give it a new end date first.');
        }
        const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
        data =
          org.verification === 'verified'
            ? {
                status: 'published',
                moderationReason: null,
                publishedAt: now,
                expiresAt: this.liveUntil(listing),
              }
            : { status: 'pending_approval', moderationReason: null };
        break;
      }
      case 'pause':
        if (shown !== 'published') throw conflict('Only live listings can be paused.');
        data = { status: 'paused' };
        break;
      case 'resume':
        if (shown === 'expired') {
          throw conflict('This listing has expired. Publish it again instead.');
        }
        if (shown !== 'paused') throw conflict('Only paused listings can be resumed.');
        data = { status: 'published' };
        break;
      case 'close':
        if (
          !['published', 'paused', 'pending_approval', 'expired', 'awaiting_payment'].includes(
            shown,
          )
        ) {
          throw conflict('This listing is not open.');
        }
        data = { status: 'closed', closedAt: now };
        break;
    }

    await this.prisma.$transaction(async (tx) => {
      if (action === 'publish') {
        const paid = await tx.listing.findUniqueOrThrow({
          where: { id: listingId },
          select: { id: true, paidAt: true, publishedAt: true },
        });
        const gate = await this.billing.publishGate(tx, orgId, paid, 'listing_post');
        if (gate === 'payment_required')
          data = { status: 'awaiting_payment', moderationReason: null };
      }
      await tx.listing.update({ where: { id: listingId }, data });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.LISTING_STATUS_CHANGED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'listing',
          targetId: listingId,
          metadata: { action, from: shown, to: data.status },
        },
        meta,
        tx,
      );
    });
    return this.get(orgId, listingId);
  }

  // --- Platform moderation -------------------------------------------------

  async moderationQueue(query: AdminQuery) {
    const status = query.status ?? 'pending_approval';
    const rows = await this.prisma.listing.findMany({
      where: {
        status,
        business: { isNot: null },
        ...(query.q
          ? {
              OR: [
                { title: { contains: query.q, mode: 'insensitive' } },
                { organization: { name: { contains: query.q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      select: {
        ...LISTING_SELECT,
        organization: { select: { id: true, name: true, slug: true, verification: true } },
      },
      orderBy: { updatedAt: status === 'pending_approval' ? 'asc' : 'desc' },
      take: 100,
    });
    return rows.map(({ organization, ...row }) => ({ ...shapeListing(row), organization }));
  }

  async decide(
    listingId: string,
    reviewerId: string,
    input: { decision: 'approved' | 'rejected'; reason?: string | undefined },
    meta: RequestMeta,
  ): Promise<void> {
    const row = await this.prisma.listing.findFirst({
      where: { id: listingId, business: { isNot: null } },
      select: { ...LISTING_SELECT },
    });
    if (!row) throw notFound('Listing not found.');
    const listing = shapeListing(row);
    const takeDown =
      input.decision === 'rejected' &&
      (listing.status === 'published' || listing.status === 'paused');
    if (listing.status !== 'pending_approval' && !takeDown) {
      throw conflict('This listing is not waiting for approval.');
    }
    if (input.decision === 'rejected' && !input.reason) {
      throw badRequest('Give the business a reason so they can fix it.');
    }
    const now = new Date();
    if (input.decision === 'approved' && listing.kind === 'offer' && listing.endsAt! <= now) {
      throw conflict('This offer has already ended. Decline it instead.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.listing.update({
        where: { id: listingId },
        data:
          input.decision === 'approved'
            ? {
                status: 'published',
                moderationReason: null,
                publishedAt: now,
                expiresAt: this.liveUntil(listing),
              }
            : { status: 'rejected', moderationReason: input.reason ?? null },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_LISTING_DECIDED,
          actorUserId: reviewerId,
          organizationId: listing.organizationId,
          targetType: 'listing',
          targetId: listingId,
          metadata: { decision: input.decision, reason: input.reason, from: listing.status },
        },
        meta,
        tx,
      );
    });
  }

  // --- Public --------------------------------------------------------------

  private live(): Prisma.ListingWhereInput {
    return {
      status: 'published',
      expiresAt: { gt: new Date() },
      organization: { status: 'active' },
      business: { isNot: null },
      sector: { isActive: true },
    };
  }

  /**
   * Live listings in one open sector: nearest first around a point, or newest
   * first everywhere. 24 a page.
   */
  async explore(slug: string, input: ExploreQuery) {
    const query = {
      ...input,
      radiusKm: Math.min(input.radiusKm, await this.settings.maxSearchRadiusKm()),
    };
    const sector = await this.prisma.sector.findFirst({
      where: { slug, isActive: true },
      select: { id: true },
    });
    if (!sector) throw notFound('This sector is not open.');
    const size = BUSINESS_LISTING_RULES.pageSize;
    const offset = (query.page - 1) * size;
    let categoryId: string | undefined;
    if (query.category) {
      const category = await this.prisma.category.findFirst({
        where: { sectorId: sector.id, slug: query.category, isActive: true },
        select: { id: true },
      });
      if (!category) return { data: [], total: 0, page: query.page, pageSize: size };
      categoryId = category.id;
    }

    if (query.lat !== undefined && query.lng !== undefined) {
      const origin = { lat: query.lat, lng: query.lng };
      const filters: Prisma.Sql[] = [
        Prisma.sql`l.sector_id = ${sector.id}::uuid`,
        Prisma.sql`l.status = 'published'`,
        Prisma.sql`l.expires_at > now()`,
        Prisma.sql`o.status = 'active'`,
      ];
      if (query.q) {
        filters.push(
          Prisma.sql`(l.search @@ plainto_tsquery('simple', ${query.q}) OR l.title ILIKE ${`%${query.q}%`})`,
        );
      }
      if (categoryId) filters.push(Prisma.sql`l.category_id = ${categoryId}::uuid`);
      const where = Prisma.join(filters, ' AND ');
      const rows = await this.prisma.$queryRaw<{ id: string; m: number; total: bigint }[]>`
        WITH near AS MATERIALIZED (
          SELECT id, ST_Distance(point, ${point(origin)}) AS m
          FROM geo.locations
          WHERE ST_DWithin(point, ${point(origin)}, ${query.radiusKm * 1000})
        )
        SELECT l.id::text AS id, near.m, count(*) OVER () AS total
        FROM market.listings l
        JOIN org.branches b ON b.id = l.branch_id AND b.is_active
        JOIN market.business_listings bl ON bl.listing_id = l.id
        JOIN near ON near.id = COALESCE(bl.location_id, b.location_id)
        JOIN org.organizations o ON o.id = l.organization_id
        WHERE ${where}
        ORDER BY (l.promoted_until IS NOT NULL AND l.promoted_until > now()) DESC,
                 ${
                   query.sort === 'nearest'
                     ? Prisma.sql`near.m, l.id`
                     : query.sort === 'oldest'
                       ? Prisma.sql`l.published_at ASC, l.id`
                       : Prisma.sql`l.published_at DESC, l.id DESC`
                 }
        LIMIT ${size} OFFSET ${offset}`;
      const cards = await this.prisma.listing.findMany({
        where: { id: { in: rows.map((r) => r.id) } },
        select: CARD_SELECT,
      });
      const byId = new Map(cards.map((c) => [c.id, c]));
      const pins = await this.pins(rows.map((r) => r.id));
      return {
        data: rows.flatMap((r) => {
          const row = byId.get(r.id);
          return row ? [card(row, r.m, pins.get(r.id) ?? null)] : [];
        }),
        total: Number(rows[0]?.total ?? 0),
        page: query.page,
        pageSize: size,
      };
    }

    const where: Prisma.ListingWhereInput = {
      ...this.live(),
      sectorId: sector.id,
      ...(categoryId ? { categoryId } : {}),
      ...(query.q ? { title: { contains: query.q, mode: 'insensitive' as const } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.listing.count({ where }),
      this.prisma.listing.findMany({
        where,
        select: CARD_SELECT,
        // Boosted first: a past promotedUntil still sorts above, which expireStale clears.
        orderBy: [
          { promotedUntil: { sort: 'desc', nulls: 'last' } },
          { publishedAt: query.sort === 'oldest' ? 'asc' : 'desc' },
          { id: query.sort === 'oldest' ? 'asc' : 'desc' },
        ],
        skip: offset,
        take: size,
      }),
    ]);
    const pins = await this.pins(rows.map((r) => r.id));
    return {
      data: rows.map((r) => card(r, null, pins.get(r.id) ?? null)),
      total,
      page: query.page,
      pageSize: size,
    };
  }

  /** An organization's live places, offers and tours, for its public page. */
  async forOrganization(slug: string) {
    const rows = await this.prisma.listing.findMany({
      where: {
        ...this.live(),
        organization: { slug, status: 'active' },
        business: { isNot: null },
        sector: { isActive: true },
      },
      select: CARD_SELECT,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: 24,
    });
    const pins = await this.pins(rows.map((r) => r.id));
    return rows.map((r) => card(r, null, pins.get(r.id) ?? null));
  }

  /** Map points of live listings: the listing's own pin, else its branch. Public, like the detail page map. */
  private async pins(ids: string[]): Promise<Map<string, { lat: number; lng: number }>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<{ id: string; lat: number; lng: number }[]>`
      SELECT l.id::text AS id,
             ST_Y(COALESCE(own.point, at_branch.point)::geometry) AS lat,
             ST_X(COALESCE(own.point, at_branch.point)::geometry) AS lng
      FROM market.listings l
      LEFT JOIN market.business_listings bl ON bl.listing_id = l.id
      LEFT JOIN geo.locations own ON own.id = bl.location_id
      LEFT JOIN org.branches b ON b.id = l.branch_id
      LEFT JOIN geo.locations at_branch ON at_branch.id = b.location_id
      WHERE l.id = ANY(${ids}::uuid[]) AND COALESCE(own.point, at_branch.point) IS NOT NULL`;
    return new Map(rows.map((r) => [r.id, { lat: Number(r.lat), lng: Number(r.lng) }]));
  }

  /** A live listing as anyone sees it, with the business's map point. */
  async getPublic(listingId: string) {
    const row = await this.prisma.listing.findFirst({
      where: { id: listingId, ...this.live() },
      select: {
        ...LISTING_SELECT,
        organization: {
          select: { id: true, name: true, slug: true, verification: true, website: true },
        },
      },
    });
    if (!row) throw notFound('This listing is not available.');
    const { organization, ...rest } = row;
    const listing = shapeListing(rest);
    // The listing's own pin when it has one, else its branch.
    const rows = await this.prisma.$queryRaw<Point[]>`
      SELECT ST_Y(loc.point::geometry) AS lat, ST_X(loc.point::geometry) AS lng
      FROM market.business_listings bl
      JOIN market.listings l ON l.id = bl.listing_id
      LEFT JOIN org.branches b ON b.id = l.branch_id
      JOIN geo.locations loc ON loc.id = COALESCE(bl.location_id, b.location_id)
      WHERE bl.listing_id = ${listing.id}::uuid`;
    const place: Point | null = rows[0] ?? null;
    const { moderationReason: _reason, ...visible } = listing;
    return { ...visible, organization, place };
  }

  /** Live listings for the sitemap. */
  async sitemapEntries() {
    return this.prisma.listing.findMany({
      where: this.live(),
      select: { id: true, updatedAt: true, sector: { select: { slug: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 40_000,
    });
  }

  /**
   * A listing photo. Anyone may see photos of live listings; before that, the
   * uploader, members of the organization that owns the listing, and moderators.
   */
  async imageUrl(documentId: string, viewerId: string | null) {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, kind: 'listing_image', status: 'ready' },
      select: { storageKey: true, ownerUserId: true },
    });
    if (!doc) throw notFound('Image not found.');
    let allowed = viewerId !== null && doc.ownerUserId === viewerId;
    if (!allowed) {
      const live = await this.prisma.listing.findFirst({
        where: { ...this.live(), business: { imageIds: { has: documentId } } },
        select: { id: true },
      });
      allowed = live !== null;
    }
    if (!allowed && viewerId) {
      const owners = await this.prisma.listing.findMany({
        where: { business: { imageIds: { has: documentId } } },
        select: { organizationId: true },
        take: 5,
      });
      for (const { organizationId } of owners) {
        const access = await this.orgAccess.resolve(viewerId, organizationId);
        if (access?.permissions.has(ORGANIZATION_PERMISSIONS.JOBS_READ)) {
          allowed = true;
          break;
        }
      }
    }
    if (!allowed && viewerId) {
      const platform = await this.access.platformAccess(viewerId);
      allowed = platform.permissions.has(PLATFORM_PERMISSIONS.LISTINGS_READ);
    }
    if (!allowed) throw notFound('Image not found.');
    return this.storage.imageUrl(doc.storageKey);
  }
}

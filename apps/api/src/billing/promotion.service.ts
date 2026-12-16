import { Inject, Injectable, Logger } from '@nestjs/common';
import { AUDIT_ACTIONS, BILLING_RULES, NOTIFICATION_TYPES as N } from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import { AuditService } from '../audit/audit.service';
import { PRISMA } from '../infrastructure/database.module';
import { NotificationsService } from '../notifications/notifications.service';

type Tx = Prisma.TransactionClient;

/** At most this many job seekers hear about one premium job. */
const ANNOUNCE_LIMIT = 200;

/**
 * Paid boosts and releasing paid posts. A premium job is shown first nearby,
 * reaches candidates twice as far away, and is announced to matching job
 * seekers once it is live.
 */
@Injectable()
export class PromotionService {
  private readonly logger = new Logger(PromotionService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** Adds days of promotion, on top of any time still left. */
  async promote(
    tx: Tx,
    listingId: string,
    tier: 'featured' | 'premium',
    days: number,
    actorId?: string,
  ): Promise<void> {
    const listing = await tx.listing.findUnique({
      where: { id: listingId },
      select: { id: true, organizationId: true, promotedUntil: true, status: true },
    });
    if (!listing) return;
    const now = Date.now();
    const from = Math.max(now, listing.promotedUntil?.getTime() ?? 0);
    const until = new Date(from + days * 86_400_000);
    await tx.listing.update({
      where: { id: listingId },
      data: { promotionTier: tier, promotedUntil: until },
    });
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.LISTING_PROMOTED,
        actorUserId: actorId ?? null,
        organizationId: listing.organizationId,
        targetType: 'listing',
        targetId: listingId,
        metadata: { tier, days, until: until.toISOString() },
      },
      null,
      tx,
    );
    if (listing.status === 'published' && tier === 'premium') {
      // After the transaction: announcing must not hold it open.
      setImmediate(() => void this.announce(listingId));
    }
  }

  async unpromote(tx: Tx, listingId: string): Promise<void> {
    await tx.listing.update({
      where: { id: listingId },
      data: { promotionTier: null, promotedUntil: null },
    });
  }

  /** A job or listing that waited for payment goes to review, or live for verified organizations. */
  async releasePaid(tx: Tx, listingId: string): Promise<'published' | 'pending_approval'> {
    const listing = await tx.listing.findUniqueOrThrow({
      where: { id: listingId },
      select: {
        lifetimeDays: true,
        organization: { select: { verification: true } },
        business: { select: { kind: true, endsAt: true } },
      },
    });
    const now = new Date();
    if (listing.organization.verification === 'verified') {
      const expiresAt =
        listing.business?.kind === 'offer' && listing.business.endsAt
          ? listing.business.endsAt
          : new Date(now.getTime() + listing.lifetimeDays * 86_400_000);
      await tx.listing.update({
        where: { id: listingId },
        data: {
          status: 'published',
          paidAt: now,
          publishedAt: now,
          expiresAt,
          moderationReason: null,
        },
      });
      return 'published';
    }
    await tx.listing.update({
      where: { id: listingId },
      data: { status: 'pending_approval', paidAt: now, moderationReason: null },
    });
    return 'pending_approval';
  }

  /**
   * Tells discoverable job seekers near a live premium job about it: those whose
   * preferred radius, doubled, reaches the workplace and who chose its category.
   * Each person hears about a job once.
   */
  async announce(listingId: string): Promise<number> {
    try {
      const rows = await this.prisma.$queryRaw<{ userId: string; title: string; org: string }[]>`
        SELECT cp.user_id::text AS "userId", li.title, o.name AS org
        FROM market.listings li
        JOIN org.organizations o ON o.id = li.organization_id
        JOIN org.branches b ON b.id = li.branch_id
        JOIN geo.locations bl ON bl.id = b.location_id
        JOIN talent.candidate_profiles cp ON cp.visibility <> 'private' AND NOT cp.is_paused
        JOIN geo.locations cl ON cl.id = cp.location_id
        WHERE li.id = ${listingId}::uuid
          AND li.status = 'published'
          AND li.promotion_tier = 'premium'
          AND li.promoted_until > now()
          AND ST_DWithin(cl.point, bl.point,
                cp.preferred_radius_km * 1000 * ${BILLING_RULES.premiumReachMultiplier})
          AND (li.category_id IS NULL OR EXISTS (
                SELECT 1 FROM talent.candidate_categories cc
                WHERE cc.profile_id = cp.id AND cc.category_id = li.category_id))
          AND NOT EXISTS (
                SELECT 1 FROM ops.notifications n
                WHERE n.user_id = cp.user_id AND n.type = ${N.PREMIUM_JOB_NEARBY}
                  AND n.link = '/jobs/' || li.id::text)
          AND cp.user_id <> li.created_by_id
        LIMIT ${ANNOUNCE_LIMIT}`;
      if (!rows.length) return 0;
      await this.notifications.notify(
        rows.map((r) => r.userId),
        {
          type: N.PREMIUM_JOB_NEARBY,
          title: `Hiring near you: ${rows[0]!.title}`,
          body: `${rows[0]!.org} is hiring close to you. Have a look before it fills.`,
          link: `/jobs/${listingId}`,
        },
      );
      return rows.length;
    } catch (error) {
      this.logger.warn({ err: error, listingId }, 'Could not announce a premium job');
      return 0;
    }
  }
}

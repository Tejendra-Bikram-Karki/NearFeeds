import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  JOB_STATUS_LABELS,
  NOTIFICATION_TYPES as N,
  ORGANIZATION_PERMISSIONS as O,
} from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import type {
  AdminContentQuery,
  AdminListingActionInput,
  AdminListingEditInput,
} from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { PromotionService } from '../billing/promotion.service';
import { badRequest, conflict, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';
import { NotificationsService } from '../notifications/notifications.service';

type Tx = Prisma.TransactionClient;
type Status = Prisma.ListingGetPayload<object>['status'];

const SELECT = {
  id: true,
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
  paidAt: true,
  removedFromStatus: true,
  sector: { select: { slug: true, name: true } },
  category: { select: { id: true, name: true } },
  organization: { select: { id: true, name: true, slug: true, verification: true, status: true } },
  createdBy: { select: { id: true, fullName: true } },
  branch: {
    select: {
      name: true,
      location: { select: { municipality: true, district: true, countryCode: true } },
    },
  },
  job: {
    select: {
      employmentType: true,
      workMode: true,
      salaryMin: true,
      salaryMax: true,
      currency: true,
    },
  },
  business: {
    select: {
      kind: true,
      priceMin: true,
      priceMax: true,
      currency: true,
      source: true,
      endsAt: true,
    },
  },
  _count: { select: { applications: true } },
} as const;

type Row = Prisma.ListingGetPayload<{ select: typeof SELECT }>;

const isExpired = (r: { status: string; expiresAt: Date | null }, now = new Date()) =>
  (r.status === 'published' || r.status === 'paused') && r.expiresAt !== null && r.expiresAt <= now;

/**
 * Everything platform staff can do to jobs and business listings: approve,
 * decline, take down, republish, pause, close, remove and restore, extend,
 * boost, edit and delete. Every action is audited and the owner is told.
 */
@Injectable()
export class AdminListingsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly promotion: PromotionService,
  ) {}

  private shape(r: Row, openReports = 0) {
    const { _count, job, business, branch, ...rest } = r;
    return {
      ...rest,
      kind: job ? 'job' : (business?.kind ?? 'listing'),
      displayStatus: isExpired(r) ? 'expired' : r.status,
      area: branch
        ? [branch.name, branch.location.municipality ?? branch.location.district]
            .filter(Boolean)
            .join(', ')
        : 'Remote',
      job,
      business,
      applications: _count.applications,
      openReports,
      promoted: Boolean(r.promotedUntil && r.promotedUntil > new Date()),
    };
  }

  async list(type: 'job' | 'listing', query: AdminContentQuery) {
    const now = new Date();
    const status = query.status ?? 'pending_approval';
    let statusWhere: Prisma.ListingWhereInput = {};
    if (status === 'expired') {
      statusWhere = { status: { in: ['published', 'paused'] }, expiresAt: { lte: now } };
    } else if (status === 'published') {
      statusWhere = { status: 'published', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
    } else if (status === 'promoted') {
      statusWhere = { promotedUntil: { gt: now } };
    } else if (status === 'reported') {
      const reported = await this.prisma.contentReport.groupBy({
        by: ['targetId'],
        where: { status: 'open', targetType: type },
      });
      statusWhere = { id: { in: reported.map((r) => r.targetId) } };
    } else if (status !== 'all') {
      statusWhere = { status: status as Status };
    }
    const rows = await this.prisma.listing.findMany({
      where: {
        ...statusWhere,
        ...(type === 'job' ? { job: { isNot: null } } : { business: { isNot: null } }),
        ...(query.sector ? { sector: { slug: query.sector } } : {}),
        ...(query.organizationId ? { organizationId: query.organizationId } : {}),
        ...(query.q
          ? {
              AND: [
                {
                  OR: [
                    { title: { contains: query.q, mode: 'insensitive' } },
                    { organization: { name: { contains: query.q, mode: 'insensitive' } } },
                  ],
                },
              ],
            }
          : {}),
      },
      select: SELECT,
      orderBy: { updatedAt: status === 'pending_approval' ? 'asc' : 'desc' },
      take: 100,
    });
    const reports = await this.prisma.contentReport.groupBy({
      by: ['targetId'],
      where: { status: 'open', targetId: { in: rows.map((r) => r.id) } },
      _count: { _all: true },
    });
    const counts = new Map(reports.map((r) => [r.targetId, r._count._all]));
    return rows.map((r) => this.shape(r, counts.get(r.id) ?? 0));
  }

  async counts() {
    const now = new Date();
    const [jobs, listings] = await Promise.all(
      [{ job: { isNot: null } }, { business: { isNot: null } }].map((kind) =>
        this.prisma.listing.groupBy({
          by: ['status'],
          where: kind as Prisma.ListingWhereInput,
          _count: { _all: true },
        }),
      ),
    );
    const reported = await this.prisma.contentReport.groupBy({
      by: ['targetType'],
      where: { status: 'open' },
      _count: { _all: true },
    });
    const pick = (rows: typeof jobs) =>
      Object.fromEntries(rows!.map((r) => [r.status, r._count._all]));
    return {
      jobs: pick(jobs),
      listings: pick(listings),
      reports: Object.fromEntries(reported.map((r) => [r.targetType, r._count._all])),
      at: now,
    };
  }

  private async load(id: string) {
    const row = await this.prisma.listing.findUnique({ where: { id }, select: SELECT });
    if (!row) throw notFound('Job or listing not found.');
    return row;
  }

  async get(id: string) {
    const row = await this.load(id);
    const [reports, history] = await Promise.all([
      this.prisma.contentReport.findMany({
        where: { targetId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.auditLog.findMany({
        where: { targetType: 'listing', targetId: id },
        orderBy: { id: 'desc' },
        take: 30,
        select: { id: true, action: true, actorUserId: true, occurredAt: true, metadata: true },
      }),
    ]);
    return {
      ...this.shape(row, reports.filter((r) => r.status === 'open').length),
      reports,
      history,
    };
  }

  /** When it goes live now: offers end on their end date, others after their lifetime. */
  private liveUntil(r: Row, now: Date): Date {
    if (r.business?.kind === 'offer' && r.business.endsAt && r.business.endsAt > now) {
      return r.business.endsAt;
    }
    return new Date(now.getTime() + r.lifetimeDays * 86_400_000);
  }

  async act(actorId: string, id: string, input: AdminListingActionInput, meta: RequestMeta) {
    const r = await this.load(id);
    const now = new Date();
    const shown = isExpired(r) ? 'expired' : r.status;
    const kindWord = r.job ? 'job' : 'listing';
    let data: Prisma.ListingUpdateInput | null = null;
    let ownerMessage: string | null = null;

    const need = (ok: boolean, message: string) => {
      if (!ok) throw conflict(message);
    };

    switch (input.action) {
      case 'approve':
        need(
          ['pending_approval', 'awaiting_payment', 'rejected'].includes(shown),
          `Only waiting or declined ${kindWord}s can be approved.`,
        );
        data = {
          status: 'published',
          moderationReason: null,
          publishedAt: now,
          expiresAt: this.liveUntil(r, now),
        };
        ownerMessage = `"${r.title}" was approved and is now live.`;
        break;
      case 'decline':
        need(
          ['pending_approval', 'awaiting_payment'].includes(shown),
          `This ${kindWord} is not waiting for approval.`,
        );
        data = { status: 'rejected', moderationReason: input.reason ?? null };
        ownerMessage = `"${r.title}" was not approved: ${input.reason}`;
        break;
      case 'take_down':
        need(
          ['published', 'paused', 'expired'].includes(shown),
          `Only live or paused ${kindWord}s can be taken down.`,
        );
        data = { status: 'rejected', moderationReason: input.reason ?? null };
        ownerMessage = `"${r.title}" was taken down: ${input.reason}. Fix it and send it for review again.`;
        break;
      case 'republish':
        need(
          ['rejected', 'closed', 'expired', 'paused', 'draft'].includes(shown),
          `This ${kindWord} is already live or waiting.`,
        );
        if (r.business?.kind === 'offer' && r.business.endsAt && r.business.endsAt <= now) {
          throw conflict('This offer has ended. Change its end date before republishing.');
        }
        data = {
          status: 'published',
          moderationReason: null,
          closedAt: null,
          publishedAt: now,
          expiresAt: this.liveUntil(r, now),
        };
        ownerMessage = `NearFeeds republished "${r.title}". It is live again.`;
        break;
      case 'pause':
        need(shown === 'published', `Only live ${kindWord}s can be paused.`);
        data = { status: 'paused', moderationReason: input.reason ?? null };
        ownerMessage = `NearFeeds paused "${r.title}"${input.reason ? `: ${input.reason}` : '.'}`;
        break;
      case 'resume':
        need(shown === 'paused', `Only paused ${kindWord}s can be resumed.`);
        data = { status: 'published', moderationReason: null };
        break;
      case 'close':
        need(
          [
            'published',
            'paused',
            'pending_approval',
            'expired',
            'awaiting_payment',
            'draft',
          ].includes(shown),
          `This ${kindWord} is not open.`,
        );
        data = { status: 'closed', closedAt: now };
        ownerMessage = `NearFeeds closed "${r.title}"${input.reason ? `: ${input.reason}` : '.'}`;
        break;
      case 'remove':
        need(r.status !== 'removed', 'It is already removed.');
        data = {
          status: 'removed',
          removedFromStatus: r.status,
          moderationReason: input.reason ?? null,
        };
        ownerMessage = `NearFeeds removed "${r.title}": ${input.reason}`;
        break;
      case 'restore': {
        need(r.status === 'removed', 'Only removed items can be restored.');
        const back =
          r.removedFromStatus && r.removedFromStatus !== 'removed' ? r.removedFromStatus : 'paused';
        data = { status: back, removedFromStatus: null, moderationReason: null };
        ownerMessage = `NearFeeds restored "${r.title}".`;
        break;
      }
      case 'extend': {
        const from = Math.max(now.getTime(), r.expiresAt?.getTime() ?? now.getTime());
        data = { expiresAt: new Date(from + input.days! * 86_400_000) };
        break;
      }
      case 'promote':
        await this.prisma.$transaction(async (tx) => {
          await this.promotion.promote(
            tx,
            id,
            input.tier ?? (r.job ? 'premium' : 'featured'),
            input.days!,
            actorId,
          );
          await this.record(tx, actorId, r, input, meta);
        });
        return this.get(id);
      case 'unpromote':
        await this.prisma.$transaction(async (tx) => {
          await this.promotion.unpromote(tx, id);
          await this.record(tx, actorId, r, input, meta);
        });
        return this.get(id);
      case 'delete':
        throw badRequest('Use the delete endpoint.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.listing.update({ where: { id }, data: data! });
      await this.record(tx, actorId, r, input, meta);
      // Deciding a job or listing settles the open reports about it.
      if (['take_down', 'remove', 'decline'].includes(input.action)) {
        await tx.contentReport.updateMany({
          where: { targetId: id, status: 'open' },
          data: {
            status: 'accepted',
            action: input.action === 'remove' ? 'remove' : 'take_down',
            decisionNote: input.reason ?? null,
            reviewedById: actorId,
            reviewedAt: now,
          },
        });
      }
      if (ownerMessage && input.notifyOwner) await this.tellOwner(tx, r, ownerMessage);
    });
    if (input.action === 'approve' || input.action === 'republish') {
      if (r.promotionTier === 'premium' && r.promotedUntil && r.promotedUntil > now) {
        setImmediate(() => void this.promotion.announce(id));
      }
    }
    return this.get(id);
  }

  private async record(
    tx: Tx,
    actorId: string,
    r: Row,
    input: AdminListingActionInput,
    meta: RequestMeta,
  ) {
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.ADMIN_LISTING_ACTION,
        actorUserId: actorId,
        organizationId: r.organization.id,
        targetType: 'listing',
        targetId: r.id,
        metadata: {
          action: input.action,
          from: r.status,
          reason: input.reason ?? null,
          ...(input.days ? { days: input.days } : {}),
          ...(input.tier ? { tier: input.tier } : {}),
        },
      },
      meta,
      tx,
    );
  }

  private async tellOwner(tx: Tx, r: Row, body: string) {
    const members = await this.notifications.membersWith(r.organization.id, O.JOBS_READ, tx);
    await this.notifications.notify(
      [...members, r.createdBy.id],
      {
        type: N.LISTING_MODERATED,
        title: r.job ? 'Update on your job' : 'Update on your listing',
        body,
        link: r.job
          ? `/employer/${r.organization.id}/jobs/${r.id}`
          : `/employer/${r.organization.id}/listings/${r.id}`,
        email: true,
      },
      tx,
    );
  }

  async edit(actorId: string, id: string, input: AdminListingEditInput, meta: RequestMeta) {
    const r = await this.load(id);
    if (input.categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: input.categoryId, sector: { slug: r.sector.slug } },
        select: { id: true },
      });
      if (!category) throw badRequest('Choose a category from this sector.');
    }
    const changed: Record<string, { from: unknown; to: unknown }> = {};
    if (input.title !== undefined && input.title !== r.title)
      changed['title'] = { from: r.title, to: input.title };
    if (input.description !== undefined && input.description !== r.description) {
      changed['description'] = {
        from: `${r.description.length} characters`,
        to: `${input.description.length} characters`,
      };
    }
    if (input.categoryId !== undefined && input.categoryId !== (r.category?.id ?? null)) {
      changed['category'] = { from: r.category?.name ?? null, to: input.categoryId };
    }
    if (input.expiresAt !== undefined) {
      changed['expiresAt'] = {
        from: r.expiresAt?.toISOString() ?? null,
        to: input.expiresAt.toISOString(),
      };
    }
    if (!Object.keys(changed).length) return this.get(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.listing.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.categoryId !== undefined
            ? input.categoryId
              ? { category: { connect: { id: input.categoryId } } }
              : { category: { disconnect: true } }
            : {}),
          ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_LISTING_EDITED,
          actorUserId: actorId,
          organizationId: r.organization.id,
          targetType: 'listing',
          targetId: id,
          metadata: { changed: changed as Prisma.InputJsonObject, note: input.note ?? null },
        },
        meta,
        tx,
      );
      await this.tellOwner(
        tx,
        r,
        `NearFeeds edited "${r.title}" (${Object.keys(changed).join(', ')})${input.note ? `: ${input.note}` : '.'}`,
      );
    });
    return this.get(id);
  }

  /** Erases a job or listing. Anything with applications is removed instead, to keep their history. */
  async delete(actorId: string, id: string, reason: string | undefined, meta: RequestMeta) {
    const r = await this.load(id);
    if (r._count.applications > 0) {
      throw conflict(
        `People applied to this ${r.job ? 'job' : 'listing'}, so it cannot be erased. Remove it instead; it disappears everywhere.`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.listing.delete({ where: { id } });
      await tx.contentReport.updateMany({
        where: { targetId: id, status: 'open' },
        data: {
          status: 'accepted',
          action: 'remove',
          reviewedById: actorId,
          reviewedAt: new Date(),
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_LISTING_DELETED,
          actorUserId: actorId,
          organizationId: r.organization.id,
          targetType: 'listing',
          targetId: id,
          metadata: {
            title: r.title,
            status: r.status,
            sector: r.sector.slug,
            reason: reason ?? null,
            statusLabel: JOB_STATUS_LABELS[r.status as keyof typeof JOB_STATUS_LABELS] ?? r.status,
          },
        },
        meta,
        tx,
      );
      if (reason) await this.tellOwner(tx, r, `NearFeeds deleted "${r.title}": ${reason}`);
    });
    return { deleted: true };
  }
}

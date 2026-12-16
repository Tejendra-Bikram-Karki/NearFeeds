import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  MODERATION_CRITERIA_LABELS,
  NOTIFICATION_TYPES as N,
  ORGANIZATION_PERMISSIONS as O,
  REPORT_AUTO_PAUSE_THRESHOLD,
  REPORT_REASON_LABELS,
  type ReportTarget,
} from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import type { ContentReportInput, ReportDecisionInput } from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { badRequest, conflict, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { SessionService } from '../identity/session.service';
import { PRISMA } from '../infrastructure/database.module';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../platform/settings.service';

type Tx = Prisma.TransactionClient;

interface Target {
  type: ReportTarget;
  id: string;
  title: string;
  status: string;
  ownerOrgId: string | null;
  ownerUserId: string | null;
  link: string | null;
}

/**
 * Reports on jobs, listings, organizations, people, posts and reels. Anyone
 * signed in can report once per thing; moderators accept (recording the rules
 * broken and the action taken) or reject every open report about it at once.
 */
@Injectable()
export class ReportsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly sessions: SessionService,
    private readonly settings: SettingsService,
  ) {}

  private async target(
    type: ReportTarget,
    id: string,
    db: Tx | PrismaClient = this.prisma,
  ): Promise<Target | null> {
    switch (type) {
      case 'job':
      case 'listing': {
        const l = await db.listing.findFirst({
          where: {
            id,
            ...(type === 'job' ? { job: { isNot: null } } : { business: { isNot: null } }),
          },
          select: {
            id: true,
            title: true,
            status: true,
            organizationId: true,
            createdById: true,
            sector: { select: { slug: true } },
          },
        });
        return l
          ? {
              type,
              id,
              title: l.title,
              status: l.status,
              ownerOrgId: l.organizationId,
              ownerUserId: l.createdById,
              link: type === 'job' ? `/jobs/${id}` : `/explore/${l.sector.slug}/${id}`,
            }
          : null;
      }
      case 'organization': {
        const o = await db.organization.findUnique({
          where: { id },
          select: { name: true, status: true, slug: true, createdById: true },
        });
        return o
          ? {
              type,
              id,
              title: o.name,
              status: o.status,
              ownerOrgId: id,
              ownerUserId: o.createdById,
              link: `/companies/${o.slug}`,
            }
          : null;
      }
      case 'user': {
        const u = await db.user.findUnique({
          where: { id },
          select: { fullName: true, status: true },
        });
        return u
          ? {
              type,
              id,
              title: u.fullName,
              status: u.status,
              ownerOrgId: null,
              ownerUserId: id,
              link: `/people/${id}`,
            }
          : null;
      }
      case 'post': {
        const p = await db.post.findUnique({
          where: { id },
          select: { body: true, status: true, authorUserId: true },
        });
        return p
          ? {
              type,
              id,
              title: p.body.slice(0, 80),
              status: p.status,
              ownerOrgId: null,
              ownerUserId: p.authorUserId,
              link: `/feed/${id}`,
            }
          : null;
      }
      case 'reel': {
        const r = await db.reel.findUnique({
          where: { id },
          select: { caption: true, status: true, authorUserId: true, organizationId: true },
        });
        return r
          ? {
              type,
              id,
              title: r.caption?.slice(0, 80) ?? 'Reel',
              status: r.status,
              ownerOrgId: r.organizationId,
              ownerUserId: r.authorUserId,
              link: `/earn/r/${id}`,
            }
          : null;
      }
    }
  }

  async file(userId: string, input: ContentReportInput, meta: RequestMeta) {
    const target = await this.target(input.targetType, input.targetId);
    if (!target) throw notFound('We could not find what you are reporting.');
    if (target.ownerUserId === userId && input.targetType !== 'organization') {
      throw badRequest('You cannot report your own post.');
    }
    const existing = await this.prisma.contentReport.findUnique({
      where: {
        targetType_targetId_reporterUserId: {
          targetType: input.targetType,
          targetId: input.targetId,
          reporterUserId: userId,
        },
      },
    });
    if (existing?.status === 'open') return { id: existing.id, alreadyReported: true };

    const report = await this.prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.contentReport.update({
            where: { id: existing.id },
            data: {
              reason: input.reason,
              details: input.details ?? null,
              status: 'open',
              action: null,
              criteria: [],
              decisionNote: null,
              reviewedAt: null,
              reviewedById: null,
            },
          })
        : await tx.contentReport.create({
            data: {
              targetType: input.targetType,
              targetId: input.targetId,
              ownerOrgId: target.ownerOrgId,
              ownerUserId: target.ownerUserId,
              reporterUserId: userId,
              reason: input.reason,
              details: input.details ?? null,
            },
          });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.REPORT_FILED,
          actorUserId: userId,
          targetType: input.targetType,
          targetId: input.targetId,
          metadata: { reason: input.reason },
        },
        meta,
        tx,
      );
      await this.autoPause(tx, target);
      return saved;
    });
    return { id: report.id, alreadyReported: false };
  }

  /** Enough different people reporting a live job or listing sends it back to review. */
  private async autoPause(tx: Tx, target: Target) {
    if ((target.type !== 'job' && target.type !== 'listing') || target.status !== 'published')
      return;
    const threshold = await this.settings.number(
      'listings.auto_pause_reports',
      REPORT_AUTO_PAUSE_THRESHOLD,
    );
    if (threshold <= 0) return;
    const open = await tx.contentReport.count({
      where: { targetType: target.type, targetId: target.id, status: 'open' },
    });
    if (open < threshold) return;
    await tx.listing.updateMany({
      where: { id: target.id, status: 'published' },
      data: {
        status: 'pending_approval',
        moderationReason: 'Several people reported this. It is hidden while NearFeeds checks it.',
      },
    });
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.ADMIN_LISTING_ACTION,
        actorUserId: null,
        ...(target.ownerOrgId ? { organizationId: target.ownerOrgId } : {}),
        targetType: 'listing',
        targetId: target.id,
        metadata: { action: 'auto_review', reports: open },
      },
      null,
      tx,
    );
  }

  /** Open reports grouped by the thing reported, most reported first. */
  async list(query: {
    status: string;
    targetType?: ReportTarget | undefined;
    reason?: string | undefined;
  }) {
    const reports = await this.prisma.contentReport.findMany({
      where: {
        ...(query.status !== 'all' ? { status: query.status as 'open' } : {}),
        ...(query.targetType ? { targetType: query.targetType } : {}),
        ...(query.reason ? { reason: query.reason } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    const reporterIds = [
      ...new Set(reports.map((r) => r.reporterUserId).filter(Boolean)),
    ] as string[];
    const reporters = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: reporterIds } },
          select: { id: true, fullName: true },
        })
      ).map((u) => [u.id, u.fullName]),
    );
    const groups = new Map<string, { type: ReportTarget; id: string; reports: typeof reports }>();
    for (const r of reports) {
      const k = `${r.targetType}:${r.targetId}`;
      const g = groups.get(k) ?? {
        type: r.targetType as ReportTarget,
        id: r.targetId,
        reports: [],
      };
      g.reports.push(r);
      groups.set(k, g);
    }
    const out = [];
    for (const g of groups.values()) {
      const target = await this.target(g.type, g.id);
      const reasons: Record<string, number> = {};
      for (const r of g.reports) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
      // Past decisions against the same owner help spot repeat offenders.
      const ownerHistory =
        target?.ownerOrgId || target?.ownerUserId
          ? await this.prisma.contentReport.count({
              where: {
                status: 'accepted',
                ...(target.ownerOrgId
                  ? { ownerOrgId: target.ownerOrgId }
                  : { ownerUserId: target.ownerUserId }),
              },
            })
          : 0;
      out.push({
        targetType: g.type,
        targetId: g.id,
        target: target
          ? {
              title: target.title,
              status: target.status,
              link: target.link,
              ownerOrgId: target.ownerOrgId,
              ownerUserId: target.ownerUserId,
            }
          : null,
        count: g.reports.length,
        reasons: Object.entries(reasons)
          .sort((a, b) => b[1] - a[1])
          .map(([reason, count]) => ({
            reason,
            label: REPORT_REASON_LABELS[reason as keyof typeof REPORT_REASON_LABELS] ?? reason,
            count,
          })),
        ownerAcceptedReports: ownerHistory,
        latestAt: g.reports[0]!.createdAt,
        reports: g.reports.map((r) => ({
          id: r.id,
          reason: r.reason,
          details: r.details,
          status: r.status,
          action: r.action,
          criteria: r.criteria,
          decisionNote: r.decisionNote,
          reviewedAt: r.reviewedAt,
          createdAt: r.createdAt,
          reporter: r.reporterUserId
            ? { id: r.reporterUserId, name: reporters.get(r.reporterUserId) ?? 'Member' }
            : null,
        })),
      });
    }
    return out.sort((a, b) => b.count - a.count || +b.latestAt - +a.latestAt);
  }

  /** Accepts or rejects every open report about one thing, and acts on it. */
  async decide(actorId: string, input: ReportDecisionInput, meta: RequestMeta) {
    const target = await this.target(input.targetType, input.targetId);
    const open = await this.prisma.contentReport.findMany({
      where: { targetType: input.targetType, targetId: input.targetId, status: 'open' },
      select: { id: true, reporterUserId: true },
    });
    if (!open.length) throw conflict('There are no open reports about this.');
    const accepted = input.decision === 'accept';
    const action = accepted ? input.action : 'none';
    if (accepted && action !== 'none' && !target)
      throw notFound('It no longer exists. Reject the reports instead.');
    const reason =
      input.note ?? input.criteria.map((c) => MODERATION_CRITERIA_LABELS[c]).join('; ');

    await this.prisma.$transaction(async (tx) => {
      if (accepted && target) await this.apply(tx, actorId, target, action, reason, meta);
      await tx.contentReport.updateMany({
        where: { id: { in: open.map((r) => r.id) } },
        data: {
          status: accepted ? 'accepted' : 'rejected',
          action,
          criteria: input.criteria,
          decisionNote: input.note ?? null,
          reviewedById: actorId,
          reviewedAt: new Date(),
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.REPORT_DECIDED,
          actorUserId: actorId,
          ...(target?.ownerOrgId ? { organizationId: target.ownerOrgId } : {}),
          targetType: input.targetType,
          targetId: input.targetId,
          metadata: {
            decision: input.decision,
            action,
            criteria: input.criteria,
            reports: open.length,
            note: input.note ?? null,
          },
        },
        meta,
        tx,
      );
      // Reporters hear the outcome, never who decided it.
      const reporters = open.map((r) => r.reporterUserId).filter(Boolean) as string[];
      await this.notifications.notify(
        reporters,
        {
          type: N.REPORT_DECIDED,
          title: accepted ? 'Thanks, we acted on your report' : 'We reviewed your report',
          body: accepted
            ? `We found that "${target?.title ?? 'it'}" broke our rules and took action.`
            : `We checked "${target?.title ?? 'it'}" and it does not break our rules.`,
          link: null,
        },
        tx,
      );
    });
    return { decided: open.length, decision: input.decision, action };
  }

  private async apply(
    tx: Tx,
    actorId: string,
    t: Target,
    action: string,
    reason: string,
    meta: RequestMeta,
  ) {
    const now = new Date();
    const tellOwner = async (body: string) => {
      const ids = new Set<string>();
      if (t.ownerUserId) ids.add(t.ownerUserId);
      if (t.ownerOrgId && (t.type === 'job' || t.type === 'listing' || t.type === 'organization')) {
        for (const id of await this.notifications.membersWith(t.ownerOrgId, O.JOBS_READ, tx))
          ids.add(id);
      }
      await this.notifications.notify(
        [...ids],
        {
          type: N.LISTING_MODERATED,
          title: 'NearFeeds reviewed a report',
          body,
          link: t.link,
          email: true,
        },
        tx,
      );
    };

    if (t.type === 'job' || t.type === 'listing') {
      const listing = await tx.listing.findUniqueOrThrow({
        where: { id: t.id },
        select: { status: true },
      });
      if (action === 'take_down') {
        await tx.listing.update({
          where: { id: t.id },
          data: { status: 'rejected', moderationReason: reason },
        });
      } else if (action === 'remove') {
        await tx.listing.update({
          where: { id: t.id },
          data: { status: 'removed', removedFromStatus: listing.status, moderationReason: reason },
        });
      } else if (action === 'pause' && listing.status === 'published') {
        await tx.listing.update({
          where: { id: t.id },
          data: { status: 'paused', moderationReason: reason },
        });
      }
    } else if (t.type === 'post' && (action === 'take_down' || action === 'remove')) {
      await tx.post.update({
        where: { id: t.id },
        data: { status: 'removed', removedReason: reason.slice(0, 500) },
      });
    } else if (
      t.type === 'reel' &&
      (action === 'take_down' || action === 'remove' || action === 'pause')
    ) {
      await tx.reel.update({
        where: { id: t.id },
        data: { status: action === 'pause' ? 'hidden' : 'removed' },
      });
    } else if (
      t.type === 'organization' &&
      (action === 'take_down' || action === 'remove' || action === 'pause')
    ) {
      await tx.organization.update({
        where: { id: t.id },
        data: { status: 'suspended', statusReason: reason.slice(0, 500) },
      });
    }

    if (action === 'suspend_owner') {
      if (t.ownerOrgId && t.type !== 'user') {
        await tx.organization.update({
          where: { id: t.ownerOrgId },
          data: { status: 'suspended', statusReason: reason.slice(0, 500) },
        });
        await this.audit.record(
          {
            action: AUDIT_ACTIONS.ADMIN_ORG_STATUS_CHANGED,
            actorUserId: actorId,
            organizationId: t.ownerOrgId,
            targetType: 'organization',
            targetId: t.ownerOrgId,
            metadata: { to: 'suspended', reason, via: 'report' },
          },
          meta,
          tx,
        );
      } else if (t.ownerUserId) {
        const roles = await tx.platformUserRole.count({ where: { userId: t.ownerUserId } });
        if (roles > 0)
          throw conflict('Staff accounts are suspended from Staff and roles, not from reports.');
        await tx.user.update({
          where: { id: t.ownerUserId },
          data: { status: 'disabled', disabledAt: now, disabledReason: reason.slice(0, 500) },
        });
        await this.sessions.revokeAll(t.ownerUserId, 'account_disabled', { db: tx });
        await this.audit.record(
          {
            action: AUDIT_ACTIONS.ADMIN_USER_DISABLED,
            actorUserId: actorId,
            targetType: 'user',
            targetId: t.ownerUserId,
            metadata: { reason, via: 'report' },
          },
          meta,
          tx,
        );
      }
    }

    if (action !== 'none') {
      const what =
        action === 'warn_owner'
          ? `This is a warning about "${t.title}": ${reason}. Repeated problems can lead to suspension.`
          : `We acted on reports about "${t.title}": ${reason}`;
      await tellOwner(what);
    }
  }
}

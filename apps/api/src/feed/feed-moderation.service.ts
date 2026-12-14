import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_ACTIONS, NOTIFICATION_TYPES } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import type { PostDecisionInput } from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { conflict, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';
import { NotificationsService } from '../notifications/notifications.service';

/** The moderators' queue of reported feed posts. */
@Injectable()
export class FeedModerationService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Open: posts with reports nobody has looked at. Resolved: the latest decisions. */
  async list(status: 'open' | 'resolved') {
    const posts = await this.prisma.post.findMany({
      where:
        status === 'open'
          ? { reports: { some: { resolvedAt: null } } }
          : { reports: { some: {}, every: { resolvedAt: { not: null } } } },
      orderBy: { id: 'desc' },
      take: 100,
      select: {
        id: true,
        kind: true,
        body: true,
        status: true,
        removedReason: true,
        createdAt: true,
        author: { select: { id: true, fullName: true, email: true, status: true } },
        locality: { select: { name: true, district: true } },
        reports: {
          where: status === 'open' ? { resolvedAt: null } : {},
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            reason: true,
            createdAt: true,
            resolvedAt: true,
            reporter: { select: { id: true, fullName: true } },
          },
        },
      },
    });
    return posts
      .map((p) => ({
        id: p.id,
        kind: p.kind,
        body: p.body,
        status: p.status,
        removedReason: p.removedReason,
        createdAt: p.createdAt,
        author: {
          id: p.author.id,
          name: p.author.fullName,
          email: p.author.email,
          status: p.author.status,
        },
        area: `${p.locality.name}, ${p.locality.district}`,
        reportCount: p.reports.length,
        lastReportedAt: p.reports[0]?.createdAt ?? null,
        resolvedAt: p.reports[0]?.resolvedAt ?? null,
        reports: p.reports.slice(0, 10).map((r) => ({
          id: r.id,
          reason: r.reason,
          createdAt: r.createdAt,
          reporter: { id: r.reporter.id, name: r.reporter.fullName },
        })),
      }))
      .sort((a, b) =>
        status === 'open'
          ? b.reportCount - a.reportCount
          : (b.resolvedAt?.getTime() ?? 0) - (a.resolvedAt?.getTime() ?? 0),
      );
  }

  async decide(actorId: string, postId: string, input: PostDecisionInput, meta: RequestMeta) {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, status: true, authorUserId: true, body: true },
    });
    if (!post) throw notFound('This post no longer exists.');
    if (input.action === 'remove' && post.status === 'removed') {
      throw conflict('This post has already been removed.');
    }
    await this.prisma.$transaction(async (tx) => {
      const resolved = await tx.postReport.updateMany({
        where: { postId, resolvedAt: null },
        data: { resolvedAt: new Date() },
      });
      if (input.action === 'remove') {
        await tx.post.update({
          where: { id: postId },
          data: { status: 'removed', removedReason: input.reason! },
        });
        const excerpt = post.body.length > 80 ? `${post.body.slice(0, 79)}…` : post.body;
        await this.notifications.notify(
          [post.authorUserId],
          {
            type: NOTIFICATION_TYPES.POST_REMOVED,
            title: 'Your post was removed',
            body: `“${excerpt}” was removed by NearFeeds moderators. Reason: ${input.reason}`,
            link: '/feed',
            email: true,
          },
          tx,
        );
      }
      await this.audit.record(
        {
          action:
            input.action === 'remove'
              ? AUDIT_ACTIONS.POST_REMOVED
              : AUDIT_ACTIONS.POST_REPORTS_DISMISSED,
          actorUserId: actorId,
          targetType: 'post',
          targetId: postId,
          metadata: {
            reportsResolved: resolved.count,
            ...(input.reason ? { reason: input.reason } : {}),
          },
        },
        meta,
        tx,
      );
    });
  }
}

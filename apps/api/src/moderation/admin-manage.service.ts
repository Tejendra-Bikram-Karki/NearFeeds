import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  type AuditAction,
  MANAGE_ACTIONS,
  MANAGE_STATUSES,
  type ManageType,
  NOTIFICATION_TYPES,
} from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import type {
  AdminBulkActionInput,
  AdminListingAction,
  AdminManageQuery,
} from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { badRequest, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';
import { StorageService } from '../infrastructure/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AdminListingsService } from './admin-listings.service';

/** One row of the bulk manager, the same shape for every kind of content. */
export interface ManageRow {
  id: string;
  title: string;
  detail: string;
  status: string;
  createdAt: Date;
  owner: { id: string; name: string } | null;
  /** Where the public can see it, when it has a page of its own. */
  link: string | null;
  /** The text a Super Admin can correct in place (posts, reels, walkers). */
  editable: string | null;
}

export interface BulkResult {
  done: string[];
  failed: { id: string; message: string }[];
}

const excerpt = (text: string, max = 120) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/**
 * The Super Admin's bulk manager: page through jobs, listings, feed posts,
 * walkers and reels, and act on many at once. Jobs and listings go through the
 * same rules as the one-at-a-time moderation screens; every item is audited.
 */
@Injectable()
export class AdminManageService {
  private readonly logger = new Logger(AdminManageService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly listings: AdminListingsService,
  ) {}

  async list(type: ManageType, query: AdminManageQuery) {
    const status =
      query.status && (MANAGE_STATUSES[type] as readonly string[]).includes(query.status)
        ? query.status
        : undefined;
    const page = {
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    };
    const q = query.q ? { contains: query.q, mode: 'insensitive' as const } : undefined;
    let rows: ManageRow[];
    switch (type) {
      case 'job':
      case 'listing': {
        const found = await this.prisma.listing.findMany({
          where: {
            ...(type === 'job' ? { job: { isNot: null } } : { business: { isNot: null } }),
            ...(status ? { status: status as Prisma.ListingWhereInput['status'] } : {}),
            ...(q ? { OR: [{ title: q }, { organization: { name: q } }] } : {}),
          },
          orderBy: { id: 'desc' },
          ...page,
          select: {
            id: true,
            title: true,
            status: true,
            createdAt: true,
            expiresAt: true,
            organization: { select: { name: true } },
            sector: { select: { name: true } },
            createdBy: { select: { id: true, fullName: true } },
            _count: { select: { applications: true } },
          },
        });
        rows = found.map((r) => ({
          id: r.id,
          title: r.title,
          detail: [
            r.organization.name,
            r.sector.name,
            type === 'job' ? `${r._count.applications} applications` : null,
          ]
            .filter(Boolean)
            .join(' · '),
          status: r.status,
          createdAt: r.createdAt,
          owner: { id: r.createdBy.id, name: r.createdBy.fullName },
          link: type === 'job' ? `/jobs/${r.id}` : `/p/${r.id}`,
          editable: null,
        }));
        break;
      }
      case 'post': {
        const found = await this.prisma.post.findMany({
          where: {
            ...(status ? { status: status as 'published' | 'removed' } : {}),
            ...(q ? { OR: [{ body: q }, { author: { fullName: q } }] } : {}),
          },
          orderBy: { id: 'desc' },
          ...page,
          select: {
            id: true,
            kind: true,
            body: true,
            status: true,
            createdAt: true,
            reactionCount: true,
            commentCount: true,
            author: { select: { id: true, fullName: true } },
            locality: { select: { name: true } },
          },
        });
        rows = found.map((p) => ({
          id: p.id,
          title: excerpt(p.body || '(photos only)'),
          detail: `${p.kind.replace('_', ' ')} · ${p.locality.name} · ${p.reactionCount} reactions · ${p.commentCount} comments`,
          status: p.status,
          createdAt: p.createdAt,
          owner: { id: p.author.id, name: p.author.fullName },
          link: `/feed/${p.id}`,
          editable: p.body,
        }));
        break;
      }
      case 'walker': {
        const found = await this.prisma.walkProfile.findMany({
          where: {
            ...(status ? { status: status as 'active' | 'paused' | 'suspended' } : {}),
            ...(q ? { OR: [{ areaLabel: q }, { bio: q }, { user: { fullName: q } }] } : {}),
          },
          orderBy: { id: 'desc' },
          ...page,
          select: {
            id: true,
            bio: true,
            areaLabel: true,
            status: true,
            statusReason: true,
            createdAt: true,
            user: { select: { id: true, fullName: true } },
          },
        });
        rows = found.map((w) => ({
          id: w.id,
          title: w.user.fullName,
          detail: [w.areaLabel, w.bio ? excerpt(w.bio, 80) : null, w.statusReason]
            .filter(Boolean)
            .join(' · '),
          status: w.status,
          createdAt: w.createdAt,
          owner: { id: w.user.id, name: w.user.fullName },
          link: null,
          editable: w.bio ?? '',
        }));
        break;
      }
      case 'reel': {
        const found = await this.prisma.reel.findMany({
          where: {
            ...(status ? { status: status as 'published' | 'hidden' | 'removed' } : {}),
            ...(q ? { OR: [{ caption: q }, { author: { fullName: q } }] } : {}),
          },
          orderBy: { id: 'desc' },
          ...page,
          select: {
            id: true,
            caption: true,
            status: true,
            createdAt: true,
            viewCount: true,
            likeCount: true,
            organizationId: true,
            author: { select: { id: true, fullName: true } },
          },
        });
        rows = found.map((r) => ({
          id: r.id,
          title: r.caption ? excerpt(r.caption) : '(no caption)',
          detail: `${r.organizationId ? 'Sponsored · ' : ''}${r.viewCount} views · ${r.likeCount} likes`,
          status: r.status,
          createdAt: r.createdAt,
          owner: { id: r.author.id, name: r.author.fullName },
          link: null,
          editable: r.caption ?? '',
        }));
        break;
      }
    }
    const more = rows.length > query.limit;
    const data = more ? rows.slice(0, query.limit) : rows;
    return { rows: data, nextCursor: more ? data.at(-1)!.id : null };
  }

  /** Runs one action on each item; one failure never stops the rest. */
  async bulk(
    actorId: string,
    type: ManageType,
    input: AdminBulkActionInput,
    meta: RequestMeta,
  ): Promise<BulkResult> {
    if (!(MANAGE_ACTIONS[type] as readonly string[]).includes(input.action)) {
      throw badRequest(`"${input.action}" is not something you can do to this kind of item.`);
    }
    const result: BulkResult = { done: [], failed: [] };
    for (const id of input.ids) {
      try {
        await this.one(actorId, type, id, input, meta);
        result.done.push(id);
      } catch (e) {
        if (!(e instanceof HttpException))
          this.logger.error({ err: e, id, type }, 'bulk item failed');
        result.failed.push({
          id,
          message: e instanceof HttpException ? e.message : 'Something went wrong with this one.',
        });
      }
    }
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.ADMIN_BULK_ACTION,
        actorUserId: actorId,
        targetType: type,
        metadata: {
          action: input.action,
          done: result.done.length,
          failed: result.failed.length,
          ...(input.reason ? { reason: input.reason } : {}),
        },
      },
      meta,
    );
    return result;
  }

  private async one(
    actorId: string,
    type: ManageType,
    id: string,
    input: AdminBulkActionInput,
    meta: RequestMeta,
  ) {
    switch (type) {
      case 'job':
      case 'listing': {
        const found = await this.prisma.listing.count({
          where: {
            id,
            ...(type === 'job' ? { job: { isNot: null } } : { business: { isNot: null } }),
          },
        });
        if (!found) throw notFound(`This ${type} was not found.`);
        if (input.action === 'delete') {
          await this.listings.delete(actorId, id, input.reason, meta);
          return;
        }
        await this.listings.act(
          actorId,
          id,
          {
            action: input.action as AdminListingAction,
            reason: input.reason,
            notifyOwner: true,
          },
          meta,
        );
        return;
      }
      case 'post':
        return this.post(actorId, id, input, meta);
      case 'walker':
        return this.walker(actorId, id, input, meta);
      case 'reel':
        return this.reel(actorId, id, input, meta);
    }
  }

  private async post(actorId: string, id: string, input: AdminBulkActionInput, meta: RequestMeta) {
    const post = await this.prisma.post.findUnique({
      where: { id },
      select: { status: true, body: true, authorUserId: true, repostOfId: true },
    });
    if (!post) throw notFound('This post no longer exists.');
    if (input.action === 'delete') {
      const images = await this.prisma.postImage.findMany({
        where: { postId: id },
        select: { document: { select: { id: true, storageKey: true } } },
      });
      await this.prisma.$transaction(async (tx) => {
        await tx.post.delete({ where: { id } });
        if (post.repostOfId) {
          await tx.post.updateMany({
            where: { id: post.repostOfId, repostCount: { gt: 0 } },
            data: { repostCount: { decrement: 1 } },
          });
        }
        if (images.length) {
          await tx.document.updateMany({
            where: { id: { in: images.map((i) => i.document.id) } },
            data: { status: 'deleted', deletedAt: new Date() },
          });
        }
        await this.audit.record(
          {
            action: AUDIT_ACTIONS.ADMIN_POST_ERASED,
            actorUserId: actorId,
            targetType: 'post',
            targetId: id,
            metadata: {
              authorUserId: post.authorUserId,
              ...(input.reason ? { reason: input.reason } : {}),
            },
          },
          meta,
          tx,
        );
      });
      for (const i of images)
        await this.storage.delete(i.document.storageKey).catch(() => undefined);
      return;
    }
    const remove = input.action === 'remove';
    if (remove && post.status === 'removed') throw badRequest('Already removed.');
    if (!remove && post.status === 'published') throw badRequest('Already live.');
    await this.prisma.$transaction(async (tx) => {
      await tx.post.update({
        where: { id },
        data: remove
          ? { status: 'removed', removedReason: input.reason! }
          : { status: 'published', removedReason: null },
      });
      await tx.postReport.updateMany({
        where: { postId: id, resolvedAt: null },
        data: { resolvedAt: new Date() },
      });
      if (remove) {
        await this.notifications.notify(
          [post.authorUserId],
          {
            type: NOTIFICATION_TYPES.POST_REMOVED,
            title: 'Your post was removed',
            body: `“${excerpt(post.body, 80)}” was removed by NearFeeds moderators. Reason: ${input.reason}`,
            link: '/feed',
            email: true,
          },
          tx,
        );
      }
      await this.audit.record(
        {
          action: remove ? AUDIT_ACTIONS.POST_REMOVED : AUDIT_ACTIONS.ADMIN_POST_RESTORED,
          actorUserId: actorId,
          targetType: 'post',
          targetId: id,
          metadata: input.reason ? { reason: input.reason } : {},
        },
        meta,
        tx,
      );
    });
  }

  private async walker(
    actorId: string,
    id: string,
    input: AdminBulkActionInput,
    meta: RequestMeta,
  ) {
    const w = await this.prisma.walkProfile.findUnique({
      where: { id },
      select: { userId: true, status: true },
    });
    if (!w) throw notFound('This walk profile no longer exists.');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (input.action === 'delete') {
        await tx.walkProfile.delete({ where: { id } });
      } else if (input.action === 'suspend') {
        if (w.status === 'suspended') throw badRequest('Already suspended.');
        await tx.walkProfile.update({
          where: { id },
          data: { status: 'suspended', statusReason: input.reason! },
        });
      } else {
        if (w.status === 'active') throw badRequest('Already active.');
        await tx.walkProfile.update({
          where: { id },
          data: { status: 'active', statusReason: null },
        });
      }
      if (input.action !== 'restore') {
        // A suspended or erased walker can't keep pending invitations open.
        await tx.walkInvite.updateMany({
          where: { status: 'pending', OR: [{ fromUserId: w.userId }, { toUserId: w.userId }] },
          data: { status: 'cancelled', respondedAt: now },
        });
      }
      await tx.walkReport.updateMany({
        where: { reportedUserId: w.userId, status: 'open' },
        data: {
          status: input.action === 'restore' ? 'dismissed' : 'actioned',
          reviewedById: actorId,
          reviewedAt: now,
        },
      });
      await this.audit.record(
        {
          action:
            input.action === 'delete'
              ? AUDIT_ACTIONS.ADMIN_WALK_PROFILE_ERASED
              : input.action === 'suspend'
                ? AUDIT_ACTIONS.WALK_PROFILE_SUSPENDED
                : AUDIT_ACTIONS.WALK_PROFILE_RESTORED,
          actorUserId: actorId,
          targetType: 'user',
          targetId: w.userId,
          metadata: input.reason ? { reason: input.reason } : {},
        },
        meta,
        tx,
      );
    });
  }

  private async reel(actorId: string, id: string, input: AdminBulkActionInput, meta: RequestMeta) {
    const reel = await this.prisma.reel.findUnique({
      where: { id },
      select: { status: true, organizationId: true, campaign: { select: { id: true } } },
    });
    if (!reel) throw notFound('This reel no longer exists.');
    if (input.action === 'delete' && reel.campaign) {
      throw badRequest('This reel runs a paid ad campaign. Remove it instead of erasing it.');
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (input.action === 'delete') {
        await tx.reel.delete({ where: { id } });
      } else {
        const status = input.action === 'remove' ? 'removed' : 'published';
        if (reel.status === status)
          throw badRequest(`Already ${status === 'removed' ? 'removed' : 'live'}.`);
        await tx.reel.update({ where: { id }, data: { status } });
        await tx.reelReport.updateMany({
          where: { reelId: id, status: 'open' },
          data: {
            status: input.action === 'remove' ? 'actioned' : 'dismissed',
            reviewedById: actorId,
            reviewedAt: now,
          },
        });
      }
      await this.audit.record(
        {
          action:
            input.action === 'delete'
              ? AUDIT_ACTIONS.ADMIN_REEL_ERASED
              : input.action === 'remove'
                ? AUDIT_ACTIONS.REEL_REMOVED
                : AUDIT_ACTIONS.REEL_RESTORED,
          actorUserId: actorId,
          ...(reel.organizationId ? { organizationId: reel.organizationId } : {}),
          targetType: 'reel',
          targetId: id,
          metadata: input.reason ? { reason: input.reason } : {},
        },
        meta,
        tx,
      );
    });
  }

  /** Corrects a post's text, a reel's caption or a walker's bio. */
  async edit(actorId: string, type: ManageType, id: string, text: string, meta: RequestMeta) {
    const record = (action: AuditAction, targetType: string, targetId: string) =>
      this.audit.record({ action, actorUserId: actorId, targetType, targetId }, meta);
    switch (type) {
      case 'post': {
        if (!text) throw badRequest('A post needs some text.');
        const p = await this.prisma.post.updateMany({ where: { id }, data: { body: text } });
        if (!p.count) throw notFound('This post no longer exists.');
        await record(AUDIT_ACTIONS.ADMIN_POST_EDITED, 'post', id);
        return;
      }
      case 'reel': {
        if (text.length > 500) throw badRequest('A caption can be at most 500 characters.');
        const r = await this.prisma.reel.updateMany({
          where: { id },
          data: { caption: text || null },
        });
        if (!r.count) throw notFound('This reel no longer exists.');
        await record(AUDIT_ACTIONS.ADMIN_REEL_EDITED, 'reel', id);
        return;
      }
      case 'walker': {
        if (text.length > 300) throw badRequest('A walker bio can be at most 300 characters.');
        const w = await this.prisma.walkProfile.findUnique({
          where: { id },
          select: { userId: true },
        });
        if (!w) throw notFound('This walk profile no longer exists.');
        await this.prisma.walkProfile.update({
          where: { id },
          data: { bio: text || null },
        });
        await record(AUDIT_ACTIONS.ADMIN_WALK_PROFILE_EDITED, 'user', w.userId);
        return;
      }
      default:
        throw badRequest('Edit jobs and listings from their own admin pages.');
    }
  }
}

import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  EARN_RULES as E,
  NOTIFICATION_TYPES as N,
  PLATFORM_PERMISSIONS as P,
  RATE_LIMITS,
  SECTOR_SLUGS,
  PLATFORM_SETTINGS,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import type {
  AdminAdActionInput,
  adCreateSchema,
  adminAdDecisionSchema,
  adminPointsAdjustSchema,
  adminReelDecisionSchema,
  reelCreateSchema,
  reelReportSchema,
  reelShareSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import { API_CONFIG } from '../config/config.module';
import type { ApiEnv } from '../config/env';
import type { AuthUser } from '../identity/auth.types';
import { PRISMA } from '../infrastructure/database.module';
import { StorageService } from '../infrastructure/storage.service';
import { MessagesService } from '../messages/messages.service';
import { BillingService } from '../billing/billing.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../platform/settings.service';

type ReelInput = z.output<typeof reelCreateSchema>;
type AdInput = z.output<typeof adCreateSchema>;
type ShareInput = z.output<typeof reelShareSchema>;
type ReportInput = z.output<typeof reelReportSchema>;

const REELS_PER_DAY = [E.reelsPerDay, 24 * 60 * 60] as const;
const REPORTS_PER_DAY = [20, 24 * 60 * 60] as const;
const SHARES_PER_HOUR = [30, 60 * 60] as const;

const REEL_SELECT = {
  id: true,
  authorUserId: true,
  organizationId: true,
  caption: true,
  status: true,
  likeCount: true,
  commentCount: true,
  repostCount: true,
  shareCount: true,
  viewCount: true,
  createdAt: true,
  author: { select: { id: true, fullName: true, avatarDocumentId: true } },
  campaign: {
    select: {
      id: true,
      organizationId: true,
      status: true,
      rewardPoints: true,
      linkUrl: true,
      linkLabel: true,
      maxViews: true,
      paidViews: true,
      organization: { select: { id: true, name: true, slug: true } },
    },
  },
} satisfies Prisma.ReelSelect;

type ReelRow = Prisma.ReelGetPayload<{ select: typeof REEL_SELECT }>;

/** Midnight UTC today: the daily points cap resets here. */
const startOfUtcDay = (now = new Date()) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/**
 * Earn: short vertical videos. Members post reels and like, comment, repost
 * and share them to direct messages. Organizations run sponsored reels that
 * a platform admin approves first; members collect in-app points (no cash
 * value) for watching a sponsored reel through, once per campaign, timed by
 * the server and capped per day.
 */
@Injectable()
export class EarnService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(API_CONFIG) private readonly config: ApiEnv,
    private readonly storage: StorageService,
    private readonly messages: MessagesService,
    private readonly notifications: NotificationsService,
    private readonly rateLimits: RateLimitService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
    private readonly settings: SettingsService,
  ) {}

  /** Admin-tuned Earn numbers (Settings), with the built-in rules as defaults. */
  private dailyPointsCap() {
    return this.settings.bounded(PLATFORM_SETTINGS.EARN_DAILY_POINTS_CAP, E.dailyPointsCap);
  }

  async requireOpen(): Promise<void> {
    const open = await this.prisma.sector.count({
      where: { slug: SECTOR_SLUGS.EARN, isActive: true },
    });
    if (!open) throw notFound('Earn is not open yet.');
  }

  private requireActive(user: AuthUser) {
    if (user.status !== 'active') {
      throw forbidden('Confirm your email or phone number first.');
    }
  }

  /** People this member blocked or who blocked them: their reels never show. */
  private async blockedIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerUserId: userId }, { blockedUserId: userId }] },
      select: { blockerUserId: true, blockedUserId: true },
    });
    return rows.map((r) => (r.blockerUserId === userId ? r.blockedUserId : r.blockerUserId));
  }

  private async memberOrgIds(userId: string): Promise<Set<string>> {
    const rows = await this.prisma.organizationMember.findMany({
      where: { userId, status: 'active' },
      select: { organizationId: true },
    });
    return new Set(rows.map((r) => r.organizationId));
  }

  private async isModerator(userId: string): Promise<boolean> {
    const platform = await this.access.platformAccess(userId);
    return platform.permissions.has(P.REPORTS_READ);
  }

  /** Whether a member may collect points for this sponsored reel. */
  private canEarn(user: AuthUser, reel: ReelRow, orgIds: Set<string>) {
    return (
      user.status === 'active' &&
      reel.authorUserId !== user.id &&
      !!reel.campaign &&
      reel.campaign.status === 'active' &&
      reel.campaign.paidViews < reel.campaign.maxViews &&
      !orgIds.has(reel.campaign.organizationId)
    );
  }

  private async view(user: AuthUser, rows: ReelRow[], orgIds?: Set<string>) {
    const ids = rows.map((r) => r.id);
    const campaignIds = rows.flatMap((r) => (r.campaign ? [r.campaign.id] : []));
    const [likes, reposts, rewarded, orgs] = await Promise.all([
      this.prisma.reelLike.findMany({
        where: { userId: user.id, reelId: { in: ids } },
        select: { reelId: true },
      }),
      this.prisma.reelRepost.findMany({
        where: { userId: user.id, reelId: { in: ids } },
        select: { reelId: true },
      }),
      campaignIds.length
        ? this.prisma.pointsEntry.findMany({
            where: { userId: user.id, reason: 'ad_view', campaignId: { in: campaignIds } },
            select: { campaignId: true },
          })
        : Promise.resolve([]),
      orgIds ? Promise.resolve(orgIds) : this.memberOrgIds(user.id),
    ]);
    const liked = new Set(likes.map((l) => l.reelId));
    const reposted = new Set(reposts.map((l) => l.reelId));
    const paid = new Set(rewarded.map((r) => r.campaignId));
    return rows.map((r) => ({
      id: r.id,
      caption: r.caption,
      status: r.status,
      createdAt: r.createdAt,
      videoUrl: `/api/v1/earn/reels/${r.id}/video`,
      author: { id: r.author.id, name: r.author.fullName, avatarId: r.author.avatarDocumentId },
      organization: r.campaign?.organization ?? null,
      counts: {
        likes: r.likeCount,
        comments: r.commentCount,
        reposts: r.repostCount,
        shares: r.shareCount,
        views: r.viewCount,
      },
      liked: liked.has(r.id),
      reposted: reposted.has(r.id),
      mine: r.authorUserId === user.id,
      sponsored: r.campaign
        ? {
            rewardPoints: r.campaign.rewardPoints,
            linkUrl: r.campaign.linkUrl,
            linkLabel: r.campaign.linkLabel,
            rewarded: paid.has(r.campaign.id),
            canEarn: !paid.has(r.campaign.id) && this.canEarn(user, r, orgs),
            minWatchMs: E.adMinWatchMs,
          }
        : null,
    }));
  }

  /**
   * The reel feed, newest first, with one sponsored reel after every few
   * regular ones. The cursor is the id of the last regular reel shown.
   */
  async feed(user: AuthUser, cursor?: string, order: 'newest' | 'oldest' = 'newest') {
    const blocked = await this.blockedIds(user.id);
    const after = cursor && /^[0-9a-f-]{36}$/i.test(cursor) ? cursor : undefined;
    const regular = await this.prisma.reel.findMany({
      where: {
        status: 'published',
        campaign: null,
        ...(blocked.length ? { authorUserId: { notIn: blocked } } : {}),
        ...(after ? { id: order === 'oldest' ? { gt: after } : { lt: after } } : {}),
      },
      orderBy: { id: order === 'oldest' ? 'asc' : 'desc' },
      take: E.pageSize + 1,
      select: REEL_SELECT,
    });
    const hasMore = regular.length > E.pageSize;
    const page = regular.slice(0, E.pageSize);

    // Sponsored reels the member has not been paid for yet, least shown first.
    const adEvery = await this.settings.bounded(PLATFORM_SETTINGS.EARN_AD_EVERY, E.adEvery);
    const slots = Math.max(1, Math.floor(page.length / adEvery));
    const ads = await this.prisma.reel.findMany({
      where: {
        status: 'published',
        campaign: {
          status: 'active',
          points: { none: { userId: user.id, reason: 'ad_view' } },
        },
      },
      orderBy: [{ viewCount: 'asc' }, { id: 'desc' }],
      take: slots * 3,
      select: REEL_SELECT,
    });
    const orgIds = await this.memberOrgIds(user.id);
    const payable = ads
      .filter((a) => a.campaign && a.campaign.paidViews < a.campaign.maxViews)
      .slice(0, slots);

    const mixed: ReelRow[] = [];
    page.forEach((reel, i) => {
      mixed.push(reel);
      if ((i + 1) % adEvery === 0 && payable.length) mixed.push(payable.shift()!);
    });
    if (!after && page.length < adEvery && payable.length) mixed.push(payable.shift()!);

    return {
      data: await this.view(user, mixed, orgIds),
      meta: { nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null },
    };
  }

  private async loadVisible(user: AuthUser, reelId: string): Promise<ReelRow> {
    const reel = await this.prisma.reel.findUnique({ where: { id: reelId }, select: REEL_SELECT });
    if (!reel || !(await this.canSee(user.id, reel))) throw notFound('This reel was not found.');
    return reel;
  }

  /** Published reels are public to members; owners, their team and moderators see the rest. */
  private async canSee(userId: string, reel: ReelRow): Promise<boolean> {
    if (reel.authorUserId === userId) return reel.status !== 'removed';
    const blocked = await this.blockedIds(userId);
    if (blocked.includes(reel.authorUserId)) return false;
    const campaignLive =
      !reel.campaign || ['active', 'paused', 'ended'].includes(reel.campaign.status);
    if (reel.status === 'published' && campaignLive) return true;
    if (reel.campaign && (await this.memberOrgIds(userId)).has(reel.campaign.organizationId)) {
      return reel.status !== 'removed';
    }
    return this.isModerator(userId);
  }

  async one(user: AuthUser, reelId: string) {
    const reel = await this.loadVisible(user, reelId);
    return (await this.view(user, [reel]))[0]!;
  }

  async videoUrl(user: AuthUser, reelId: string) {
    const reel = await this.loadVisible(user, reelId);
    const doc = await this.prisma.reel.findUniqueOrThrow({
      where: { id: reel.id },
      select: { video: { select: { storageKey: true } } },
    });
    return this.storage.imageUrl(doc.video.storageKey, 60 * 60);
  }

  private async claimVideo(userId: string, documentId: string) {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, ownerUserId: userId, kind: 'reel_video', status: 'ready' },
      select: { id: true, reel: { select: { id: true } } },
    });
    if (!doc) throw badRequest('Upload the video again, then post it.');
    if (doc.reel) throw conflict('This video is already posted.');
  }

  async create(user: AuthUser, input: ReelInput) {
    this.requireActive(user);
    await this.rateLimits.consume('reel', user.id, REELS_PER_DAY);
    await this.claimVideo(user.id, input.videoDocumentId);
    const reel = await this.prisma.reel.create({
      data: {
        authorUserId: user.id,
        videoDocumentId: input.videoDocumentId,
        caption: input.caption ?? null,
      },
      select: REEL_SELECT,
    });
    return (await this.view(user, [reel]))[0]!;
  }

  async remove(user: AuthUser, reelId: string) {
    const reel = await this.prisma.reel.findFirst({
      where: { id: reelId, authorUserId: user.id, status: { not: 'removed' } },
      select: { id: true, campaign: { select: { id: true, status: true } } },
    });
    if (!reel) throw notFound('This reel was not found.');
    await this.prisma.$transaction([
      this.prisma.reel.update({ where: { id: reel.id }, data: { status: 'removed' } }),
      ...(reel.campaign
        ? [
            this.prisma.adCampaign.update({
              where: { id: reel.campaign.id },
              data: { status: 'ended' },
            }),
          ]
        : []),
    ]);
  }

  async mine(user: AuthUser) {
    const [reels, reposts] = await Promise.all([
      this.prisma.reel.findMany({
        where: { authorUserId: user.id, status: { not: 'removed' }, campaign: null },
        orderBy: { id: 'desc' },
        take: 60,
        select: REEL_SELECT,
      }),
      this.prisma.reelRepost.findMany({
        where: { userId: user.id, reel: { status: 'published' } },
        orderBy: { createdAt: 'desc' },
        take: 60,
        select: { reel: { select: REEL_SELECT } },
      }),
    ]);
    return {
      reels: await this.view(user, reels),
      reposts: await this.view(
        user,
        reposts.map((r) => r.reel),
      ),
    };
  }

  // --- Reactions --------------------------------------------------------------

  async like(user: AuthUser, reelId: string, on: boolean) {
    const reel = await this.loadVisible(user, reelId);
    if (on) {
      const created = await this.prisma.reelLike
        .create({ data: { reelId: reel.id, userId: user.id } })
        .then(() => true)
        .catch((e: { code?: string }) => {
          if (e.code === 'P2002') return false;
          throw e;
        });
      if (created) {
        await this.prisma.reel.update({
          where: { id: reel.id },
          data: { likeCount: { increment: 1 } },
        });
      }
    } else {
      const { count } = await this.prisma.reelLike.deleteMany({
        where: { reelId: reel.id, userId: user.id },
      });
      if (count) {
        await this.prisma.reel.updateMany({
          where: { id: reel.id, likeCount: { gt: 0 } },
          data: { likeCount: { decrement: 1 } },
        });
      }
    }
    return this.counts(reel.id, user.id);
  }

  async repost(user: AuthUser, reelId: string, on: boolean) {
    const reel = await this.loadVisible(user, reelId);
    if (on) {
      if (reel.authorUserId === user.id) throw badRequest('You cannot repost your own reel.');
      if (reel.status !== 'published') throw badRequest('This reel cannot be reposted.');
      const created = await this.prisma.reelRepost
        .create({ data: { reelId: reel.id, userId: user.id } })
        .then(() => true)
        .catch((e: { code?: string }) => {
          if (e.code === 'P2002') return false;
          throw e;
        });
      if (created) {
        await this.prisma.reel.update({
          where: { id: reel.id },
          data: { repostCount: { increment: 1 } },
        });
      }
    } else {
      const { count } = await this.prisma.reelRepost.deleteMany({
        where: { reelId: reel.id, userId: user.id },
      });
      if (count) {
        await this.prisma.reel.updateMany({
          where: { id: reel.id, repostCount: { gt: 0 } },
          data: { repostCount: { decrement: 1 } },
        });
      }
    }
    return this.counts(reel.id, user.id);
  }

  private async counts(reelId: string, userId: string) {
    const [r, liked, reposted] = await Promise.all([
      this.prisma.reel.findUniqueOrThrow({
        where: { id: reelId },
        select: {
          likeCount: true,
          commentCount: true,
          repostCount: true,
          shareCount: true,
          viewCount: true,
        },
      }),
      this.prisma.reelLike.count({ where: { reelId, userId } }),
      this.prisma.reelRepost.count({ where: { reelId, userId } }),
    ]);
    return {
      counts: {
        likes: r.likeCount,
        comments: r.commentCount,
        reposts: r.repostCount,
        shares: r.shareCount,
        views: r.viewCount,
      },
      liked: liked > 0,
      reposted: reposted > 0,
    };
  }

  // --- Comments ---------------------------------------------------------------

  async comments(user: AuthUser, reelId: string, before?: string) {
    const reel = await this.loadVisible(user, reelId);
    const blocked = await this.blockedIds(user.id);
    const rows = await this.prisma.reelComment.findMany({
      where: {
        reelId: reel.id,
        deletedAt: null,
        ...(blocked.length ? { userId: { notIn: blocked } } : {}),
        ...(before ? { id: { lt: before } } : {}),
      },
      orderBy: { id: 'desc' },
      take: E.commentPageSize + 1,
      select: {
        id: true,
        body: true,
        createdAt: true,
        user: { select: { id: true, fullName: true, avatarDocumentId: true } },
      },
    });
    const page = rows.slice(0, E.commentPageSize);
    return {
      data: page.map((c) => ({
        id: c.id,
        body: c.body,
        createdAt: c.createdAt,
        author: { id: c.user.id, name: c.user.fullName, avatarId: c.user.avatarDocumentId },
        canDelete: c.user.id === user.id || reel.authorUserId === user.id,
      })),
      meta: { nextBefore: rows.length > E.commentPageSize ? (page.at(-1)?.id ?? null) : null },
    };
  }

  async comment(user: AuthUser, reelId: string, body: string) {
    this.requireActive(user);
    const reel = await this.loadVisible(user, reelId);
    if (reel.status !== 'published') throw badRequest('Comments are closed on this reel.');
    await this.rateLimits.consume('reel-comment', user.id, RATE_LIMITS.COMMENT_PER_USER);
    const c = await this.prisma.$transaction(async (tx) => {
      const created = await tx.reelComment.create({
        data: { reelId: reel.id, userId: user.id, body },
        select: { id: true, body: true, createdAt: true },
      });
      await tx.reel.update({ where: { id: reel.id }, data: { commentCount: { increment: 1 } } });
      if (reel.authorUserId !== user.id) {
        await this.notifications.notify(
          [reel.authorUserId],
          {
            type: N.REEL_COMMENT,
            title: `${user.fullName} commented on your reel`,
            body: body.length > 140 ? `${body.slice(0, 139)}…` : body,
            link: `/earn/r/${reel.id}`,
          },
          tx,
        );
      }
      return created;
    });
    return {
      ...c,
      author: { id: user.id, name: user.fullName, avatarId: null as string | null },
      canDelete: true,
    };
  }

  async deleteComment(user: AuthUser, commentId: string) {
    const c = await this.prisma.reelComment.findFirst({
      where: { id: commentId, deletedAt: null },
      select: { id: true, userId: true, reelId: true, reel: { select: { authorUserId: true } } },
    });
    if (!c || (c.userId !== user.id && c.reel.authorUserId !== user.id)) {
      throw notFound('This comment was not found.');
    }
    await this.prisma.$transaction([
      this.prisma.reelComment.update({ where: { id: c.id }, data: { deletedAt: new Date() } }),
      this.prisma.reel.updateMany({
        where: { id: c.reelId, commentCount: { gt: 0 } },
        data: { commentCount: { decrement: 1 } },
      }),
    ]);
  }

  // --- Sharing to direct messages ----------------------------------------------

  async share(user: AuthUser, reelId: string, input: ShareInput) {
    this.requireActive(user);
    const reel = await this.loadVisible(user, reelId);
    if (reel.status !== 'published') throw badRequest('This reel cannot be shared.');
    await this.rateLimits.consume('reel-share', user.id, SHARES_PER_HOUR);
    const link = `${this.config.WEB_PUBLIC_URL.replace(/\/$/, '')}/earn/r/${reel.id}`;
    const caption = reel.caption
      ? `“${reel.caption.length > 80 ? `${reel.caption.slice(0, 79)}…` : reel.caption}”\n`
      : '';
    const body = `${input.note ? `${input.note}\n\n` : ''}🎬 ${caption}${link}`;
    const sent: string[] = [];
    const failed: string[] = [];
    for (const to of [...new Set(input.userIds)]) {
      if (to === user.id) continue;
      try {
        await this.messages.start(user, to, body);
        sent.push(to);
      } catch {
        failed.push(to);
      }
    }
    if (sent.length) {
      await this.prisma.reel.update({
        where: { id: reel.id },
        data: { shareCount: { increment: sent.length } },
      });
    }
    return { sent: sent.length, failed };
  }

  // --- Watching and points -----------------------------------------------------

  async startView(user: AuthUser, reelId: string) {
    const reel = await this.loadVisible(user, reelId);
    const [view] = await this.prisma.$transaction([
      this.prisma.reelView.create({
        data: { reelId: reel.id, userId: user.id },
        select: { id: true, startedAt: true },
      }),
      this.prisma.reel.update({ where: { id: reel.id }, data: { viewCount: { increment: 1 } } }),
    ]);
    return { viewId: view.id, startedAt: view.startedAt };
  }

  /**
   * Ends a watch session and pays for a sponsored view when it qualifies:
   * the session is the member's own, it lasted long enough by the server's
   * clock, the campaign still runs and has budget, the member was not paid
   * for it before, and today's cap is not reached.
   */
  async completeView(user: AuthUser, viewId: string, watchedMs?: number) {
    const view = await this.prisma.reelView.findFirst({
      where: { id: viewId, userId: user.id },
      select: { id: true, reelId: true, startedAt: true, completedAt: true },
    });
    if (!view) throw notFound('This view was not found.');
    const now = new Date();
    const elapsed = now.getTime() - view.startedAt.getTime();
    const reel = await this.prisma.reel.findUniqueOrThrow({
      where: { id: view.reelId },
      select: REEL_SELECT,
    });
    const result = (awarded: number, reason: string, extra: Record<string, unknown> = {}) => ({
      awarded,
      reason,
      ...extra,
    });

    if (!reel.campaign) {
      if (!view.completedAt) {
        await this.prisma.reelView.update({
          where: { id: view.id },
          data: { completedAt: now, watchedMs: watchedMs ?? Math.min(elapsed, 3_600_000) },
        });
      }
      return { ...result(0, 'not_sponsored'), balance: await this.balance(user.id) };
    }
    if (view.completedAt)
      return { ...result(0, 'already_done'), balance: await this.balance(user.id) };
    if (elapsed > E.viewTtlMs)
      return { ...result(0, 'expired'), balance: await this.balance(user.id) };
    if (elapsed < E.adMinWatchMs) {
      return {
        ...result(0, 'too_soon', { remainingMs: E.adMinWatchMs - elapsed }),
        balance: await this.balance(user.id),
      };
    }

    const orgIds = await this.memberOrgIds(user.id);
    const campaign = reel.campaign;
    const outcome = await this.prisma
      .$transaction(
        async (tx) => {
          await tx.reelView.update({
            where: { id: view.id },
            data: { completedAt: now, watchedMs: watchedMs ?? Math.min(elapsed, 3_600_000) },
          });
          if (!this.canEarn(user, reel, orgIds)) return result(0, 'not_eligible');
          const already = await tx.pointsEntry.count({
            where: { userId: user.id, campaignId: campaign.id, reason: 'ad_view' },
          });
          if (already) return result(0, 'already_rewarded');
          const today = await tx.pointsEntry.aggregate({
            where: { userId: user.id, reason: 'ad_view', createdAt: { gte: startOfUtcDay(now) } },
            _sum: { delta: true },
          });
          const room = (await this.dailyPointsCap()) - (today._sum.delta ?? 0);
          if (room <= 0) return result(0, 'daily_cap');
          const paid = await tx.adCampaign.updateMany({
            where: { id: campaign.id, status: 'active', paidViews: { lt: campaign.maxViews } },
            data: { paidViews: { increment: 1 } },
          });
          if (!paid.count) return result(0, 'budget_spent');
          const points = Math.min(campaign.rewardPoints, room);
          await tx.pointsEntry.create({
            data: {
              userId: user.id,
              delta: points,
              reason: 'ad_view',
              reelId: reel.id,
              campaignId: campaign.id,
            },
          });
          await tx.adCampaign.updateMany({
            where: { id: campaign.id, paidViews: { gte: campaign.maxViews } },
            data: { status: 'ended' },
          });
          return result(points, 'rewarded');
        },
        { isolationLevel: 'Serializable' },
      )
      .catch((e: { code?: string }) => {
        // Two tabs claiming the same campaign: the unique index lets only one through.
        if (e.code === 'P2002' || e.code === 'P2034') return result(0, 'already_rewarded');
        throw e;
      });
    return { ...outcome, balance: await this.balance(user.id) };
  }

  private async balance(userId: string): Promise<number> {
    const sum = await this.prisma.pointsEntry.aggregate({
      where: { userId },
      _sum: { delta: true },
    });
    return sum._sum.delta ?? 0;
  }

  async points(user: AuthUser) {
    const [balance, today, entries] = await Promise.all([
      this.balance(user.id),
      this.prisma.pointsEntry.aggregate({
        where: { userId: user.id, reason: 'ad_view', createdAt: { gte: startOfUtcDay() } },
        _sum: { delta: true },
      }),
      this.prisma.pointsEntry.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          delta: true,
          reason: true,
          note: true,
          createdAt: true,
          campaign: { select: { organization: { select: { name: true } } } },
        },
      }),
    ]);
    return {
      balance,
      today: today._sum.delta ?? 0,
      dailyCap: await this.dailyPointsCap(),
      entries: entries.map((e) => ({
        id: e.id,
        delta: e.delta,
        reason: e.reason,
        note: e.note,
        createdAt: e.createdAt,
        sponsor: e.campaign?.organization.name ?? null,
      })),
    };
  }

  // --- Reports -----------------------------------------------------------------

  async report(user: AuthUser, reelId: string, input: ReportInput) {
    const reel = await this.loadVisible(user, reelId);
    if (reel.authorUserId === user.id) throw badRequest('You cannot report your own reel.');
    await this.rateLimits.consume('reel-report', user.id, REPORTS_PER_DAY);
    await this.prisma.reelReport.upsert({
      where: { reelId_reporterUserId: { reelId: reel.id, reporterUserId: user.id } },
      create: {
        reelId: reel.id,
        reporterUserId: user.id,
        reason: input.reason,
        details: input.details ?? null,
      },
      update: { reason: input.reason, details: input.details ?? null, status: 'open' },
    });
    const open = await this.prisma.reelReport.count({
      where: { reelId: reel.id, status: 'open' },
    });
    if (
      open >=
      (await this.settings.bounded(PLATFORM_SETTINGS.EARN_AUTO_HIDE_REPORTS, E.autoHideReports))
    ) {
      await this.prisma.reel.updateMany({
        where: { id: reel.id, status: 'published' },
        data: { status: 'hidden' },
      });
    }
  }

  // --- Organization ads --------------------------------------------------------

  private adView(a: {
    id: string;
    status: string;
    rewardPoints: number;
    maxViews: number;
    paidViews: number;
    linkUrl: string | null;
    linkLabel: string | null;
    reviewNote: string | null;
    createdAt: Date;
    reel: { id: string; caption: string | null; status: string; viewCount: number };
    organization?: { id: string; name: string; slug: string };
  }) {
    return {
      id: a.id,
      status: a.status,
      rewardPoints: a.rewardPoints,
      maxViews: a.maxViews,
      paidViews: a.paidViews,
      budgetPoints: a.rewardPoints * a.maxViews,
      linkUrl: a.linkUrl,
      linkLabel: a.linkLabel,
      reviewNote: a.reviewNote,
      createdAt: a.createdAt,
      reel: {
        id: a.reel.id,
        caption: a.reel.caption,
        status: a.reel.status,
        views: a.reel.viewCount,
        videoUrl: `/api/v1/earn/reels/${a.reel.id}/video`,
      },
      organization: a.organization ?? null,
    };
  }

  private readonly AD_SELECT = {
    id: true,
    status: true,
    rewardPoints: true,
    maxViews: true,
    paidViews: true,
    linkUrl: true,
    linkLabel: true,
    reviewNote: true,
    createdAt: true,
    reel: { select: { id: true, caption: true, status: true, viewCount: true } },
    organization: { select: { id: true, name: true, slug: true } },
  } satisfies Prisma.AdCampaignSelect;

  async orgAds(orgId: string) {
    const ads = await this.prisma.adCampaign.findMany({
      where: { organizationId: orgId, reel: { status: { not: 'removed' } } },
      orderBy: { createdAt: 'desc' },
      select: this.AD_SELECT,
    });
    return ads.map((a) => this.adView(a));
  }

  async createAd(user: AuthUser, orgId: string, input: AdInput) {
    this.requireActive(user);
    await this.rateLimits.consume('reel', user.id, REELS_PER_DAY);
    await this.claimVideo(user.id, input.videoDocumentId);
    const ad = await this.prisma.$transaction(async (tx) => {
      // When sponsored ads must be paid for, one credit is used and caps the views.
      const credit = await this.billing.requireCredit(tx, orgId, 'sponsored_ad');
      const maxViews = credit?.adViews ? Math.min(input.maxViews, credit.adViews) : input.maxViews;
      return tx.adCampaign.create({
        data: {
          organization: { connect: { id: orgId } },
          createdById: user.id,
          linkUrl: input.linkUrl ?? null,
          linkLabel: input.linkLabel ?? null,
          rewardPoints: input.rewardPoints,
          maxViews,
          reel: {
            create: {
              authorUserId: user.id,
              organizationId: orgId,
              videoDocumentId: input.videoDocumentId,
              caption: input.caption ?? null,
            },
          },
        },
        select: this.AD_SELECT,
      });
    });
    return this.adView(ad);
  }

  /** Pause, resume or end an approved ad. Pending and rejected ads wait for review. */
  async setAdStatus(orgId: string, adId: string, status: 'active' | 'paused' | 'ended') {
    const ad = await this.prisma.adCampaign.findFirst({
      where: { id: adId, organizationId: orgId },
      select: { id: true, status: true, paidViews: true, maxViews: true },
    });
    if (!ad) throw notFound('This ad was not found.');
    if (status === 'ended') {
      if (ad.status === 'rejected') throw badRequest('This ad was not approved.');
    } else {
      if (!['active', 'paused'].includes(ad.status)) {
        throw badRequest(
          ad.status === 'pending'
            ? 'This ad is waiting for review.'
            : 'This ad can no longer be changed.',
        );
      }
      if (status === 'active' && ad.paidViews >= ad.maxViews) {
        throw badRequest('This ad has used its whole budget.');
      }
    }
    const updated = await this.prisma.adCampaign.update({
      where: { id: ad.id },
      data: { status },
      select: this.AD_SELECT,
    });
    return this.adView(updated);
  }

  // --- Moderation ---------------------------------------------------------------

  async adminAds(status: string) {
    const ads = await this.prisma.adCampaign.findMany({
      where: {
        ...(status === 'all' ? {} : { status: status as never }),
        ...(status === 'removed' ? {} : { reel: { status: { not: 'removed' } } }),
      },
      orderBy: { createdAt: status === 'pending' ? 'asc' : 'desc' },
      take: 100,
      select: this.AD_SELECT,
    });
    return ads.map((a) => this.adView(a));
  }

  /** How many ads are in each state, for the admin tabs. */
  async adminAdCounts() {
    const rows = await this.prisma.adCampaign.groupBy({ by: ['status'], _count: { _all: true } });
    return Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
  }

  /**
   * Everything staff can do to a sponsored ad: approve, reject, pause, resume,
   * end, remove the reel, or change its reward and budget.
   */
  async adminAdAction(actorId: string, adId: string, input: AdminAdActionInput, meta: RequestMeta) {
    const ad = await this.prisma.adCampaign.findUnique({
      where: { id: adId },
      select: {
        id: true,
        status: true,
        paidViews: true,
        maxViews: true,
        rewardPoints: true,
        createdById: true,
        organizationId: true,
        reelId: true,
      },
    });
    if (!ad) throw notFound('This ad was not found.');
    const allowed: Record<AdminAdActionInput['action'], string[]> = {
      approve: ['pending', 'rejected'],
      reject: ['pending', 'active', 'paused'],
      pause: ['active'],
      resume: ['paused'],
      end: ['pending', 'active', 'paused'],
      remove: ['pending', 'active', 'paused', 'rejected', 'ended'],
      update: ['pending', 'active', 'paused', 'ended'],
    };
    if (!allowed[input.action].includes(ad.status)) {
      throw conflict(`An ad that is ${ad.status} cannot be changed that way.`);
    }
    const maxViews = input.maxViews ?? ad.maxViews;
    if (maxViews < ad.paidViews) throw badRequest(`It already paid ${ad.paidViews} views.`);
    const budgetLeft = maxViews > ad.paidViews;
    if ((input.action === 'resume' || input.action === 'approve') && !budgetLeft) {
      throw badRequest('This ad has used its whole budget. Raise the views first.');
    }
    const status =
      input.action === 'approve' || input.action === 'resume'
        ? 'active'
        : input.action === 'reject'
          ? 'rejected'
          : input.action === 'pause'
            ? 'paused'
            : input.action === 'end' || input.action === 'remove'
              ? 'ended'
              : // A finished ad with a bigger budget can run again.
                ad.status === 'ended' && input.maxViews && budgetLeft
                ? 'paused'
                : ad.status;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.action === 'remove') {
        await tx.reel.update({ where: { id: ad.reelId }, data: { status: 'removed' } });
      }
      const row = await tx.adCampaign.update({
        where: { id: ad.id },
        data: {
          status,
          ...(input.rewardPoints ? { rewardPoints: input.rewardPoints } : {}),
          ...(input.maxViews ? { maxViews: input.maxViews } : {}),
          ...(input.note !== undefined ? { reviewNote: input.note } : {}),
          ...(['approve', 'reject'].includes(input.action)
            ? { reviewedById: actorId, reviewedAt: new Date() }
            : {}),
        },
        select: this.AD_SELECT,
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_AD_ACTION,
          actorUserId: actorId,
          organizationId: ad.organizationId,
          targetType: 'ad_campaign',
          targetId: ad.id,
          metadata: {
            action: input.action,
            from: ad.status,
            to: status,
            note: input.note ?? null,
            ...(input.rewardPoints ? { rewardPoints: input.rewardPoints } : {}),
            ...(input.maxViews ? { maxViews: input.maxViews } : {}),
          },
        },
        meta,
        tx,
      );
      return row;
    });
    if (input.action !== 'update') {
      const titles: Record<string, string> = {
        approve: 'Your sponsored reel is live',
        reject: 'Your sponsored reel was not approved',
        pause: 'NearFeeds paused your sponsored reel',
        resume: 'Your sponsored reel is running again',
        end: 'NearFeeds ended your sponsored reel',
        remove: 'NearFeeds removed your sponsored reel',
      };
      await this.notifications.notify([ad.createdById], {
        type: N.AD_REVIEWED,
        title: titles[input.action]!,
        body: input.note ?? 'Open your ads to see the details.',
        link: `/employer/${ad.organizationId}/ads`,
      });
    }
    return this.adView(updated);
  }

  async decideAd(
    actorId: string,
    adId: string,
    input: z.output<typeof adminAdDecisionSchema>,
    meta: RequestMeta,
  ) {
    const ad = await this.prisma.adCampaign.findUnique({
      where: { id: adId },
      select: { id: true, status: true, createdById: true, organizationId: true },
    });
    if (!ad) throw notFound('This ad was not found.');
    if (ad.status !== 'pending') throw conflict('This ad was already reviewed.');
    const approved = input.decision === 'approve';
    const updated = await this.prisma.adCampaign.update({
      where: { id: ad.id },
      data: {
        status: approved ? 'active' : 'rejected',
        reviewNote: input.note ?? null,
        reviewedById: actorId,
        reviewedAt: new Date(),
      },
      select: this.AD_SELECT,
    });
    await this.audit.record(
      {
        action: approved ? AUDIT_ACTIONS.AD_APPROVED : AUDIT_ACTIONS.AD_REJECTED,
        actorUserId: actorId,
        organizationId: ad.organizationId,
        targetType: 'ad_campaign',
        targetId: ad.id,
        ...(input.note ? { metadata: { note: input.note } } : {}),
      },
      meta,
    );
    await this.notifications.notify([ad.createdById], {
      type: N.AD_REVIEWED,
      title: approved ? 'Your sponsored reel is live' : 'Your sponsored reel was not approved',
      body: input.note ?? (approved ? 'Members can now watch it on Earn.' : 'See the review note.'),
      link: `/employer/${ad.organizationId}/ads`,
    });
    return this.adView(updated);
  }

  async adminReports() {
    const reels = await this.prisma.reel.findMany({
      where: { reports: { some: { status: 'open' } } },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      select: {
        id: true,
        caption: true,
        status: true,
        createdAt: true,
        author: { select: { id: true, fullName: true } },
        reports: {
          where: { status: 'open' },
          orderBy: { createdAt: 'desc' },
          select: { id: true, reason: true, details: true, createdAt: true },
        },
      },
    });
    return reels.map((r) => ({
      id: r.id,
      caption: r.caption,
      status: r.status,
      createdAt: r.createdAt,
      author: { id: r.author.id, name: r.author.fullName },
      videoUrl: `/api/v1/earn/reels/${r.id}/video`,
      reports: r.reports,
    }));
  }

  async decideReel(
    actorId: string,
    reelId: string,
    input: z.output<typeof adminReelDecisionSchema>,
    meta: RequestMeta,
  ) {
    const reel = await this.prisma.reel.findUnique({
      where: { id: reelId },
      select: { id: true, status: true, organizationId: true },
    });
    if (!reel) throw notFound('This reel was not found.');
    const now = new Date();
    const status =
      input.decision === 'remove'
        ? 'removed'
        : input.decision === 'restore'
          ? 'published'
          : reel.status === 'hidden'
            ? 'published'
            : reel.status;
    await this.prisma.$transaction([
      this.prisma.reel.update({ where: { id: reel.id }, data: { status } }),
      this.prisma.reelReport.updateMany({
        where: { reelId: reel.id, status: 'open' },
        data: {
          status: input.decision === 'remove' ? 'actioned' : 'dismissed',
          reviewedById: actorId,
          reviewedAt: now,
        },
      }),
    ]);
    await this.audit.record(
      {
        action:
          input.decision === 'remove'
            ? AUDIT_ACTIONS.REEL_REMOVED
            : input.decision === 'restore'
              ? AUDIT_ACTIONS.REEL_RESTORED
              : AUDIT_ACTIONS.REEL_REPORTS_DISMISSED,
        actorUserId: actorId,
        ...(reel.organizationId ? { organizationId: reel.organizationId } : {}),
        targetType: 'reel',
        targetId: reel.id,
        ...(input.note ? { metadata: { note: input.note } } : {}),
      },
      meta,
    );
    return { id: reel.id, status };
  }

  async adjustPoints(
    actorId: string,
    userId: string,
    input: z.output<typeof adminPointsAdjustSchema>,
    meta: RequestMeta,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw notFound('This member was not found.');
    await this.prisma.pointsEntry.create({
      data: {
        userId,
        delta: input.delta,
        reason: 'admin_adjust',
        note: input.note,
        createdById: actorId,
      },
    });
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.POINTS_ADJUSTED,
        actorUserId: actorId,
        targetType: 'user',
        targetId: userId,
        metadata: { delta: input.delta, note: input.note },
      },
      meta,
    );
    return { balance: await this.balance(userId) };
  }
}

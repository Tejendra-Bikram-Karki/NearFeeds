import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  COMMENT_PAGE_SIZE,
  FEED_PAGE_SIZE,
  NOTIFICATION_TYPES,
  RATE_LIMITS,
  type ReactionType,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import type { FeedQuery, PostCreateInput } from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { conflict, forbidden, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import type { AuthUser } from '../identity/auth.types';
import { PRISMA } from '../infrastructure/database.module';
import { NotificationsService } from '../notifications/notifications.service';

const AUTHOR = {
  select: {
    id: true,
    fullName: true,
    avatarDocumentId: true,
    candidateProfile: { select: { headline: true } },
  },
} as const;

const POST_SELECT = {
  id: true,
  kind: true,
  body: true,
  status: true,
  reactionCount: true,
  commentCount: true,
  createdAt: true,
  author: AUTHOR,
  locality: { select: { id: true, name: true, district: true } },
} satisfies Prisma.PostSelect;

type PostRow = Prisma.PostGetPayload<{ select: typeof POST_SELECT }>;

/** Distances between named places are rounded to whole km (never more exact). */
const roundKm = (m: number | null) => (m === null ? null : Math.max(1, Math.round(m / 1000)));

/**
 * The nearby feed: short posts pinned to a named locality, with reactions and
 * comments. Nobody's exact location is stored or shown, only the area they chose.
 */
@Injectable()
export class FeedService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly rateLimits: RateLimitService,
  ) {}

  private requireActive(user: AuthUser) {
    if (user.status !== 'active') {
      throw forbidden('Confirm your email or phone number before posting.');
    }
  }

  private async shape(rows: PostRow[], viewerId: string, km: Map<string, number | null>) {
    const ids = rows.map((r) => r.id);
    const [mine, breakdown] = await Promise.all([
      this.prisma.postReaction.findMany({
        where: { postId: { in: ids }, userId: viewerId },
        select: { postId: true, type: true },
      }),
      this.prisma.postReaction.groupBy({
        by: ['postId', 'type'],
        where: { postId: { in: ids } },
        _count: { _all: true },
      }),
    ]);
    const myReaction = new Map(mine.map((r) => [r.postId, r.type]));
    const top = new Map<string, { type: ReactionType; count: number }[]>();
    for (const b of breakdown) {
      const list = top.get(b.postId) ?? [];
      list.push({ type: b.type, count: b._count._all });
      top.set(b.postId, list);
    }
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      body: r.body,
      createdAt: r.createdAt,
      author: {
        id: r.author.id,
        name: r.author.fullName,
        headline: r.author.candidateProfile?.headline ?? null,
        avatarId: r.author.avatarDocumentId,
      },
      area: { id: r.locality.id, name: r.locality.name, district: r.locality.district },
      distanceKm: km.get(r.id) ?? null,
      reactionCount: r.reactionCount,
      commentCount: r.commentCount,
      reactions: (top.get(r.id) ?? []).sort((a, b) => b.count - a.count).slice(0, 3),
      myReaction: myReaction.get(r.id) ?? null,
      mine: r.author.id === viewerId,
    }));
  }

  async create(user: AuthUser, input: PostCreateInput) {
    this.requireActive(user);
    await this.rateLimits.consume('post', user.id, RATE_LIMITS.POST_PER_USER);
    const locality = await this.prisma.locality.findUnique({ where: { id: input.localityId } });
    if (!locality) throw notFound('Choose an area from the list.');
    const post = await this.prisma.post.create({
      data: {
        authorUserId: user.id,
        kind: input.kind,
        body: input.body,
        localityId: input.localityId,
      },
      select: POST_SELECT,
    });
    return (await this.shape([post], user.id, new Map()))[0]!;
  }

  /** Newest first, optionally within a radius of a point and of one kind. */
  async list(viewerId: string, q: FeedQuery) {
    const origin =
      q.lat !== undefined && q.lng !== undefined
        ? Prisma.sql`ST_SetSRID(ST_MakePoint(${q.lng}, ${q.lat}), 4326)::geography`
        : null;
    const where = [Prisma.sql`p.status = 'published'`];
    if (q.kind) where.push(Prisma.sql`p.kind = ${q.kind}::social."PostKind"`);
    if (q.authorId) where.push(Prisma.sql`p.author_user_id = ${q.authorId}::uuid`);
    if (q.before) where.push(Prisma.sql`p.id < ${q.before}::uuid`);
    if (origin && q.radiusKm) {
      where.push(Prisma.sql`ST_DWithin(l.point, ${origin}, ${q.radiusKm * 1000})`);
    }
    const hits = await this.prisma.$queryRaw<{ id: string; meters: number | null }[]>`
      SELECT p.id::text AS id,
             ${origin ? Prisma.sql`ST_Distance(l.point, ${origin})` : Prisma.sql`NULL::float8`} AS meters
      FROM social.posts p
      JOIN geo.localities l ON l.id = p.locality_id
      JOIN identity.users u ON u.id = p.author_user_id AND u.status <> 'disabled'
      WHERE ${Prisma.join(where, ' AND ')}
      ORDER BY p.id DESC
      LIMIT ${FEED_PAGE_SIZE + 1}`;
    const page = hits.slice(0, FEED_PAGE_SIZE);
    const rows = await this.prisma.post.findMany({
      where: { id: { in: page.map((h) => h.id) } },
      select: POST_SELECT,
      orderBy: { id: 'desc' },
    });
    const km = new Map(
      page.map((h) => [h.id, roundKm(h.meters === null ? null : Number(h.meters))]),
    );
    return {
      data: await this.shape(rows, viewerId, km),
      meta: { nextCursor: hits.length > FEED_PAGE_SIZE ? page.at(-1)!.id : null },
    };
  }

  private async visiblePost(postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, status: 'published', author: { status: { not: 'disabled' } } },
      select: POST_SELECT,
    });
    if (!post) throw notFound('This post is no longer available.');
    return post;
  }

  async get(viewerId: string, postId: string) {
    const post = await this.visiblePost(postId);
    return (await this.shape([post], viewerId, new Map()))[0]!;
  }

  async remove(user: AuthUser, postId: string, meta: RequestMeta) {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!post) throw notFound('This post is no longer available.');
    if (post.authorUserId !== user.id) throw forbidden('Only the author can delete this post.');
    await this.prisma.$transaction(async (tx) => {
      await tx.post.delete({ where: { id: postId } });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.POST_DELETED,
          actorUserId: user.id,
          targetType: 'post',
          targetId: postId,
        },
        meta,
        tx,
      );
    });
  }

  /** Sets, changes or (with null) clears my reaction. Returns the post's new totals. */
  async react(user: AuthUser, postId: string, type: ReactionType | null) {
    this.requireActive(user);
    await this.visiblePost(postId);
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.postReaction.findUnique({
        where: { postId_userId: { postId, userId: user.id } },
      });
      if (type === null) {
        if (!existing) return;
        await tx.postReaction.delete({ where: { postId_userId: { postId, userId: user.id } } });
        await tx.post.update({ where: { id: postId }, data: { reactionCount: { decrement: 1 } } });
        return;
      }
      if (existing) {
        if (existing.type !== type) {
          await tx.postReaction.update({
            where: { postId_userId: { postId, userId: user.id } },
            data: { type },
          });
        }
        return;
      }
      await tx.postReaction.create({ data: { postId, userId: user.id, type } });
      await tx.post.update({ where: { id: postId }, data: { reactionCount: { increment: 1 } } });
    });
    return this.get(user.id, postId);
  }

  async comments(viewerId: string, postId: string, after?: string) {
    const post = await this.visiblePost(postId);
    const rows = await this.prisma.postComment.findMany({
      where: {
        postId,
        author: { status: { not: 'disabled' } },
        ...(after ? { id: { gt: after } } : {}),
      },
      orderBy: { id: 'asc' },
      take: COMMENT_PAGE_SIZE + 1,
      select: { id: true, body: true, createdAt: true, author: AUTHOR },
    });
    const page = rows.slice(0, COMMENT_PAGE_SIZE);
    return {
      data: page.map((c) => ({
        id: c.id,
        body: c.body,
        createdAt: c.createdAt,
        author: {
          id: c.author.id,
          name: c.author.fullName,
          headline: c.author.candidateProfile?.headline ?? null,
          avatarId: c.author.avatarDocumentId,
        },
        canDelete: c.author.id === viewerId || post.author.id === viewerId,
      })),
      meta: { nextCursor: rows.length > COMMENT_PAGE_SIZE ? page.at(-1)!.id : null },
    };
  }

  async addComment(user: AuthUser, postId: string, body: string) {
    this.requireActive(user);
    await this.rateLimits.consume('comment', user.id, RATE_LIMITS.COMMENT_PER_USER);
    const post = await this.visiblePost(postId);
    const comment = await this.prisma.$transaction(async (tx) => {
      const c = await tx.postComment.create({
        data: { postId, authorUserId: user.id, body },
        select: { id: true, body: true, createdAt: true, author: AUTHOR },
      });
      await tx.post.update({ where: { id: postId }, data: { commentCount: { increment: 1 } } });
      if (post.author.id !== user.id) {
        await this.notifications.notify(
          [post.author.id],
          {
            type: NOTIFICATION_TYPES.POST_COMMENT,
            title: `${user.fullName} commented on your post`,
            body: body.length > 140 ? `${body.slice(0, 139)}…` : body,
            link: `/feed/${postId}`,
          },
          tx,
        );
      }
      return c;
    });
    return {
      id: comment.id,
      body: comment.body,
      createdAt: comment.createdAt,
      author: {
        id: comment.author.id,
        name: comment.author.fullName,
        headline: comment.author.candidateProfile?.headline ?? null,
        avatarId: comment.author.avatarDocumentId,
      },
      canDelete: true,
    };
  }

  /** The comment's author or the post's author can delete a comment. */
  async removeComment(user: AuthUser, postId: string, commentId: string, meta: RequestMeta) {
    const comment = await this.prisma.postComment.findFirst({
      where: { id: commentId, postId },
      include: { post: { select: { authorUserId: true } } },
    });
    if (!comment) throw notFound('This comment is no longer available.');
    if (comment.authorUserId !== user.id && comment.post.authorUserId !== user.id) {
      throw forbidden('You can delete your own comments, or any comment on your post.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.postComment.delete({ where: { id: commentId } });
      await tx.post.update({ where: { id: postId }, data: { commentCount: { decrement: 1 } } });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.COMMENT_DELETED,
          actorUserId: user.id,
          targetType: 'post_comment',
          targetId: commentId,
          metadata: { postId, byPostAuthor: comment.authorUserId !== user.id },
        },
        meta,
        tx,
      );
    });
  }

  async report(user: AuthUser, postId: string, reason: string, meta: RequestMeta) {
    const post = await this.visiblePost(postId);
    if (post.author.id === user.id) throw conflict('You cannot report your own post.');
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.postReport.findUnique({
        where: { postId_reporterUserId: { postId, reporterUserId: user.id } },
      });
      if (existing) return;
      await tx.postReport.create({ data: { postId, reporterUserId: user.id, reason } });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.POST_REPORTED,
          actorUserId: user.id,
          targetType: 'post',
          targetId: postId,
          metadata: { reason },
        },
        meta,
        tx,
      );
    });
  }
}

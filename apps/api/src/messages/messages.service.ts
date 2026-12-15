import { Inject, Injectable } from '@nestjs/common';
import {
  CONVERSATION_PAGE_SIZE,
  MESSAGE_PAGE_SIZE,
  NOTIFICATION_TYPES,
  RATE_LIMITS,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import { badRequest, forbidden, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { AuthUser } from '../identity/auth.types';
import { PRISMA } from '../infrastructure/database.module';
import { NotificationsService } from '../notifications/notifications.service';

export const pairKey = (a: string, b: string) => [a, b].sort().join(':');

const PERSON = {
  id: true,
  fullName: true,
  avatarDocumentId: true,
  status: true,
  candidateProfile: { select: { headline: true } },
} as const;

type PersonRow = {
  id: string;
  fullName: string;
  avatarDocumentId: string | null;
  status: string;
  candidateProfile: { headline: string | null } | null;
};
const person = (u: PersonRow) => ({
  id: u.id,
  name: u.fullName,
  headline: u.candidateProfile?.headline ?? null,
  avatarId: u.avatarDocumentId,
  active: u.status === 'active',
});

/**
 * One-to-one messages. The first message from someone you have never written to
 * lands in Requests until you reply. Blocking stops messages both ways.
 */
@Injectable()
export class MessagesService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notifications: NotificationsService,
    private readonly rateLimits: RateLimitService,
  ) {}

  private requireActive(user: AuthUser) {
    if (user.status !== 'active') {
      throw forbidden('Confirm your email or phone number before sending messages.');
    }
  }

  private async blockBetween(a: string, b: string) {
    const blocks = await this.prisma.userBlock.findMany({
      where: {
        OR: [
          { blockerUserId: a, blockedUserId: b },
          { blockerUserId: b, blockedUserId: a },
        ],
      },
      select: { blockerUserId: true },
    });
    return {
      byMe: blocks.some((x) => x.blockerUserId === a),
      byThem: blocks.some((x) => x.blockerUserId === b),
    };
  }

  /** Who I am about to message, and whether we already talk. */
  async with(user: AuthUser, otherId: string) {
    if (otherId === user.id) throw badRequest('You cannot message yourself.');
    const other = await this.prisma.user.findUnique({ where: { id: otherId }, select: PERSON });
    if (!other) throw notFound('This person was not found.');
    const [conv, blocks] = await Promise.all([
      this.prisma.conversation.findUnique({
        where: { pairKey: pairKey(user.id, otherId) },
        select: { id: true },
      }),
      this.blockBetween(user.id, otherId),
    ]);
    return {
      conversationId: conv?.id ?? null,
      person: person(other),
      canMessage: other.status === 'active' && !blocks.byMe && !blocks.byThem,
      blockedByMe: blocks.byMe,
    };
  }

  async start(user: AuthUser, otherId: string, body: string) {
    this.requireActive(user);
    const target = await this.with(user, otherId);
    if (!target.person.active) throw forbidden('This person cannot receive messages.');
    if (!target.canMessage) throw forbidden('You cannot message this person.');
    let conversationId = target.conversationId;
    if (!conversationId) {
      await this.rateLimits.consume('conversation', user.id, RATE_LIMITS.CONVERSATION_PER_USER);
      try {
        const created = await this.prisma.conversation.create({
          data: {
            pairKey: pairKey(user.id, otherId),
            members: { create: [{ userId: user.id }, { userId: otherId }] },
          },
          select: { id: true },
        });
        conversationId = created.id;
      } catch (e) {
        // Both people started at the same moment: use the one that won.
        if ((e as { code?: string } | null)?.code !== 'P2002') throw e;
        conversationId = (
          await this.prisma.conversation.findUniqueOrThrow({
            where: { pairKey: pairKey(user.id, otherId) },
          })
        ).id;
      }
    }
    const message = await this.send(user, conversationId, body);
    return { conversationId, message };
  }

  private async membership(userId: string, conversationId: string) {
    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId },
      select: {
        userId: true,
        lastReadAt: true,
        lastSentAt: true,
        user: { select: PERSON },
      },
    });
    const me = members.find((m) => m.userId === userId);
    const other = members.find((m) => m.userId !== userId);
    if (!me || !other) throw notFound('This conversation was not found.');
    return { me, other };
  }

  async send(user: AuthUser, conversationId: string, body: string) {
    this.requireActive(user);
    const { me, other } = await this.membership(user.id, conversationId);
    const blocks = await this.blockBetween(user.id, other.userId);
    if (blocks.byMe) throw forbidden('Unblock this person to send a message.');
    if (blocks.byThem || other.user.status !== 'active') {
      throw forbidden('This person cannot receive messages.');
    }
    await this.rateLimits.consume('message', user.id, RATE_LIMITS.MESSAGE_PER_USER);
    const firstEver = me.lastSentAt === null && other.lastSentAt === null;
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const m = await tx.message.create({
        data: { conversationId, senderUserId: user.id, body },
        select: { id: true, body: true, createdAt: true },
      });
      await tx.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: now },
      });
      await tx.conversationMember.update({
        where: { conversationId_userId: { conversationId, userId: user.id } },
        data: { lastSentAt: now, lastReadAt: now },
      });
      if (firstEver) {
        await this.notifications.notify(
          [other.userId],
          {
            type: NOTIFICATION_TYPES.MESSAGE_REQUEST,
            title: `${user.fullName} sent you a message`,
            body: body.length > 140 ? `${body.slice(0, 139)}…` : body,
            link: `/messages/${conversationId}`,
          },
          tx,
        );
      }
      return { ...m, mine: true };
    });
  }

  /** My conversations, newest activity first. Requests: they wrote and I have not replied. */
  async list(userId: string, box: 'inbox' | 'requests') {
    const boxSql =
      box === 'requests'
        ? Prisma.sql`me.last_sent_at IS NULL AND o.last_sent_at IS NOT NULL`
        : Prisma.sql`me.last_sent_at IS NOT NULL`;
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        other_id: string;
        last_message_at: Date;
        unread: bigint;
        other_read_at: Date | null;
      }[]
    >`
      SELECT c.id::text AS id, o.user_id::text AS other_id, c.last_message_at,
             o.last_read_at AS other_read_at,
             (SELECT count(*) FROM social.messages m
               WHERE m.conversation_id = c.id AND m.sender_user_id = o.user_id
                 AND m.created_at > coalesce(me.last_read_at, '-infinity'::timestamptz)) AS unread
      FROM social.conversation_members me
      JOIN social.conversations c ON c.id = me.conversation_id
      JOIN social.conversation_members o ON o.conversation_id = c.id AND o.user_id <> me.user_id
      WHERE me.user_id = ${userId}::uuid AND ${boxSql}
        AND NOT EXISTS (SELECT 1 FROM social.user_blocks b
                        WHERE b.blocker_user_id = me.user_id AND b.blocked_user_id = o.user_id)
      ORDER BY c.last_message_at DESC
      LIMIT ${CONVERSATION_PAGE_SIZE}`;
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [people, last] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: rows.map((r) => r.other_id) } },
        select: PERSON,
      }),
      this.prisma.$queryRaw<{ conversation_id: string; body: string; sender_user_id: string }[]>`
        SELECT DISTINCT ON (conversation_id) conversation_id::text, body, sender_user_id::text
        FROM social.messages WHERE conversation_id = ANY(${ids}::uuid[])
        ORDER BY conversation_id, id DESC`,
    ]);
    const byId = new Map(people.map((p) => [p.id, p]));
    const lastBy = new Map(last.map((l) => [l.conversation_id, l]));
    return rows.map((r) => {
      const l = lastBy.get(r.id);
      return {
        id: r.id,
        person: person(byId.get(r.other_id)!),
        lastMessage: l ? { body: l.body.slice(0, 160), mine: l.sender_user_id === userId } : null,
        lastMessageAt: r.last_message_at,
        unread: Number(r.unread),
      };
    });
  }

  /** Conversations with something new from the other person (inbox and requests). */
  async unreadCount(userId: string) {
    const [row] = await this.prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n
      FROM social.conversation_members me
      JOIN social.conversation_members o ON o.conversation_id = me.conversation_id AND o.user_id <> me.user_id
      WHERE me.user_id = ${userId}::uuid
        AND o.last_sent_at > coalesce(me.last_read_at, '-infinity'::timestamptz)
        AND NOT EXISTS (SELECT 1 FROM social.user_blocks b
                        WHERE b.blocker_user_id = me.user_id AND b.blocked_user_id = o.user_id)`;
    return Number(row?.n ?? 0);
  }

  /** A page of messages. Reading the latest marks the conversation read. */
  async messages(userId: string, conversationId: string, q: { after?: string; before?: string }) {
    const { me, other } = await this.membership(userId, conversationId);
    let rows: { id: string; body: string; createdAt: Date; senderUserId: string }[];
    const select = { id: true, body: true, createdAt: true, senderUserId: true } as const;
    if (q.after) {
      rows = await this.prisma.message.findMany({
        where: { conversationId, id: { gt: q.after } },
        orderBy: { id: 'asc' },
        take: MESSAGE_PAGE_SIZE,
        select,
      });
    } else {
      rows = (
        await this.prisma.message.findMany({
          where: { conversationId, ...(q.before ? { id: { lt: q.before } } : {}) },
          orderBy: { id: 'desc' },
          take: MESSAGE_PAGE_SIZE + 1,
          select,
        })
      ).reverse();
    }
    const hasOlder = !q.after && rows.length > MESSAGE_PAGE_SIZE;
    if (hasOlder) rows = rows.slice(1);
    if (!q.before) {
      await this.prisma.conversationMember.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: { lastReadAt: new Date() },
      });
    }
    const blocks = await this.blockBetween(userId, other.userId);
    return {
      data: rows.map((m) => ({
        id: m.id,
        body: m.body,
        createdAt: m.createdAt,
        mine: m.senderUserId === userId,
      })),
      meta: {
        person: person(other.user),
        otherReadAt: other.lastReadAt,
        isRequest: me.lastSentAt === null && other.lastSentAt !== null,
        blockedByMe: blocks.byMe,
        canSend: !blocks.byMe && !blocks.byThem && other.user.status === 'active',
        hasOlder,
      },
    };
  }

  async block(userId: string, otherId: string) {
    if (otherId === userId) throw badRequest('You cannot block yourself.');
    const other = await this.prisma.user.findUnique({
      where: { id: otherId },
      select: { id: true },
    });
    if (!other) throw notFound('This person was not found.');
    await this.prisma.userBlock.upsert({
      where: { blockerUserId_blockedUserId: { blockerUserId: userId, blockedUserId: otherId } },
      create: { blockerUserId: userId, blockedUserId: otherId },
      update: {},
    });
  }

  async unblock(userId: string, otherId: string) {
    await this.prisma.userBlock.deleteMany({
      where: { blockerUserId: userId, blockedUserId: otherId },
    });
  }
}

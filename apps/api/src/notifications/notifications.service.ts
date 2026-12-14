import { Inject, Injectable } from '@nestjs/common';
import type { NotificationType, OrganizationPermission } from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import { PRISMA } from '../infrastructure/database.module';

type Db = Pick<PrismaClient, 'notification' | 'organizationMember'> | Prisma.TransactionClient;

export interface NewNotification {
  type: NotificationType;
  title: string;
  body: string;
  /** A path in the web app. */
  link?: string | null;
  /** Also send it by email (the worker delivers it). */
  email?: boolean;
}

/**
 * In-app notifications, which double as the email outbox. Callers pass their transaction
 * so a notification commits together with the change it describes.
 */
@Injectable()
export class NotificationsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async notify(userIds: string[], n: NewNotification, db: Db = this.prisma): Promise<void> {
    const unique = [...new Set(userIds)];
    if (!unique.length) return;
    await db.notification.createMany({
      data: unique.map((userId) => ({
        userId,
        type: n.type,
        title: n.title.slice(0, 200),
        body: n.body.slice(0, 1000),
        link: n.link ?? null,
        emailStatus: n.email ? ('pending' as const) : ('skipped' as const),
      })),
    });
  }

  /** User IDs of active members of an organization holding a permission. */
  async membersWith(
    organizationId: string,
    permission: OrganizationPermission,
    db: Db = this.prisma,
  ): Promise<string[]> {
    const members = await db.organizationMember.findMany({
      where: {
        organizationId,
        status: 'active',
        roles: { some: { role: { permissions: { some: { permissionKey: permission } } } } },
      },
      select: { userId: true },
    });
    return members.map((m) => m.userId);
  }

  /** The user ID behind an organization member, if they are still active. */
  async memberUser(memberId: string | null, db: Db = this.prisma): Promise<string | null> {
    if (!memberId) return null;
    const m = await db.organizationMember.findFirst({
      where: { id: memberId, status: 'active' },
      select: { userId: true },
    });
    return m?.userId ?? null;
  }

  async list(userId: string, limit: number, cursor?: string) {
    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          link: true,
          readAt: true,
          createdAt: true,
        },
        orderBy: { id: 'desc' },
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
      this.unreadCount(userId),
    ]);
    const page = rows.slice(0, limit);
    return {
      data: page,
      meta: {
        nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
        unread,
      },
    };
  }

  unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }

  /** Marks the given notifications (or all) as read. Returns how many are still unread. */
  async markRead(userId: string, ids?: string[]): Promise<number> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null, ...(ids?.length ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
    return this.unreadCount(userId);
  }
}

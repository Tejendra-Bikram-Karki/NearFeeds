import { Inject, Injectable } from '@nestjs/common';
import {
  ageOn,
  AUDIT_ACTIONS,
  NOTIFICATION_TYPES as N,
  SECTOR_SLUGS,
  WALK_RULES as W,
  walkDistanceLabel,
  PLATFORM_SETTINGS,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import type {
  adminWalkDecisionSchema,
  walkNearbySchema,
  walkProfileSchema,
  walkReportSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import type { AuthUser } from '../identity/auth.types';
import { PRISMA } from '../infrastructure/database.module';
import { pairKey } from '../messages/messages.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../platform/settings.service';

type ProfileInput = z.output<typeof walkProfileSchema>;
type NearbyQuery = z.output<typeof walkNearbySchema>;
type ReportInput = z.output<typeof walkReportSchema>;
type Decision = z.output<typeof adminWalkDecisionSchema>;

/** Invites a walker may send a day; generous for real use, a wall for spam. */
const INVITES_PER_DAY = [20, 24 * 60 * 60] as const;
const REPORTS_PER_DAY = [10, 24 * 60 * 60] as const;

/** "Asha Gurung" -> "Asha". Walkers see first names only. */
const firstName = (full: string) => full.trim().split(/\s+/)[0] ?? 'Walker';

/** Age shown as a band, never a birth date: "18-24", "25-34"... */
export function ageBand(age: number): string {
  if (age < 25) return '18-24';
  if (age < 35) return '25-34';
  if (age < 45) return '35-44';
  if (age < 55) return '45-54';
  if (age < 65) return '55-64';
  return '65+';
}

/** A point snapped to the walk grid (~1 km), as SQL. */
const snapped = (lat: number, lng: number) => Prisma.sql`
  ST_Transform(
    ST_SnapToGrid(ST_Transform(ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326), 3857), ${W.areaGridM}::float8),
    4326)::geography`;

interface NearbyRow {
  id: string;
  user_id: string;
  full_name: string;
  birth_date: Date;
  bio: string | null;
  paces: string[];
  times: string[];
  purposes: string[];
  area_label: string;
  m: number;
}

/**
 * Walk Together. Adults opt in with an approximate area; others nearby can
 * send an invite; chat opens only when the invite is accepted. Walkers are
 * known by an opaque walker id and a first name until then. Blocking hides
 * people from each other; reports reach platform moderators, and several
 * reports pause a walker automatically until someone looks.
 */
@Injectable()
export class WalkService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notifications: NotificationsService,
    private readonly rateLimits: RateLimitService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** Walk Together answers 404 everywhere until an admin opens the sector. */
  async requireOpen(): Promise<void> {
    const open = await this.prisma.sector.count({
      where: { slug: SECTOR_SLUGS.WALK, isActive: true },
    });
    if (!open) throw notFound('Walk Together is not open yet.');
  }

  private requireVerified(user: AuthUser) {
    if (user.status !== 'active') {
      throw forbidden('Confirm your email or phone number before joining Walk Together.');
    }
  }

  private async mine(userId: string) {
    const p = await this.prisma.walkProfile.findUnique({ where: { userId } });
    if (!p) throw notFound('Join Walk Together first.');
    return p;
  }

  private async walker(walkerId: string) {
    const p = await this.prisma.walkProfile.findUnique({
      where: { id: walkerId },
      select: {
        id: true,
        userId: true,
        status: true,
        user: { select: { fullName: true, status: true } },
      },
    });
    if (!p) throw notFound('This walker is no longer here.');
    return p;
  }

  private async blocked(a: string, b: string): Promise<boolean> {
    const n = await this.prisma.userBlock.count({
      where: {
        OR: [
          { blockerUserId: a, blockedUserId: b },
          { blockerUserId: b, blockedUserId: a },
        ],
      },
    });
    return n > 0;
  }

  // --- My walk profile ---------------------------------------------------------

  async me(userId: string) {
    const p = await this.prisma.walkProfile.findUnique({ where: { userId } });
    if (!p) return null;
    return {
      id: p.id,
      bio: p.bio,
      paces: p.paces,
      times: p.times,
      purposes: p.purposes,
      areaLabel: p.areaLabel,
      countryCode: p.countryCode,
      status: p.status,
      statusReason: p.statusReason,
      birthDate: p.birthDate.toISOString().slice(0, 10),
      ageBand: ageBand(ageOn(p.birthDate)),
    };
  }

  async save(user: AuthUser, input: ProfileInput) {
    this.requireVerified(user);
    const { lat, lng, label, countryCode } = input.area;
    // Written with SQL: Prisma cannot write geography columns. The exact
    // point is never stored, only its ~1 km grid cell.
    await this.prisma.$executeRaw`
      INSERT INTO social.walk_profiles
        (user_id, birth_date, bio, paces, times, purposes, area_point, area_label, country_code, safety_ack_at)
      VALUES (${user.id}::uuid, ${input.birthDate}::date, ${input.bio ?? null},
              ${input.paces}::text[], ${input.times}::text[], ${input.purposes}::text[],
              ${snapped(lat, lng)}, ${label}, ${countryCode ?? null}, now())
      ON CONFLICT (user_id) DO UPDATE SET
        birth_date = EXCLUDED.birth_date, bio = EXCLUDED.bio, paces = EXCLUDED.paces,
        times = EXCLUDED.times, purposes = EXCLUDED.purposes, area_point = EXCLUDED.area_point,
        area_label = EXCLUDED.area_label, country_code = EXCLUDED.country_code,
        safety_ack_at = EXCLUDED.safety_ack_at, updated_at = now()`;
    return this.me(user.id);
  }

  async setStatus(userId: string, status: 'active' | 'paused') {
    const p = await this.mine(userId);
    if (p.status === 'suspended') {
      throw forbidden(
        'Your walk profile is suspended. Contact support if you think this is wrong.',
      );
    }
    await this.prisma.walkProfile.update({ where: { userId }, data: { status } });
    return this.me(userId);
  }

  /** Leaves Walk Together: the profile goes and open invites are withdrawn. */
  async leave(userId: string) {
    const p = await this.mine(userId);
    if (p.status === 'suspended') {
      // Kept so a suspended walker cannot rejoin under a fresh profile.
      throw forbidden('A suspended walk profile cannot be removed while it is under review.');
    }
    await this.prisma.$transaction([
      this.prisma.walkInvite.updateMany({
        where: { status: 'pending', OR: [{ fromUserId: userId }, { toUserId: userId }] },
        data: { status: 'cancelled', respondedAt: new Date() },
      }),
      this.prisma.walkProfile.delete({ where: { userId } }),
    ]);
  }

  // --- Finding walkers ---------------------------------------------------------

  async nearby(userId: string, q: NearbyQuery) {
    const me = await this.mine(userId);
    if (me.status !== 'active') {
      return {
        data: [],
        meta: { status: me.status, radiusKm: q.radiusKm, areaLabel: me.areaLabel },
      };
    }
    const filters: Prisma.Sql[] = [];
    if (q.pace) filters.push(Prisma.sql`${q.pace} = ANY (w.paces)`);
    if (q.time) filters.push(Prisma.sql`${q.time} = ANY (w.times)`);
    if (q.purpose) filters.push(Prisma.sql`${q.purpose} = ANY (w.purposes)`);
    const extra = filters.length ? Prisma.sql`AND ${Prisma.join(filters, ' AND ')}` : Prisma.empty;
    const rows = await this.prisma.$queryRaw<NearbyRow[]>`
      SELECT w.id::text, w.user_id::text, u.full_name, w.birth_date, w.bio, w.paces, w.times,
             w.purposes, w.area_label, ST_Distance(w.area_point, mine.area_point) AS m
      FROM social.walk_profiles w
      JOIN identity.users u ON u.id = w.user_id
      JOIN social.walk_profiles mine ON mine.user_id = ${userId}::uuid
      WHERE w.user_id <> ${userId}::uuid
        AND w.status = 'active' AND u.status = 'active'
        AND ST_DWithin(w.area_point, mine.area_point, ${q.radiusKm * 1000})
        AND NOT EXISTS (
          SELECT 1 FROM social.user_blocks b
          WHERE (b.blocker_user_id = ${userId}::uuid AND b.blocked_user_id = w.user_id)
             OR (b.blocker_user_id = w.user_id AND b.blocked_user_id = ${userId}::uuid))
        AND NOT EXISTS (
          SELECT 1 FROM social.walk_reports r
          WHERE r.reporter_user_id = ${userId}::uuid AND r.reported_user_id = w.user_id)
        ${extra}
      ORDER BY ${q.sort === 'nearest' ? Prisma.sql`m, w.updated_at DESC` : Prisma.sql`w.updated_at DESC, m`}
      LIMIT ${W.pageSize}`;
    const ids = rows.map((r) => r.user_id);
    const invites = ids.length
      ? await this.prisma.walkInvite.findMany({
          where: {
            status: { in: ['pending', 'accepted'] },
            OR: [
              { fromUserId: userId, toUserId: { in: ids } },
              { toUserId: userId, fromUserId: { in: ids } },
            ],
          },
          select: { id: true, fromUserId: true, toUserId: true, status: true },
        })
      : [];
    const data = rows.map((r) => {
      const inv = invites.find((i) => i.fromUserId === r.user_id || i.toUserId === r.user_id);
      const state = !inv
        ? 'none'
        : inv.status === 'accepted'
          ? 'connected'
          : inv.fromUserId === userId
            ? 'invited'
            : 'invited_you';
      return {
        walkerId: r.id,
        firstName: firstName(r.full_name),
        ageBand: ageBand(ageOn(r.birth_date)),
        bio: r.bio,
        paces: r.paces,
        times: r.times,
        purposes: r.purposes,
        areaLabel: r.area_label,
        distance: walkDistanceLabel(Number(r.m) / 1000),
        invite: { state, id: inv?.id ?? null },
      };
    });
    return { data, meta: { status: me.status, radiusKm: q.radiusKm, areaLabel: me.areaLabel } };
  }

  // --- Invites -----------------------------------------------------------------

  async invite(user: AuthUser, walkerId: string, message: string | undefined) {
    this.requireVerified(user);
    const me = await this.mine(user.id);
    if (me.status !== 'active') throw forbidden('Turn your walk profile back on to send invites.');
    const target = await this.walker(walkerId);
    if (target.userId === user.id) throw badRequest('You cannot invite yourself.');
    if (target.status !== 'active' || target.user.status !== 'active') {
      throw forbidden('This walker is not taking invites right now.');
    }
    if (await this.blocked(user.id, target.userId))
      throw forbidden('You cannot invite this walker.');
    const existing = await this.prisma.walkInvite.findFirst({
      where: {
        status: { in: ['pending', 'accepted'] },
        OR: [
          { fromUserId: user.id, toUserId: target.userId },
          { fromUserId: target.userId, toUserId: user.id },
        ],
      },
    });
    if (existing?.status === 'accepted')
      throw conflict('You are already connected. Say hi in Messages.');
    if (existing && existing.fromUserId === user.id)
      throw conflict('You already invited this walker.');
    if (existing) {
      // They invited me first: saying yes back is mutual consent, so connect now.
      return this.respond(user, existing.id, 'accept');
    }
    await this.rateLimits.consume('walk-invite', user.id, INVITES_PER_DAY);
    let invite: { id: string };
    try {
      invite = await this.prisma.walkInvite.create({
        data: { fromUserId: user.id, toUserId: target.userId, message: message ?? null },
        select: { id: true },
      });
    } catch (e) {
      if ((e as { code?: string } | null)?.code === 'P2002') {
        throw conflict('You already invited this walker.');
      }
      throw e;
    }
    await this.notifications.notify([target.userId], {
      type: N.WALK_INVITE,
      title: `${firstName(user.fullName)} would like to walk with you`,
      body: message ?? 'Open Walk Together to accept or decline. Chat opens only if you say yes.',
      link: '/walk?tab=invites',
    });
    return { id: invite.id, state: 'invited' as const };
  }

  async invites(userId: string) {
    await this.mine(userId);
    const ttlDays = await this.settings.bounded(
      PLATFORM_SETTINGS.WALK_INVITE_TTL_DAYS,
      W.inviteTtlDays,
    );
    const expiry = new Date(Date.now() - ttlDays * 86_400_000);
    // Old invites lapse quietly rather than piling up.
    await this.prisma.walkInvite.updateMany({
      where: {
        status: 'pending',
        createdAt: { lt: expiry },
        OR: [{ fromUserId: userId }, { toUserId: userId }],
      },
      data: { status: 'cancelled', respondedAt: new Date() },
    });
    const rows = await this.prisma.walkInvite.findMany({
      where: {
        status: { in: ['pending', 'accepted'] },
        OR: [{ fromUserId: userId }, { toUserId: userId }],
      },
      select: {
        id: true,
        fromUserId: true,
        toUserId: true,
        message: true,
        status: true,
        createdAt: true,
        respondedAt: true,
        from: {
          select: {
            fullName: true,
            walkProfile: { select: { id: true, areaLabel: true, birthDate: true } },
          },
        },
        to: {
          select: {
            fullName: true,
            walkProfile: { select: { id: true, areaLabel: true, birthDate: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const blocks = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerUserId: userId }, { blockedUserId: userId }] },
      select: { blockerUserId: true, blockedUserId: true },
    });
    const hidden = new Set(
      blocks.map((b) => (b.blockerUserId === userId ? b.blockedUserId : b.blockerUserId)),
    );
    const shaped = rows
      .filter((r) => !hidden.has(r.fromUserId === userId ? r.toUserId : r.fromUserId))
      .map((r) => {
        const incoming = r.toUserId === userId;
        const other = incoming ? r.from : r.to;
        const otherId = incoming ? r.fromUserId : r.toUserId;
        return {
          id: r.id,
          direction: incoming ? ('incoming' as const) : ('outgoing' as const),
          status: r.status,
          message: r.message,
          createdAt: r.createdAt,
          respondedAt: r.respondedAt,
          otherUserId: otherId,
          walker: {
            walkerId: other.walkProfile?.id ?? null,
            firstName: firstName(other.fullName),
            ageBand: other.walkProfile ? ageBand(ageOn(other.walkProfile.birthDate)) : null,
            areaLabel: other.walkProfile?.areaLabel ?? null,
          },
        };
      });
    const connected = shaped.filter((i) => i.status === 'accepted');
    const convs = connected.length
      ? await this.prisma.conversation.findMany({
          where: { pairKey: { in: connected.map((c) => pairKey(userId, c.otherUserId)) } },
          select: { id: true, pairKey: true },
        })
      : [];
    const strip = <T extends { otherUserId: string }>({ otherUserId: _o, ...rest }: T) => rest;
    return {
      incoming: shaped
        .filter((i) => i.status === 'pending' && i.direction === 'incoming')
        .map(strip),
      outgoing: shaped
        .filter((i) => i.status === 'pending' && i.direction === 'outgoing')
        .map(strip),
      // Once connected, the person may message them, so the real user id is shared.
      connections: connected.map((c) => ({
        ...strip(c),
        userId: c.otherUserId,
        conversationId: convs.find((v) => v.pairKey === pairKey(userId, c.otherUserId))?.id ?? null,
      })),
    };
  }

  async respond(user: AuthUser, inviteId: string, action: 'accept' | 'decline' | 'cancel') {
    const inv = await this.prisma.walkInvite.findUnique({ where: { id: inviteId } });
    const mineToAnswer = inv?.toUserId === user.id;
    const mineToCancel = inv?.fromUserId === user.id;
    if (!inv || (!mineToAnswer && !mineToCancel)) throw notFound('This invite was not found.');
    if (inv.status !== 'pending') throw conflict('This invite was already answered.');
    if (action === 'cancel') {
      if (!mineToCancel) throw forbidden('Only the person who sent an invite can withdraw it.');
      await this.prisma.walkInvite.update({
        where: { id: inv.id },
        data: { status: 'cancelled', respondedAt: new Date() },
      });
      return { id: inv.id, state: 'cancelled' as const, conversationId: null };
    }
    if (!mineToAnswer) throw forbidden('Only the person invited can answer.');
    if (action === 'decline') {
      // The sender is not told; the invite simply stops showing as pending.
      await this.prisma.walkInvite.update({
        where: { id: inv.id },
        data: { status: 'declined', respondedAt: new Date() },
      });
      return { id: inv.id, state: 'declined' as const, conversationId: null };
    }
    this.requireVerified(user);
    if (await this.blocked(user.id, inv.fromUserId))
      throw forbidden('You cannot connect with this walker.');
    const sender = await this.prisma.user.findUniqueOrThrow({
      where: { id: inv.fromUserId },
      select: { fullName: true, status: true, walkProfile: { select: { status: true } } },
    });
    if (sender.status !== 'active' || sender.walkProfile?.status === 'suspended') {
      throw forbidden('This walker is not available any more.');
    }
    const now = new Date();
    const conversationId = await this.prisma.$transaction(async (tx) => {
      await tx.walkInvite.update({
        where: { id: inv.id },
        data: { status: 'accepted', respondedAt: now },
      });
      const key = pairKey(inv.fromUserId, inv.toUserId);
      const conv =
        (await tx.conversation.findUnique({ where: { pairKey: key }, select: { id: true } })) ??
        (await tx.conversation.create({
          data: {
            pairKey: key,
            members: { create: [{ userId: inv.fromUserId }, { userId: inv.toUserId }] },
          },
          select: { id: true },
        }));
      await tx.message.create({
        data: {
          conversationId: conv.id,
          senderUserId: inv.fromUserId,
          body: inv.message ?? '👋 Hi! Want to go for a walk together?',
        },
      });
      await tx.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: now } });
      // Both said yes, so the chat is in both inboxes, not in message requests.
      await tx.conversationMember.updateMany({
        where: { conversationId: conv.id },
        data: { lastSentAt: now },
      });
      await this.notifications.notify(
        [inv.fromUserId],
        {
          type: N.WALK_ACCEPTED,
          title: `${firstName(user.fullName)} said yes to a walk`,
          body: 'You can now chat in Messages. Meet somewhere public for your first walk.',
          link: `/messages/${conv.id}`,
        },
        tx,
      );
      return conv.id;
    });
    return { id: inv.id, state: 'connected' as const, conversationId };
  }

  // --- Safety ------------------------------------------------------------------

  async block(userId: string, walkerId: string) {
    const target = await this.walker(walkerId);
    if (target.userId === userId) throw badRequest('You cannot block yourself.');
    await this.prisma.$transaction([
      this.prisma.userBlock.upsert({
        where: {
          blockerUserId_blockedUserId: { blockerUserId: userId, blockedUserId: target.userId },
        },
        create: { blockerUserId: userId, blockedUserId: target.userId },
        update: {},
      }),
      this.prisma.walkInvite.updateMany({
        where: {
          status: 'pending',
          OR: [
            { fromUserId: userId, toUserId: target.userId },
            { fromUserId: target.userId, toUserId: userId },
          ],
        },
        data: { status: 'cancelled', respondedAt: new Date() },
      }),
    ]);
  }

  async report(userId: string, input: ReportInput, meta: RequestMeta) {
    const target = await this.walker(input.walkerId);
    if (target.userId === userId) throw badRequest('You cannot report yourself.');
    await this.rateLimits.consume('walk-report', userId, REPORTS_PER_DAY);
    await this.prisma.walkReport.upsert({
      where: {
        reporterUserId_reportedUserId: { reporterUserId: userId, reportedUserId: target.userId },
      },
      create: {
        reporterUserId: userId,
        reportedUserId: target.userId,
        reason: input.reason,
        details: input.details ?? null,
      },
      update: {
        reason: input.reason,
        details: input.details ?? null,
        status: 'open',
        createdAt: new Date(),
      },
    });
    if (input.block) await this.block(userId, input.walkerId);
    // Several different people reporting: pause them until a moderator looks.
    const open = await this.prisma.walkReport.count({
      where: { reportedUserId: target.userId, status: 'open' },
    });
    const urgent = input.reason === 'underage';
    const suspendAt = await this.settings.bounded(
      PLATFORM_SETTINGS.WALK_AUTO_SUSPEND_REPORTS,
      W.autoSuspendReports,
    );
    if ((open >= suspendAt || urgent) && target.status !== 'suspended') {
      await this.suspend(target.userId, null, 'Paused while our team reviews reports.', meta);
    }
  }

  private async suspend(
    userId: string,
    actorUserId: string | null,
    reason: string,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.walkProfile.update({
        where: { userId },
        data: { status: 'suspended', statusReason: reason },
      });
      await tx.walkInvite.updateMany({
        where: { status: 'pending', OR: [{ fromUserId: userId }, { toUserId: userId }] },
        data: { status: 'cancelled', respondedAt: new Date() },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.WALK_PROFILE_SUSPENDED,
          actorUserId,
          targetType: 'user',
          targetId: userId,
          metadata: { reason, automatic: actorUserId === null },
        },
        meta,
        tx,
      );
    });
  }

  // --- Moderation --------------------------------------------------------------

  /** Reports grouped by the walker they are about, most reported first. */
  async adminReports(status: 'open' | 'actioned' | 'dismissed') {
    const reports = await this.prisma.walkReport.findMany({
      where: { status },
      select: {
        id: true,
        reason: true,
        details: true,
        createdAt: true,
        reviewedAt: true,
        reporter: { select: { id: true, fullName: true } },
        reported: {
          select: {
            id: true,
            fullName: true,
            email: true,
            status: true,
            walkProfile: {
              select: { id: true, status: true, statusReason: true, bio: true, areaLabel: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    const groups = new Map<
      string,
      { walker: (typeof reports)[number]['reported']; reports: unknown[] }
    >();
    for (const r of reports) {
      const g = groups.get(r.reported.id) ?? { walker: r.reported, reports: [] };
      g.reports.push({
        id: r.id,
        reason: r.reason,
        details: r.details,
        createdAt: r.createdAt,
        reviewedAt: r.reviewedAt,
        reporter: r.reporter,
      });
      groups.set(r.reported.id, g);
    }
    return [...groups.values()].sort((a, b) => b.reports.length - a.reports.length);
  }

  async adminDecide(actorUserId: string, userId: string, d: Decision, meta: RequestMeta) {
    const p = await this.prisma.walkProfile.findUnique({
      where: { userId },
      select: { status: true },
    });
    if (!p) throw notFound('This person has no walk profile.');
    const reviewed = { reviewedById: actorUserId, reviewedAt: new Date() };
    if (d.action === 'suspend') {
      await this.suspend(
        userId,
        actorUserId,
        d.reason ?? 'Suspended after a review of reports.',
        meta,
      );
      await this.prisma.walkReport.updateMany({
        where: { reportedUserId: userId, status: 'open' },
        data: { status: 'actioned', ...reviewed },
      });
      return;
    }
    if (d.action === 'restore') {
      await this.prisma.walkProfile.update({
        where: { userId },
        data: { status: 'active', statusReason: null },
      });
    }
    await this.prisma.walkReport.updateMany({
      where: { reportedUserId: userId, status: 'open' },
      data: { status: 'dismissed', ...reviewed },
    });
    await this.audit.record(
      {
        action:
          d.action === 'restore'
            ? AUDIT_ACTIONS.WALK_PROFILE_RESTORED
            : AUDIT_ACTIONS.WALK_REPORTS_DISMISSED,
        actorUserId,
        targetType: 'user',
        targetId: userId,
        metadata: d.reason ? { reason: d.reason } : {},
      },
      meta,
    );
  }
}

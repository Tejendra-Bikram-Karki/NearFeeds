import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  EVENT_RESPONSE_LABELS,
  EVENT_RULES as R,
  EVENT_TYPE_LABELS,
  type EventType,
  formatMinor,
  NOTIFICATION_TYPES as N,
  ORGANIZATION_PERMISSIONS as O,
  PLATFORM_PERMISSIONS as P,
  SECTOR_SLUGS,
  type SectorField,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import {
  checkSectorFieldValues,
  type adminEventDecisionSchema,
  type adminEventsQuerySchema,
  type adminOrganizerDecisionSchema,
  type eventInputSchema,
  type eventParticipantsQuerySchema,
  type eventResponseSchema,
  type eventSearchSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import { badRequest, conflict, forbidden, invalid, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import { buildXlsx } from '../common/xlsx';
import type { AuthUser } from '../identity/auth.types';
import { PRISMA } from '../infrastructure/database.module';
import { StorageService } from '../infrastructure/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OrgAccessService } from '../organizations/org-access.service';
import { SettingsService } from '../platform/settings.service';
import { hostTrusted } from './event-release';

type EventInput = z.output<typeof eventInputSchema>;
type SearchQuery = z.output<typeof eventSearchSchema>;
type ResponseInput = z.output<typeof eventResponseSchema>;
type ParticipantsQuery = z.output<typeof eventParticipantsQuerySchema>;
type AdminQuery = z.output<typeof adminEventsQuerySchema>;
type AdminDecision = z.output<typeof adminEventDecisionSchema>;
type OrganizerDecision = z.output<typeof adminOrganizerDecisionSchema>;
type Tx = Prisma.TransactionClient;

/** Answers per person a minute: enough to change your mind, not enough to spam a host. */
const RESPONSES_PER_MINUTE = [20, 60] as const;
const EVENTS_PER_DAY = [20, 24 * 60 * 60] as const;
const DAY_MS = 86_400_000;

const EVENT_SELECT = {
  id: true,
  hostUserId: true,
  organizationId: true,
  type: true,
  title: true,
  description: true,
  audience: true,
  team: true,
  venueName: true,
  addressLine: true,
  areaLabel: true,
  countryCode: true,
  lat: true,
  lng: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  entryFeeMinor: true,
  currency: true,
  feeNote: true,
  capacity: true,
  facilities: true,
  rules: true,
  contactPhone: true,
  contactEmail: true,
  posterDocumentId: true,
  formFields: true,
  registrationOpen: true,
  status: true,
  statusReason: true,
  paidAt: true,
  submittedAt: true,
  publishedAt: true,
  reviewedAt: true,
  cancelledAt: true,
  goingCount: true,
  interestedCount: true,
  notInterestedCount: true,
  createdAt: true,
  updatedAt: true,
  host: { select: { id: true, fullName: true, avatarDocumentId: true } },
  organization: { select: { id: true, name: true, slug: true, verification: true } },
} as const;

type EventRow = Prisma.EventGetPayload<{ select: typeof EVENT_SELECT }>;

export const posterUrl = (id: string | null) => (id ? `/api/v1/events/media/${id}` : null);

/** The extra questions on an event's sign-up form. */
const formFieldsOf = (row: { formFields: unknown }): SectorField[] =>
  Array.isArray(row.formFields) ? (row.formFields as SectorField[]) : [];

const teamOf = (row: { team: unknown }): { name: string; role: string | null }[] =>
  Array.isArray(row.team) ? (row.team as { name: string; role: string | null }[]) : [];

const ended = (e: { endsAt: Date }) => e.endsAt.getTime() <= Date.now();

/** What a list shows for an event. */
function card(e: EventRow, distanceKm: number | null = null) {
  return {
    id: e.id,
    type: e.type as EventType,
    title: e.title,
    venueName: e.venueName,
    areaLabel: e.areaLabel,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    timezone: e.timezone,
    entryFeeMinor: e.entryFeeMinor,
    currency: e.currency,
    capacity: e.capacity,
    posterUrl: posterUrl(e.posterDocumentId),
    goingCount: e.goingCount,
    interestedCount: e.interestedCount,
    registrationOpen: e.registrationOpen,
    status: e.status,
    ended: ended(e),
    distanceKm,
    pin: { lat: e.lat, lng: e.lng },
    host: {
      name: e.organization?.name ?? e.host.fullName,
      organizationSlug: e.organization?.slug ?? null,
    },
  };
}

/**
 * Events on Explore. Anyone confirmed can host; unverified organizers wait
 * for a review, and hosting can carry a fee once charging is on. People
 * answer Joining, Interested or Not interested; the details they give go to
 * the organizer, who can export them to Excel. Admins run the whole thing.
 */
@Injectable()
export class EventsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly rateLimits: RateLimitService,
    private readonly settings: SettingsService,
    private readonly billing: BillingService,
    private readonly storage: StorageService,
    private readonly orgAccess: OrgAccessService,
    private readonly access: AccessService,
  ) {}

  /** Events answer 404 until an admin opens the sector. */
  async requireOpen(): Promise<void> {
    const open = await this.prisma.sector.count({
      where: { slug: SECTOR_SLUGS.EVENTS, isActive: true },
    });
    if (!open) throw notFound('Events are not open yet.');
  }

  private requireVerified(user: AuthUser, doing: string) {
    if (user.status !== 'active') {
      throw forbidden(`Confirm your email or phone number before you ${doing}.`);
    }
  }

  private async isAdmin(userId: string, permission: string = P.LISTINGS_READ) {
    const platform = await this.access.platformAccess(userId);
    return platform.permissions.has(permission);
  }

  /** The host, a manager of the hosting organization, or a platform moderator. */
  private async canManage(
    userId: string | null,
    e: { hostUserId: string; organizationId: string | null },
  ): Promise<boolean> {
    if (!userId) return false;
    if (e.hostUserId === userId) return true;
    if (e.organizationId) {
      const access = await this.orgAccess.resolve(userId, e.organizationId);
      if (access?.permissions.has(O.PROFILE_MANAGE)) return true;
    }
    return this.isAdmin(userId, P.LISTINGS_MODERATE);
  }

  private async load(id: string) {
    const e = await this.prisma.event.findUnique({ where: { id }, select: EVENT_SELECT });
    if (!e) throw notFound('Event not found.');
    return e;
  }

  private async managed(userId: string, id: string) {
    const e = await this.load(id);
    if (!(await this.canManage(userId, e))) throw notFound('Event not found.');
    return e;
  }

  // --- Organizers --------------------------------------------------------------

  /** Checks what an organizer sent against the database: their org and their poster. */
  private async checkInput(user: AuthUser, input: EventInput, current?: EventRow) {
    if (input.organizationId && input.organizationId !== current?.organizationId) {
      const access = await this.orgAccess.resolve(user.id, input.organizationId);
      if (!access?.permissions.has(O.PROFILE_MANAGE)) {
        throw forbidden('Only people who manage this organization can host events for it.');
      }
    }
    if (input.posterDocumentId && input.posterDocumentId !== current?.posterDocumentId) {
      const poster = await this.prisma.document.findFirst({
        where: {
          id: input.posterDocumentId,
          ownerUserId: user.id,
          kind: 'event_poster',
          status: 'ready',
          eventPosterOf: null,
        },
        select: { id: true },
      });
      if (!poster) throw badRequest('The poster is not uploaded yet. Add it again.');
    }
  }

  private data(input: EventInput) {
    return {
      organizationId: input.organizationId ?? null,
      type: input.type,
      title: input.title,
      description: input.description,
      audience: input.audience ?? null,
      team: input.team.map((t) => ({ name: t.name, role: t.role ?? null })),
      venueName: input.venueName,
      addressLine: input.addressLine ?? null,
      areaLabel: input.place.label,
      countryCode: input.place.countryCode ?? null,
      lat: input.place.lat,
      lng: input.place.lng,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      timezone: input.timezone,
      entryFeeMinor: input.entryFeeMinor,
      currency: input.currency,
      feeNote: input.feeNote ?? null,
      capacity: input.capacity ?? null,
      facilities: input.facilities,
      rules: input.rules ?? null,
      contactPhone: input.contactPhone ?? null,
      contactEmail: input.contactEmail ?? null,
      posterDocumentId: input.posterDocumentId ?? null,
      formFields: input.formFields as unknown as Prisma.InputJsonArray,
    };
  }

  async create(user: AuthUser, input: EventInput, meta: RequestMeta) {
    this.requireVerified(user, 'host an event');
    await this.rateLimits.consume('event-create', user.id, EVENTS_PER_DAY);
    await this.checkInput(user, input);
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.event.create({
        data: { ...this.data(input), hostUserId: user.id },
        select: { id: true },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.EVENT_CREATED,
          actorUserId: user.id,
          ...(input.organizationId ? { organizationId: input.organizationId } : {}),
          targetType: 'event',
          targetId: row.id,
          metadata: { type: input.type },
        },
        meta,
        tx,
      );
      return row;
    });
    return this.manage(user.id, created.id);
  }

  async update(user: AuthUser, id: string, input: EventInput, meta: RequestMeta) {
    const e = await this.managed(user.id, id);
    if (['cancelled', 'removed'].includes(e.status)) {
      throw conflict('A cancelled or removed event cannot be changed.');
    }
    if (e.status === 'published' && input.organizationId !== (e.organizationId ?? undefined)) {
      throw conflict('The host of a live event cannot change. Cancel it and create a new one.');
    }
    await this.checkInput(user, input, e);
    // A live event from an organizer who is not verified goes back to review.
    const recheck = e.status === 'published' && !(await hostTrusted(this.prisma, e));
    await this.prisma.$transaction(async (tx) => {
      await tx.event.update({
        where: { id },
        data: {
          ...this.data(input),
          ...(recheck ? { status: 'pending_review', statusReason: null } : {}),
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.EVENT_UPDATED,
          actorUserId: user.id,
          ...(e.organizationId ? { organizationId: e.organizationId } : {}),
          targetType: 'event',
          targetId: id,
          metadata: { backToReview: recheck },
        },
        meta,
        tx,
      );
    });
    return this.manage(user.id, id);
  }

  /** Sends a draft (or a declined event, after changes) on: payment, review or live. */
  async submit(user: AuthUser, id: string, meta: RequestMeta) {
    this.requireVerified(user, 'host an event');
    const e = await this.managed(user.id, id);
    if (!['draft', 'rejected', 'awaiting_payment'].includes(e.status)) {
      throw conflict('This event is already submitted.');
    }
    if (ended(e)) throw badRequest('This event is already over. Change its dates first.');
    const mustPay = !e.paidAt && (await this.settings.paymentRequired('event_hosting'));
    const trusted = await hostTrusted(this.prisma, e);
    const now = new Date();
    const status = mustPay ? 'awaiting_payment' : trusted ? 'published' : 'pending_review';
    await this.prisma.$transaction(async (tx) => {
      await tx.event.update({
        where: { id },
        data: {
          status,
          statusReason: null,
          submittedAt: now,
          ...(status === 'published' ? { publishedAt: e.publishedAt ?? now } : {}),
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.EVENT_STATUS_CHANGED,
          actorUserId: user.id,
          ...(e.organizationId ? { organizationId: e.organizationId } : {}),
          targetType: 'event',
          targetId: id,
          metadata: { from: e.status, to: status },
        },
        meta,
        tx,
      );
    });
    return this.manage(user.id, id);
  }

  /** Starts paying the hosting fee. Only the organizer who created it pays. */
  async checkout(
    user: AuthUser,
    id: string,
    idempotencyKey: string,
    meta: RequestMeta,
    currency?: string,
  ) {
    const e = await this.managed(user.id, id);
    if (e.hostUserId !== user.id) throw forbidden('The organizer who created it pays the fee.');
    if (e.status !== 'awaiting_payment' || e.paidAt) {
      throw conflict('This event does not need a payment.');
    }
    return this.billing.checkoutPersonal(
      user,
      { kind: 'event_hosting', targetType: 'event', targetId: id, label: e.title },
      idempotencyKey,
      meta,
      currency,
    );
  }

  async setRegistration(user: AuthUser, id: string, open: boolean) {
    await this.managed(user.id, id);
    await this.prisma.event.update({ where: { id }, data: { registrationOpen: open } });
    return this.manage(user.id, id);
  }

  async cancel(user: AuthUser, id: string, reason: string, meta: RequestMeta) {
    const e = await this.managed(user.id, id);
    if (['cancelled', 'removed'].includes(e.status)) throw conflict('It is already cancelled.');
    if (e.status === 'published' && ended(e)) throw conflict('This event is already over.');
    await this.prisma.$transaction(async (tx) => {
      await tx.event.update({
        where: { id },
        data: { status: 'cancelled', statusReason: reason, cancelledAt: new Date() },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.EVENT_STATUS_CHANGED,
          actorUserId: user.id,
          ...(e.organizationId ? { organizationId: e.organizationId } : {}),
          targetType: 'event',
          targetId: id,
          metadata: { from: e.status, to: 'cancelled', reason },
        },
        meta,
        tx,
      );
    });
    if (e.status === 'published') await this.tellAttendees(e, 'is cancelled', reason);
    return this.manage(user.id, id);
  }

  /** Deletes an event that never went live. */
  async remove(user: AuthUser, id: string) {
    const e = await this.managed(user.id, id);
    if (!['draft', 'rejected', 'awaiting_payment'].includes(e.status) || e.paidAt) {
      throw conflict('Only drafts and unpaid events can be deleted. Cancel it instead.');
    }
    await this.prisma.event.delete({ where: { id } });
  }

  /** Events I host, newest first. */
  async mine(userId: string) {
    const rows = await this.prisma.event.findMany({
      where: { hostUserId: userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: EVENT_SELECT,
    });
    return rows.map((e) => ({ ...card(e), statusReason: e.statusReason, paidAt: e.paidAt }));
  }

  /** Everything an organizer sees about their event. */
  async manage(userId: string, id: string) {
    const e = await this.managed(userId, id);
    const [orders, feeRequired, pkg] = await Promise.all([
      this.billing.personalOrdersFor(e.hostUserId, 'event', id),
      this.settings.paymentRequired('event_hosting'),
      this.prisma.billingPackage.findFirst({
        where: { kind: 'event_hosting', isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { priceMinor: 'asc' }],
        select: { priceMinor: true, currency: true },
      }),
    ]);
    return {
      ...(await this.detail(e, userId, true)),
      paidAt: e.paidAt,
      submittedAt: e.submittedAt,
      reviewedAt: e.reviewedAt,
      notInterestedCount: e.notInterestedCount,
      hostingFee: {
        required: feeRequired && !e.paidAt,
        priceMinor: pkg?.priceMinor ?? R.defaultHostingFeeMinor,
        currency: pkg?.currency ?? 'NPR',
        label: formatMinor(pkg?.priceMinor ?? R.defaultHostingFeeMinor, pkg?.currency ?? 'NPR'),
      },
      orders: e.hostUserId === userId ? orders : [],
      isHost: e.hostUserId === userId,
    };
  }

  // --- Public pages --------------------------------------------------------------

  private async detail(e: EventRow, viewerId: string | null, canManage: boolean) {
    const [mine, trusted] = await Promise.all([
      viewerId
        ? this.prisma.eventAttendee.findUnique({
            where: { eventId_userId: { eventId: e.id, userId: viewerId } },
            select: { response: true, fullName: true, phone: true, email: true, answers: true },
          })
        : null,
      hostTrusted(this.prisma, e),
    ]);
    return {
      ...card(e),
      description: e.description,
      audience: e.audience,
      team: teamOf(e),
      addressLine: e.addressLine,
      countryCode: e.countryCode,
      feeNote: e.feeNote,
      facilities: e.facilities,
      rules: e.rules,
      contactPhone: e.contactPhone,
      contactEmail: e.contactEmail,
      formFields: formFieldsOf(e),
      statusReason: canManage ? e.statusReason : e.status === 'cancelled' ? e.statusReason : null,
      publishedAt: e.publishedAt,
      cancelledAt: e.cancelledAt,
      posterDocumentId: canManage ? e.posterDocumentId : null,
      organizationId: e.organizationId,
      host: {
        name: e.organization?.name ?? e.host.fullName,
        organizationSlug: e.organization?.slug ?? null,
        person: e.host.fullName,
        verified: trusted,
      },
      me: mine
        ? {
            response: mine.response,
            fullName: mine.fullName,
            phone: mine.phone,
            email: mine.email,
            answers: (mine.answers ?? {}) as Record<string, unknown>,
          }
        : null,
      canManage,
      full: e.capacity !== null && e.goingCount >= e.capacity,
    };
  }

  /** One event. Live, cancelled and past events are public; the rest only to managers. */
  async publicEvent(id: string, viewerId: string | null) {
    const e = await this.prisma.event.findUnique({ where: { id }, select: EVENT_SELECT });
    if (!e) throw notFound('Event not found.');
    const canManage = await this.canManage(viewerId, e);
    const visible = e.status === 'published' || e.status === 'cancelled';
    if (!visible && !canManage) throw notFound('Event not found.');
    return this.detail(e, viewerId, canManage);
  }

  /** Nearby, upcoming events. */
  async search(q: SearchQuery) {
    const now = new Date();
    const until =
      q.when === 'today'
        ? new Date(now.getTime() + DAY_MS)
        : q.when === 'this_week'
          ? new Date(now.getTime() + 7 * DAY_MS)
          : q.when === 'this_month'
            ? new Date(now.getTime() + 30 * DAY_MS)
            : null;
    const hasPoint = q.lat !== undefined && q.lng !== undefined;
    const here = hasPoint
      ? Prisma.sql`ST_SetSRID(ST_MakePoint(${q.lng}, ${q.lat}), 4326)::geography`
      : null;
    const where: Prisma.Sql[] = [
      Prisma.sql`e.status = 'published'`,
      Prisma.sql`e.ends_at > ${now}`,
    ];
    if (until) where.push(Prisma.sql`e.starts_at < ${until}`);
    if (q.type) where.push(Prisma.sql`e.type = ${q.type}`);
    if (q.free) where.push(Prisma.sql`e.entry_fee_minor = 0`);
    if (q.q) {
      const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(
        Prisma.sql`(e.title ILIKE ${like} OR e.description ILIKE ${like} OR e.venue_name ILIKE ${like} OR e.area_label ILIKE ${like})`,
      );
    }
    if (here) where.push(Prisma.sql`ST_DWithin(e.point, ${here}, ${q.radiusKm * 1000})`);
    const distance = here ? Prisma.sql`ST_Distance(e.point, ${here})` : Prisma.sql`NULL::float8`;
    const order =
      q.sort === 'nearest' && here
        ? Prisma.sql`m ASC, e.starts_at ASC`
        : q.sort === 'newest'
          ? Prisma.sql`e.published_at DESC NULLS LAST, e.id DESC`
          : Prisma.sql`e.starts_at ASC, e.id ASC`;
    const rows = await this.prisma.$queryRaw<{ id: string; m: number | null; total: bigint }[]>`
      SELECT e.id::text, ${distance} AS m, COUNT(*) OVER () AS total
      FROM market.events e
      WHERE ${Prisma.join(where, ' AND ')}
      ORDER BY ${order}
      LIMIT ${R.pageSize} OFFSET ${(q.page - 1) * R.pageSize}`;
    const events = rows.length
      ? await this.prisma.event.findMany({
          where: { id: { in: rows.map((r) => r.id) } },
          select: EVENT_SELECT,
        })
      : [];
    const byId = new Map(events.map((e) => [e.id, e]));
    return {
      data: rows.flatMap((r) => {
        const e = byId.get(r.id);
        return e ? [card(e, r.m === null ? null : Math.round(Number(r.m) / 100) / 10)] : [];
      }),
      total: Number(rows[0]?.total ?? 0),
      page: q.page,
      pageSize: R.pageSize,
    };
  }

  /** The newest live events for the Explore hub and the sitemap. */
  async latest(take = 6) {
    const rows = await this.prisma.event.findMany({
      where: { status: 'published', endsAt: { gt: new Date() } },
      orderBy: { startsAt: 'asc' },
      take,
      select: EVENT_SELECT,
    });
    const total = await this.prisma.event.count({
      where: { status: 'published', endsAt: { gt: new Date() } },
    });
    return { data: rows.map((e) => card(e)), total };
  }

  /** A poster. Public on live, cancelled and past events; before that, to managers. */
  async posterImage(documentId: string, viewerId: string | null) {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, kind: 'event_poster', status: 'ready' },
      select: {
        storageKey: true,
        ownerUserId: true,
        eventPosterOf: { select: { status: true, hostUserId: true, organizationId: true } },
      },
    });
    if (!doc) throw notFound('Image not found.');
    const e = doc.eventPosterOf;
    const allowed =
      (viewerId !== null && doc.ownerUserId === viewerId) ||
      (e !== null && (e.status === 'published' || e.status === 'cancelled')) ||
      (e !== null && (await this.canManage(viewerId, e))) ||
      (viewerId !== null && (await this.isAdmin(viewerId)));
    if (!allowed) throw notFound('Image not found.');
    return this.storage.imageUrl(doc.storageKey);
  }

  // --- Joining, Interested, Not interested -----------------------------------------

  private async recount(tx: Tx, eventId: string) {
    const groups = await tx.eventAttendee.groupBy({
      by: ['response'],
      where: { eventId },
      _count: { _all: true },
    });
    const n = (r: string) => groups.find((g) => g.response === r)?._count._all ?? 0;
    await tx.event.update({
      where: { id: eventId },
      data: {
        goingCount: n('going'),
        interestedCount: n('interested'),
        notInterestedCount: n('not_interested'),
      },
    });
  }

  async respond(user: AuthUser, id: string, input: ResponseInput) {
    await this.rateLimits.consume('event-response', user.id, RESPONSES_PER_MINUTE);
    const e = await this.load(id);
    if (e.status !== 'published') throw notFound('Event not found.');
    if (ended(e)) throw conflict('This event is over.');
    if (e.hostUserId === user.id) throw conflict('You are hosting this event.');
    const signingUp = input.response !== 'not_interested';
    let details: {
      fullName: string | null;
      phone: string | null;
      email: string | null;
      answers: Prisma.InputJsonObject;
    } = { fullName: null, phone: null, email: null, answers: {} };
    if (signingUp) {
      this.requireVerified(user, 'sign up for events');
      const fullName = input.fullName ?? user.fullName;
      const phone = input.phone ?? null;
      const email = input.email ?? null;
      if (!phone && !email) {
        throw invalid('Give the organizer a phone number or an email address.', [
          { path: 'phone', message: 'Add a phone number or an email address.' },
        ]);
      }
      const checked = checkSectorFieldValues(formFieldsOf(e), input.answers);
      if (checked.errors.length) {
        throw invalid(
          checked.errors[0]!.message,
          checked.errors.map((x) => ({ ...x, path: x.path.replace(/^fields\./, 'answers.') })),
        );
      }
      details = { fullName, phone, email, answers: checked.values };
    }
    const result = await this.prisma.$transaction(async (tx) => {
      // One answer at a time per event, so "Joining" never goes past capacity.
      const [locked] = await tx.$queryRaw<{ going_count: number; registration_open: boolean }[]>`
        SELECT going_count, registration_open FROM market.events WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.eventAttendee.findUnique({
        where: { eventId_userId: { eventId: id, userId: user.id } },
        select: { response: true },
      });
      const wasSignedUp = before && before.response !== 'not_interested';
      if (signingUp && !wasSignedUp && !locked?.registration_open) {
        throw conflict('The organizer closed sign-ups for this event.');
      }
      if (
        input.response === 'going' &&
        before?.response !== 'going' &&
        e.capacity !== null &&
        (locked?.going_count ?? 0) >= e.capacity
      ) {
        throw conflict('This event is full. Mark Interested and the organizer can still see you.');
      }
      await tx.eventAttendee.upsert({
        where: { eventId_userId: { eventId: id, userId: user.id } },
        create: { eventId: id, userId: user.id, response: input.response, ...details },
        update: { response: input.response, ...details },
      });
      await this.recount(tx, id);
      return { before: before?.response ?? null };
    });
    if (input.response === 'going' && result.before !== 'going') {
      await this.notifications
        .notify([e.hostUserId], {
          type: N.EVENT_RESPONSE,
          title: `${user.fullName} is joining ${e.title}`,
          body: 'See everyone who signed up on your event page.',
          link: `/my-events/${id}`,
        })
        .catch(() => undefined);
    }
    return this.publicEvent(id, user.id);
  }

  async withdraw(user: AuthUser, id: string) {
    const e = await this.load(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.eventAttendee.deleteMany({ where: { eventId: id, userId: user.id } });
      await this.recount(tx, id);
    });
    if (e.status !== 'published' && e.status !== 'cancelled') return null;
    return this.publicEvent(id, user.id);
  }

  /** Events I said I am joining or interested in, soonest first. */
  async myResponses(userId: string) {
    const rows = await this.prisma.eventAttendee.findMany({
      where: {
        userId,
        response: { in: ['going', 'interested'] },
        event: { status: { in: ['published', 'cancelled'] } },
      },
      orderBy: { event: { startsAt: 'asc' } },
      take: 100,
      select: { response: true, event: { select: EVENT_SELECT } },
    });
    return rows.map((r) => ({ ...card(r.event), myResponse: r.response }));
  }

  private async tellAttendees(e: EventRow, what: string, reason: string | null) {
    const people = await this.prisma.eventAttendee.findMany({
      where: { eventId: e.id, response: { in: ['going', 'interested'] } },
      select: { userId: true },
    });
    if (!people.length) return;
    await this.notifications
      .notify(
        people.map((p) => p.userId),
        {
          type: N.EVENT_CANCELLED,
          title: `${e.title} ${what}`,
          body: reason ?? 'Open the event for details.',
          link: `/events/${e.id}`,
          email: true,
        },
      )
      .catch(() => undefined);
  }

  // --- Participants (organizers and admins) ------------------------------------------

  async participants(userId: string, id: string, q: ParticipantsQuery) {
    const e = await this.managed(userId, id);
    const where: Prisma.EventAttendeeWhereInput = {
      eventId: id,
      response: q.response ?? { in: ['going', 'interested'] },
      ...(q.q
        ? {
            OR: [
              { fullName: { contains: q.q, mode: 'insensitive' } },
              { phone: { contains: q.q } },
              { email: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.eventAttendee.findMany({
      where,
      orderBy: [{ response: 'asc' }, { createdAt: 'asc' }],
      take: 2000,
      select: {
        id: true,
        response: true,
        fullName: true,
        phone: true,
        email: true,
        answers: true,
        checkedInAt: true,
        createdAt: true,
        user: { select: { id: true, fullName: true } },
      },
    });
    return {
      formFields: formFieldsOf(e),
      counts: {
        going: e.goingCount,
        interested: e.interestedCount,
        notInterested: e.notInterestedCount,
        checkedIn: await this.prisma.eventAttendee.count({
          where: { eventId: id, checkedInAt: { not: null } },
        }),
      },
      data: rows.map((r) => ({
        id: r.id,
        response: r.response,
        fullName: r.fullName ?? r.user.fullName,
        accountName: r.user.fullName,
        phone: r.phone,
        email: r.email,
        answers: (r.answers ?? {}) as Record<string, unknown>,
        checkedInAt: r.checkedInAt,
        createdAt: r.createdAt,
      })),
    };
  }

  async checkIn(userId: string, id: string, attendeeId: string, attended: boolean) {
    await this.managed(userId, id);
    const updated = await this.prisma.eventAttendee.updateMany({
      where: { id: attendeeId, eventId: id, response: { in: ['going', 'interested'] } },
      data: { checkedInAt: attended ? new Date() : null },
    });
    if (!updated.count) throw notFound('This person is not on the list.');
  }

  /** The participant list as an Excel workbook. Every export is audited. */
  async exportParticipants(user: AuthUser, id: string, q: ParticipantsQuery, meta: RequestMeta) {
    const e = await this.managed(user.id, id);
    const list = await this.participants(user.id, id, q);
    const fields = list.formFields;
    const header = [
      'No.',
      'Response',
      'Name',
      'Phone',
      'Email',
      ...fields.map((f) => f.label),
      'NearFeeds account',
      'Signed up',
      'Checked in',
    ];
    const rows = list.data.map((p, i) => [
      i + 1,
      EVENT_RESPONSE_LABELS[p.response],
      p.fullName,
      p.phone,
      p.email,
      ...fields.map((f) => {
        const v = p.answers[f.key];
        return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : null;
      }),
      p.accountName,
      p.createdAt,
      p.checkedInAt ?? '',
    ]);
    const file = buildXlsx({
      sheet: 'Participants',
      header,
      rows,
      timeZone: e.timezone,
    });
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.EVENT_PARTICIPANTS_EXPORTED,
        actorUserId: user.id,
        ...(e.organizationId ? { organizationId: e.organizationId } : {}),
        targetType: 'event',
        targetId: id,
        metadata: { rows: rows.length, response: q.response ?? 'going+interested' },
      },
      meta,
    );
    const slug =
      e.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 50) || 'event';
    return { file, fileName: `${slug}-participants.xlsx` };
  }

  // --- Admin ----------------------------------------------------------------------

  async adminList(q: AdminQuery) {
    const now = new Date();
    const where: Prisma.EventWhereInput = {
      ...(q.status === 'ended'
        ? { status: 'published', endsAt: { lte: now } }
        : q.status === 'published'
          ? { status: 'published', endsAt: { gt: now } }
          : q.status
            ? { status: q.status }
            : {}),
      ...(q.q
        ? {
            OR: [
              { title: { contains: q.q, mode: 'insensitive' } },
              { venueName: { contains: q.q, mode: 'insensitive' } },
              { areaLabel: { contains: q.q, mode: 'insensitive' } },
              { host: { fullName: { contains: q.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const pageSize = 30;
    const [rows, total, groups, ended, organizers] = await Promise.all([
      this.prisma.event.findMany({
        where,
        orderBy: q.status === 'pending_review' ? { submittedAt: 'asc' } : { createdAt: 'desc' },
        skip: (q.page - 1) * pageSize,
        take: pageSize,
        select: {
          ...EVENT_SELECT,
          host: {
            select: { id: true, fullName: true, avatarDocumentId: true, email: true, phone: true },
          },
        },
      }),
      this.prisma.event.count({ where }),
      this.prisma.event.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.event.count({ where: { status: 'published', endsAt: { lte: now } } }),
      this.prisma.eventOrganizer.findMany({
        where: { status: 'verified' },
        select: { userId: true },
      }),
    ]);
    const verified = new Set(organizers.map((o) => o.userId));
    const counts: Record<string, number> = { ended };
    for (const g of groups) counts[g.status] = g._count._all;
    counts['published'] = (counts['published'] ?? 0) - ended;
    return {
      data: rows.map((e) => ({
        ...card(e),
        typeLabel: EVENT_TYPE_LABELS[e.type as EventType] ?? e.type,
        statusReason: e.statusReason,
        paidAt: e.paidAt,
        submittedAt: e.submittedAt,
        createdAt: e.createdAt,
        notInterestedCount: e.notInterestedCount,
        organizer: {
          userId: e.host.id,
          name: e.host.fullName,
          email: e.host.email,
          phone: e.host.phone,
          verified: verified.has(e.host.id),
          organization: e.organization
            ? {
                id: e.organization.id,
                name: e.organization.name,
                verified: e.organization.verification === 'verified',
              }
            : null,
        },
      })),
      total,
      page: q.page,
      pageSize,
      counts,
    };
  }

  async adminDecide(actorId: string, id: string, input: AdminDecision, meta: RequestMeta) {
    const e = await this.load(id);
    const now = new Date();
    let data: Prisma.EventUpdateInput;
    switch (input.action) {
      case 'approve':
        if (!['pending_review', 'rejected'].includes(e.status)) {
          throw conflict('Only events waiting for review can be approved.');
        }
        data = {
          status: 'published',
          statusReason: null,
          publishedAt: e.publishedAt ?? now,
          reviewedById: actorId,
          reviewedAt: now,
        };
        break;
      case 'reject':
        if (!['pending_review', 'published'].includes(e.status)) {
          throw conflict('Only events in review or live can be declined.');
        }
        data = {
          status: 'rejected',
          statusReason: input.reason ?? null,
          reviewedById: actorId,
          reviewedAt: now,
        };
        break;
      case 'remove':
        if (e.status === 'removed') throw conflict('It is already removed.');
        data = {
          status: 'removed',
          statusReason: input.reason ?? null,
          reviewedById: actorId,
          reviewedAt: now,
        };
        break;
      case 'restore':
        if (e.status !== 'removed') throw conflict('Only removed events can be restored.');
        data = {
          status: e.publishedAt ? 'published' : 'pending_review',
          statusReason: null,
          reviewedById: actorId,
          reviewedAt: now,
        };
        break;
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.event.update({ where: { id }, data });
      if (input.action === 'approve' && input.verifyOrganizer) {
        await tx.eventOrganizer.upsert({
          where: { userId: e.hostUserId },
          create: { userId: e.hostUserId, decidedById: actorId, note: `Approved with ${e.title}` },
          update: { status: 'verified', decidedById: actorId, decidedAt: now },
        });
      }
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_EVENT_DECIDED,
          actorUserId: actorId,
          ...(e.organizationId ? { organizationId: e.organizationId } : {}),
          targetType: 'event',
          targetId: id,
          metadata: {
            action: input.action,
            from: e.status,
            reason: input.reason ?? null,
            verifyOrganizer: input.verifyOrganizer,
          },
        },
        meta,
        tx,
      );
    });
    const words: Record<AdminDecision['action'], string> = {
      approve: 'is live on NearFeeds',
      reject: 'was not approved',
      remove: 'was removed by NearFeeds',
      restore: 'is back on NearFeeds',
    };
    await this.notifications
      .notify([e.hostUserId], {
        type: N.EVENT_REVIEWED,
        title: `Your event ${e.title} ${words[input.action]}`,
        body:
          input.reason ??
          (input.action === 'approve'
            ? 'People near the venue can now find it and sign up.'
            : 'Open your event for details.'),
        link: `/my-events/${id}`,
        email: true,
      })
      .catch(() => undefined);
    if (input.action === 'remove' && e.status === 'published' && !ended(e)) {
      await this.tellAttendees(e, 'is no longer on NearFeeds', null);
    }
    return this.publicEvent(id, actorId);
  }

  async adminOrganizers() {
    const rows = await this.prisma.eventOrganizer.findMany({
      orderBy: { decidedAt: 'desc' },
      take: 500,
      select: {
        userId: true,
        status: true,
        note: true,
        decidedAt: true,
        user: {
          select: {
            fullName: true,
            email: true,
            phone: true,
            _count: { select: { hostedEvents: true } },
          },
        },
      },
    });
    return rows.map((r) => ({
      userId: r.userId,
      status: r.status,
      note: r.note,
      decidedAt: r.decidedAt,
      name: r.user.fullName,
      email: r.user.email,
      phone: r.user.phone,
      events: r.user._count.hostedEvents,
    }));
  }

  async adminDecideOrganizer(
    actorId: string,
    userId: string,
    input: OrganizerDecision,
    meta: RequestMeta,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw notFound('User not found.');
    const status = input.action === 'verify' ? 'verified' : 'revoked';
    await this.prisma.$transaction(async (tx) => {
      await tx.eventOrganizer.upsert({
        where: { userId },
        create: { userId, status, note: input.note ?? null, decidedById: actorId },
        update: { status, note: input.note ?? null, decidedById: actorId, decidedAt: new Date() },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_ORGANIZER_DECIDED,
          actorUserId: actorId,
          targetType: 'user',
          targetId: userId,
          metadata: { action: input.action, note: input.note ?? null },
        },
        meta,
        tx,
      );
    });
    return this.adminOrganizers();
  }
}

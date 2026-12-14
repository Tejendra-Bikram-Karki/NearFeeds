import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_ACTIONS, type ApplicationStatus } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { AuditService } from '../audit/audit.service';
import { conflict, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';
import { StorageService } from '../infrastructure/storage.service';

/** The parts of the frozen profile snapshot the employer pages use. */
interface Snapshot {
  fullName?: string;
  headline?: string | null;
  area?: string | null;
  totalExperienceMonths?: number;
  skills?: { name: string }[];
  contact?: { email: string | null; phone: string | null } | null;
  [key: string]: unknown;
}

/**
 * The employer side of applications (M5 sprint 2): the applicant list, one applicant
 * with what they sent, and moving them through the pipeline. Every query is scoped by
 * the organization ID from the route, which the org permissions guard has checked.
 */
@Injectable()
export class OrgApplicationsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  async list(
    orgId: string,
    query: {
      jobId?: string | undefined;
      status?: ApplicationStatus | undefined;
      limit: number;
      cursor?: string | undefined;
    },
  ) {
    const scope = { organizationId: orgId, ...(query.jobId ? { listingId: query.jobId } : {}) };
    const [rows, groups] = await Promise.all([
      this.prisma.application.findMany({
        where: { ...scope, ...(query.status ? { status: query.status } : {}) },
        select: {
          id: true,
          status: true,
          submittedAt: true,
          matchScore: true,
          coverNote: true,
          resumeDocumentId: true,
          profileSnapshot: true,
          listing: { select: { id: true, title: true } },
        },
        orderBy: { id: 'desc' },
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      }),
      this.prisma.application.groupBy({ by: ['status'], where: scope, _count: true }),
    ]);
    const page = rows.slice(0, query.limit);
    const counts = Object.fromEntries(groups.map((g) => [g.status, g._count]));
    return {
      data: page.map((r) => {
        const s = r.profileSnapshot as Snapshot;
        const withdrawn = r.status === 'withdrawn';
        return {
          id: r.id,
          status: r.status,
          submittedAt: r.submittedAt,
          matchScore: r.matchScore,
          coverNote: withdrawn ? null : r.coverNote,
          hasResume: !withdrawn && Boolean(r.resumeDocumentId),
          job: r.listing,
          candidate: {
            fullName: s.fullName ?? 'Candidate',
            headline: s.headline ?? null,
            area: s.area ?? null,
            totalExperienceMonths: s.totalExperienceMonths ?? 0,
            skills: (s.skills ?? []).slice(0, 5).map((k) => k.name),
          },
        };
      }),
      meta: { nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null, counts },
    };
  }

  /**
   * One application with the profile the candidate sent. Opening a new application
   * moves it to "reviewing" so the candidate sees it was looked at. Every view is
   * audited because it shows contact details; a withdrawn application hides them.
   */
  async get(orgId: string, id: string, userId: string, meta: RequestMeta) {
    const app = await this.prisma.application.findFirst({
      where: { id, organizationId: orgId },
      select: { id: true, status: true },
    });
    if (!app) throw notFound('Application not found.');
    await this.prisma.$transaction(async (tx) => {
      if (app.status === 'submitted') {
        const moved = await tx.application.updateMany({
          where: { id, status: 'submitted' },
          data: { status: 'reviewing' },
        });
        if (moved.count === 1) {
          await tx.applicationEvent.create({
            data: {
              organizationId: orgId,
              applicationId: id,
              type: 'viewed',
              fromStatus: 'submitted',
              toStatus: 'reviewing',
              actorUserId: userId,
            },
          });
        }
      }
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_APPLICATION_VIEWED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'application',
          targetId: id,
        },
        meta,
        tx,
      );
    });
    return this.detail(orgId, id);
  }

  private async detail(orgId: string, id: string) {
    const row = await this.prisma.application.findFirstOrThrow({
      where: { id, organizationId: orgId },
      select: {
        id: true,
        status: true,
        coverNote: true,
        matchScore: true,
        submittedAt: true,
        withdrawnAt: true,
        profileSnapshot: true,
        resume: { select: { fileName: true, sizeBytes: true, status: true } },
        listing: { select: { id: true, title: true, status: true } },
        events: {
          select: {
            type: true,
            fromStatus: true,
            toStatus: true,
            createdAt: true,
            actor: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    const withdrawn = row.status === 'withdrawn';
    const snapshot = row.profileSnapshot as Snapshot;
    return {
      id: row.id,
      status: row.status,
      coverNote: withdrawn ? null : row.coverNote,
      matchScore: row.matchScore,
      submittedAt: row.submittedAt,
      withdrawnAt: row.withdrawnAt,
      job: row.listing,
      profile: { ...snapshot, contact: withdrawn ? null : (snapshot.contact ?? null) },
      resume:
        !withdrawn && row.resume && row.resume.status === 'ready'
          ? { fileName: row.resume.fileName, sizeBytes: row.resume.sizeBytes }
          : null,
      events: row.events.map((e) => ({
        type: e.type,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        createdAt: e.createdAt,
        actorName: e.actor?.fullName ?? null,
      })),
    };
  }

  /** A short-lived link to the resume sent with the application. */
  async resumeUrl(orgId: string, id: string) {
    const app = await this.prisma.application.findFirst({
      where: { id, organizationId: orgId, status: { not: 'withdrawn' } },
      select: { resume: { select: { storageKey: true, fileName: true, status: true } } },
    });
    if (!app?.resume || app.resume.status !== 'ready') throw notFound('No resume was sent.');
    return { url: await this.storage.downloadUrl(app.resume.storageKey, app.resume.fileName) };
  }

  async move(
    orgId: string,
    id: string,
    status: 'reviewing' | 'shortlisted' | 'rejected' | 'hired',
    userId: string,
    meta: RequestMeta,
  ) {
    const app = await this.prisma.application.findFirst({
      where: { id, organizationId: orgId },
      select: { status: true },
    });
    if (!app) throw notFound('Application not found.');
    if (app.status === 'withdrawn') throw conflict('The candidate withdrew this application.');
    if (app.status === status) return this.detail(orgId, id);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.application.updateMany({
        where: { id, status: app.status },
        data: { status },
      });
      if (updated.count !== 1) throw conflict('The application changed. Reload and try again.');
      await tx.applicationEvent.create({
        data: {
          organizationId: orgId,
          applicationId: id,
          type: 'moved',
          fromStatus: app.status,
          toStatus: status,
          actorUserId: userId,
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.APPLICATION_MOVED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'application',
          targetId: id,
          metadata: { from: app.status, to: status },
        },
        meta,
        tx,
      );
    });
    return this.detail(orgId, id);
  }
}

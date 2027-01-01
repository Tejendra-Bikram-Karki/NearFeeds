import { Inject, Injectable } from '@nestjs/common';
import {
  APPLICATION_FINAL_STATUSES,
  AUDIT_ACTIONS,
  type ApplicationStatus,
  NOTIFICATION_TYPES,
  ORGANIZATION_PERMISSIONS,
  RATE_LIMITS,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import type { ApplyInput } from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { badRequest, conflict, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';
import { DiscoveryService } from '../jobs/discovery.service';
import { effectiveStatus } from '../jobs/jobs.service';
import { readQuestions, scoreAnswers } from '../jobs/screening';
import { NotificationsService } from '../notifications/notifications.service';
import { CandidateService } from '../talent/candidate.service';

const MINE_SELECT = {
  id: true,
  status: true,
  coverNote: true,
  matchScore: true,
  submittedAt: true,
  withdrawnAt: true,
  updatedAt: true,
  resume: { select: { fileName: true } },
  interviews: {
    where: { status: 'scheduled' },
    select: {
      scheduledAt: true,
      durationMinutes: true,
      mode: true,
      location: true,
      messageToCandidate: true,
    },
    take: 1,
  },
  listing: {
    select: {
      id: true,
      title: true,
      status: true,
      expiresAt: true,
      organization: { select: { name: true, slug: true, verification: true } },
      branch: {
        select: { name: true, location: { select: { municipality: true, district: true } } },
      },
      job: { select: { employmentType: true, workMode: true } },
    },
  },
} as const satisfies Prisma.ApplicationSelect;

/** History entries the candidate sees: status changes, never team notes or hand-offs. */
const CANDIDATE_EVENT_TYPES = [
  'submitted',
  'resubmitted',
  'withdrawn',
  'viewed',
  'moved',
  'interview_scheduled',
  'interview_completed',
  'interview_cancelled',
] as const;

type MineRow = Prisma.ApplicationGetPayload<{ select: typeof MINE_SELECT }>;

/** The candidate's view of one of their applications. */
function shapeMine(row: MineRow) {
  const { listing, resume, interviews, ...rest } = row;
  const area = listing.branch?.location
    ? [listing.branch.location.municipality, listing.branch.location.district]
        .filter(Boolean)
        .join(', ')
    : null;
  return {
    ...rest,
    // "On hold" is an internal stage: the candidate sees it as still being reviewed.
    status: row.status === 'on_hold' ? ('screening' as const) : row.status,
    resumeFileName: resume?.fileName ?? null,
    nextInterview: interviews[0] ?? null,
    canWithdraw: !APPLICATION_FINAL_STATUSES.includes(row.status as ApplicationStatus),
    job: {
      id: listing.id,
      title: listing.title,
      displayStatus: effectiveStatus(listing),
      employmentType: listing.job?.employmentType ?? null,
      workMode: listing.job?.workMode ?? null,
      area,
      organization: listing.organization,
    },
  };
}

/**
 * Candidates applying to jobs (M5, first slice). The employer side of the pipeline
 * reads the same rows in the next slice.
 */
@Injectable()
export class ApplicationsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly candidates: CandidateService,
    private readonly discovery: DiscoveryService,
    private readonly audit: AuditService,
    private readonly rateLimits: RateLimitService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Applies to a live job. Applying twice returns the first application (the unique
   * job-and-candidate pair makes it idempotent); after withdrawing, applying again
   * sends a fresh snapshot on the same application.
   */
  async apply(userId: string, jobId: string, input: ApplyInput, meta: RequestMeta) {
    const listing = await this.prisma.listing.findFirst({
      where: {
        id: jobId,
        status: 'published',
        expiresAt: { gt: new Date() },
        organization: { status: 'active' },
        job: { isNot: null },
      },
      select: {
        id: true,
        organizationId: true,
        title: true,
        job: { select: { screeningQuestions: true } },
        imported: { select: { sourceName: true } },
      },
    });
    if (!listing) throw notFound('This job is not taking applications.');
    if (listing.imported) {
      throw badRequest(`Apply for this job on ${listing.imported.sourceName}.`);
    }

    const existing = await this.prisma.application.findUnique({
      where: { listingId_userId: { listingId: jobId, userId } },
      select: { id: true, status: true },
    });
    if (existing && existing.status !== 'withdrawn') {
      return { created: false, application: await this.getMine(userId, existing.id) };
    }

    await this.rateLimits.consume('apply', userId, RATE_LIMITS.APPLY_PER_USER);
    const profile = await this.prisma.candidateProfile.findUnique({
      where: { userId },
      select: { id: true, headline: true, resumeDocumentId: true },
    });
    if (!profile?.headline) {
      throw badRequest('Add a headline to your profile before applying.');
    }
    const screening = scoreAnswers(readQuestions(listing.job?.screeningQuestions), input.answers);
    const snapshot = await this.candidates.applicationSnapshot(userId);
    const match = await this.discovery.matchForJob(jobId, userId).catch(() => null);
    const data = {
      status: 'submitted' as const,
      coverNote: input.coverNote,
      profileSnapshot: snapshot as unknown as Prisma.InputJsonValue,
      resumeDocumentId: profile.resumeDocumentId,
      matchScore: match ? Math.round(match.score) : null,
      matchAlgorithmVersion: match?.algorithmVersion ?? null,
      submittedAt: new Date(),
      withdrawnAt: null,
      screeningAnswers: screening.snapshot
        ? (screening.snapshot as unknown as Prisma.InputJsonValue)
        : Prisma.DbNull,
      screeningPassed: screening.passed,
    };

    let id: string;
    try {
      id = await this.prisma.$transaction(async (tx) => {
        const app = existing
          ? await tx.application.update({ where: { id: existing.id }, data, select: { id: true } })
          : await tx.application.create({
              data: {
                ...data,
                organizationId: listing.organizationId,
                listingId: listing.id,
                candidateProfileId: profile.id,
                userId,
              },
              select: { id: true },
            });
        await tx.applicationEvent.create({
          data: {
            organizationId: listing.organizationId,
            applicationId: app.id,
            type: existing ? 'resubmitted' : 'submitted',
            fromStatus: existing ? 'withdrawn' : null,
            toStatus: 'submitted',
            actorUserId: userId,
          },
        });
        await this.audit.record(
          {
            action: AUDIT_ACTIONS.APPLICATION_SUBMITTED,
            actorUserId: userId,
            organizationId: listing.organizationId,
            targetType: 'application',
            targetId: app.id,
          },
          meta,
          tx,
        );
        const managers = await this.notifications.membersWith(
          listing.organizationId,
          ORGANIZATION_PERMISSIONS.APPLICATIONS_MANAGE,
          tx,
        );
        await this.notifications.notify(
          managers.filter((m) => m !== userId),
          {
            type: NOTIFICATION_TYPES.APPLICATION_RECEIVED,
            title: `New applicant for ${listing.title}`,
            body: `${snapshot.fullName} applied${data.matchScore !== null ? ` (${data.matchScore}% match)` : ''}. Open the application to start screening.`,
            link: `/employer/${listing.organizationId}/applicants/${app.id}`,
            email: true,
          },
          tx,
        );
        return app.id;
      });
    } catch (e) {
      // A parallel request created it first: return that one.
      if ((e as { code?: string } | null)?.code === 'P2002') {
        const first = await this.prisma.application.findUniqueOrThrow({
          where: { listingId_userId: { listingId: jobId, userId } },
          select: { id: true },
        });
        return { created: false, application: await this.getMine(userId, first.id) };
      }
      throw e;
    }
    return { created: true, application: await this.getMine(userId, id) };
  }

  async listMine(userId: string, limit = 20, cursor?: string) {
    const rows = await this.prisma.application.findMany({
      where: { userId },
      select: MINE_SELECT,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    return {
      data: page.map(shapeMine),
      meta: { nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null },
    };
  }

  async getMine(userId: string, id: string) {
    const row = await this.prisma.application.findFirst({
      where: { id, userId },
      select: {
        ...MINE_SELECT,
        events: {
          where: { type: { in: [...CANDIDATE_EVENT_TYPES] } },
          select: { type: true, toStatus: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!row) throw notFound('Application not found.');
    const { events, ...rest } = row;
    return {
      ...shapeMine(rest),
      // Team notes, hand-offs and internal stages stay inside the employer's team.
      events: events.filter((e) => e.toStatus !== 'on_hold' && (e.toStatus || e.type !== 'moved')),
    };
  }

  /** My application for a job, or null (for the job page). */
  async mineForJob(userId: string, jobId: string) {
    const row = await this.prisma.application.findUnique({
      where: { listingId_userId: { listingId: jobId, userId } },
      select: { id: true },
    });
    return row ? this.getMine(userId, row.id) : null;
  }

  async withdraw(userId: string, id: string, meta: RequestMeta) {
    const app = await this.prisma.application.findFirst({
      where: { id, userId },
      select: {
        id: true,
        status: true,
        organizationId: true,
        assigneeMemberId: true,
        profileSnapshot: true,
        listing: { select: { title: true } },
      },
    });
    if (!app) throw notFound('Application not found.');
    if (APPLICATION_FINAL_STATUSES.includes(app.status as ApplicationStatus)) {
      throw conflict('This application can no longer be withdrawn.');
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.application.updateMany({
        where: { id, status: app.status },
        data: { status: 'withdrawn', withdrawnAt: new Date() },
      });
      if (updated.count !== 1) throw conflict('The application changed. Reload and try again.');
      await tx.interview.updateMany({
        where: { applicationId: id, status: 'scheduled' },
        data: { status: 'cancelled', cancelledAt: new Date() },
      });
      await tx.applicationEvent.create({
        data: {
          organizationId: app.organizationId,
          applicationId: id,
          type: 'withdrawn',
          fromStatus: app.status,
          toStatus: 'withdrawn',
          actorUserId: userId,
        },
      });
      const assignee = await this.notifications.memberUser(app.assigneeMemberId, tx);
      if (assignee) {
        const name = (app.profileSnapshot as { fullName?: string }).fullName ?? 'A candidate';
        await this.notifications.notify(
          [assignee],
          {
            type: NOTIFICATION_TYPES.APPLICATION_WITHDRAWN,
            title: `${name} withdrew their application`,
            body: `${name} withdrew from ${app.listing.title}. Any upcoming interview was cancelled.`,
            link: `/employer/${app.organizationId}/applicants/${id}`,
          },
          tx,
        );
      }
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.APPLICATION_WITHDRAWN,
          actorUserId: userId,
          organizationId: app.organizationId,
          targetType: 'application',
          targetId: id,
        },
        meta,
        tx,
      );
    });
    return this.getMine(userId, id);
  }
}

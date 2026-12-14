import { Inject, Injectable } from '@nestjs/common';
import {
  APPLICATION_FINAL_STATUSES,
  AUDIT_ACTIONS,
  type ApplicationStatus,
  type EmployerApplicationStatus,
  ORGANIZATION_PERMISSIONS as O,
} from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import type { InterviewScheduleInput, InterviewUpdateInput } from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';
import { StorageService } from '../infrastructure/storage.service';
import type { OrgAccess } from '../organizations/org-access.service';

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

type Tx = Prisma.TransactionClient;

/** Permissions that make a teammate someone an application can be handed to. */
const ASSIGNABLE_PERMISSIONS = [O.APPLICATIONS_MANAGE, O.INTERVIEWS_FEEDBACK_WRITE] as const;

const has = (access: OrgAccess, p: string) =>
  access.permissions.has(p as Parameters<OrgAccess['permissions']['has']>[0]);

/**
 * The employer side of applications: the applicant list, one applicant with what they
 * sent, moving them through the hiring stages, handing them to teammates, team notes and
 * interviews. Every query is scoped by the organization ID from the route, which the org
 * permissions guard has checked.
 *
 * Who sees what: members with applications.read see every application. Anyone else
 * (an interviewer, say) sees only the applications assigned to them or that they
 * interview for. Contact details and the resume follow the candidate permissions.
 */
@Injectable()
export class OrgApplicationsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  // --- Reading ------------------------------------------------------------------------

  /** Applications the member may see when they cannot read them all. */
  private mineWhere(access: OrgAccess): Prisma.ApplicationWhereInput {
    return {
      OR: [
        { assigneeMemberId: access.memberId },
        {
          interviews: {
            some: { interviewerMemberId: access.memberId, status: { not: 'cancelled' } },
          },
        },
      ],
    };
  }

  async list(
    access: OrgAccess,
    query: {
      jobId?: string | undefined;
      status?: ApplicationStatus | undefined;
      assigned?: 'me' | undefined;
      limit: number;
      cursor?: string | undefined;
    },
  ) {
    const onlyMine = query.assigned === 'me' || !has(access, O.APPLICATIONS_READ);
    const scope: Prisma.ApplicationWhereInput = {
      organizationId: access.organizationId,
      ...(query.jobId ? { listingId: query.jobId } : {}),
      ...(onlyMine ? this.mineWhere(access) : {}),
    };
    const [rows, groups, mine] = await Promise.all([
      this.prisma.application.findMany({
        where: { ...scope, ...(query.status ? { status: query.status } : {}) },
        select: {
          id: true,
          status: true,
          submittedAt: true,
          updatedAt: true,
          matchScore: true,
          coverNote: true,
          resumeDocumentId: true,
          profileSnapshot: true,
          listing: { select: { id: true, title: true } },
          assignee: { select: { id: true, user: { select: { fullName: true } } } },
          interviews: {
            where: { status: 'scheduled' },
            select: { scheduledAt: true, mode: true },
            take: 1,
          },
        },
        orderBy: { id: 'desc' },
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      }),
      this.prisma.application.groupBy({ by: ['status'], where: scope, _count: true }),
      this.prisma.application.count({
        where: {
          organizationId: access.organizationId,
          assigneeMemberId: access.memberId,
          status: { notIn: [...APPLICATION_FINAL_STATUSES] },
        },
      }),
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
          updatedAt: r.updatedAt,
          matchScore: r.matchScore,
          coverNote: withdrawn ? null : r.coverNote,
          hasResume: !withdrawn && Boolean(r.resumeDocumentId),
          job: r.listing,
          assignee: r.assignee ? { memberId: r.assignee.id, name: r.assignee.user.fullName } : null,
          nextInterview: r.interviews[0] ?? null,
          candidate: {
            fullName: s.fullName ?? 'Candidate',
            headline: s.headline ?? null,
            area: s.area ?? null,
            totalExperienceMonths: s.totalExperienceMonths ?? 0,
            skills: (s.skills ?? []).slice(0, 5).map((k) => k.name),
          },
        };
      }),
      meta: {
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
        counts,
        assignedToMe: mine,
        onlyMine,
      },
    };
  }

  /** Loads an application the member may see, or answers 404 as if it did not exist. */
  private async visible(access: OrgAccess, id: string) {
    const app = await this.prisma.application.findFirst({
      where: {
        id,
        organizationId: access.organizationId,
        ...(has(access, O.APPLICATIONS_READ) ? {} : this.mineWhere(access)),
      },
      select: { id: true, status: true, assigneeMemberId: true },
    });
    if (!app) throw notFound('Application not found.');
    return app;
  }

  /**
   * One application with the profile the candidate sent. Opening a new application
   * moves it to "screening" so the candidate sees it was looked at. Every view is
   * audited because it shows contact details; a withdrawn application hides them.
   */
  async get(access: OrgAccess, id: string, userId: string, meta: RequestMeta) {
    if (!has(access, O.CANDIDATES_PROFILE_VIEW)) {
      throw forbidden('Your role can see the pipeline but not candidate details.');
    }
    const app = await this.visible(access, id);
    await this.prisma.$transaction(async (tx) => {
      if (app.status === 'submitted' && has(access, O.APPLICATIONS_MANAGE)) {
        const moved = await tx.application.updateMany({
          where: { id, status: 'submitted' },
          data: { status: 'screening' },
        });
        if (moved.count === 1) {
          await this.event(tx, access, id, userId, {
            type: 'viewed',
            fromStatus: 'submitted',
            toStatus: 'screening',
          });
        }
      }
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_APPLICATION_VIEWED,
          actorUserId: userId,
          organizationId: access.organizationId,
          targetType: 'application',
          targetId: id,
        },
        meta,
        tx,
      );
    });
    return this.detail(access, id);
  }

  private async detail(access: OrgAccess, id: string) {
    const row = await this.prisma.application.findFirstOrThrow({
      where: { id, organizationId: access.organizationId },
      select: {
        id: true,
        status: true,
        coverNote: true,
        matchScore: true,
        submittedAt: true,
        withdrawnAt: true,
        profileSnapshot: true,
        assigneeMemberId: true,
        assignee: { select: { id: true, user: { select: { fullName: true } } } },
        resume: { select: { fileName: true, sizeBytes: true, status: true } },
        listing: { select: { id: true, title: true, status: true } },
        events: {
          select: {
            id: true,
            type: true,
            fromStatus: true,
            toStatus: true,
            note: true,
            metadata: true,
            createdAt: true,
            actor: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
        interviews: {
          select: {
            id: true,
            scheduledAt: true,
            durationMinutes: true,
            mode: true,
            location: true,
            messageToCandidate: true,
            status: true,
            recommendation: true,
            feedback: true,
            completedAt: true,
            interviewerMemberId: true,
            interviewer: { select: { user: { select: { fullName: true } } } },
          },
          orderBy: { scheduledAt: 'desc' },
        },
      },
    });
    const withdrawn = row.status === 'withdrawn';
    const snapshot = row.profileSnapshot as Snapshot;
    const manage = has(access, O.APPLICATIONS_MANAGE);
    const isAssignee = row.assigneeMemberId === access.memberId;
    const readFeedback = has(access, O.INTERVIEWS_FEEDBACK_READ);
    const final = APPLICATION_FINAL_STATUSES.includes(row.status);
    return {
      id: row.id,
      status: row.status,
      coverNote: withdrawn ? null : row.coverNote,
      matchScore: row.matchScore,
      submittedAt: row.submittedAt,
      withdrawnAt: row.withdrawnAt,
      job: row.listing,
      assignee: row.assignee
        ? { memberId: row.assignee.id, name: row.assignee.user.fullName }
        : null,
      profile: { ...snapshot, contact: withdrawn ? null : (snapshot.contact ?? null) },
      resume:
        !withdrawn &&
        has(access, O.CANDIDATES_RESUME_VIEW) &&
        row.resume &&
        row.resume.status === 'ready'
          ? { fileName: row.resume.fileName, sizeBytes: row.resume.sizeBytes }
          : null,
      interviews: row.interviews.map((i) => {
        const mine = i.interviewerMemberId === access.memberId;
        const showFeedback = readFeedback || mine;
        return {
          id: i.id,
          scheduledAt: i.scheduledAt,
          durationMinutes: i.durationMinutes,
          mode: i.mode,
          location: i.location,
          messageToCandidate: i.messageToCandidate,
          status: i.status,
          completedAt: i.completedAt,
          interviewer: i.interviewer
            ? { memberId: i.interviewerMemberId, name: i.interviewer.user.fullName }
            : null,
          recommendation: showFeedback ? i.recommendation : null,
          feedback: showFeedback ? i.feedback : null,
          canComplete: i.status === 'scheduled' && !withdrawn && (mine || manage),
          canCancel:
            i.status === 'scheduled' &&
            !withdrawn &&
            (manage || has(access, O.INTERVIEWS_SCHEDULE)),
        };
      }),
      events: row.events.map((e) => ({
        id: e.id,
        type: e.type,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        note: e.note,
        metadata: e.metadata,
        createdAt: e.createdAt,
        actorName: e.actor?.fullName ?? null,
      })),
      can: {
        move: manage && !withdrawn,
        assign: !withdrawn && (manage || isAssignee),
        note: has(access, O.NOTES_MANAGE),
        schedule:
          !withdrawn &&
          !final &&
          has(access, O.INTERVIEWS_SCHEDULE) &&
          !row.interviews.some((i) => i.status === 'scheduled'),
      },
    };
  }

  /** A short-lived link to the resume sent with the application. */
  async resumeUrl(access: OrgAccess, id: string) {
    if (!has(access, O.CANDIDATES_RESUME_VIEW)) {
      throw forbidden('Your role cannot open resumes.');
    }
    await this.visible(access, id);
    const app = await this.prisma.application.findFirst({
      where: { id, organizationId: access.organizationId, status: { not: 'withdrawn' } },
      select: { resume: { select: { storageKey: true, fileName: true, status: true } } },
    });
    if (!app?.resume || app.resume.status !== 'ready') throw notFound('No resume was sent.');
    return { url: await this.storage.downloadUrl(app.resume.storageKey, app.resume.fileName) };
  }

  /** Teammates an application can be handed to or who can run an interview. */
  async assignees(access: OrgAccess) {
    const members = await this.prisma.organizationMember.findMany({
      where: {
        organizationId: access.organizationId,
        status: 'active',
        roles: {
          some: {
            role: { permissions: { some: { permissionKey: { in: [...ASSIGNABLE_PERMISSIONS] } } } },
          },
        },
      },
      select: {
        id: true,
        title: true,
        user: { select: { fullName: true } },
        roles: { select: { role: { select: { name: true } } } },
      },
      orderBy: { joinedAt: 'asc' },
    });
    return members.map((m) => ({
      memberId: m.id,
      name: m.user.fullName,
      title: m.title,
      roles: m.roles.map((r) => r.role.name),
      isMe: m.id === access.memberId,
    }));
  }

  // --- Changing -----------------------------------------------------------------------

  private async event(
    tx: Tx,
    access: OrgAccess,
    applicationId: string,
    userId: string,
    e: {
      type: string;
      fromStatus?: ApplicationStatus | null;
      toStatus?: ApplicationStatus | null;
      note?: string | null;
      metadata?: Prisma.InputJsonValue;
    },
  ) {
    await tx.applicationEvent.create({
      data: {
        organizationId: access.organizationId,
        applicationId,
        actorUserId: userId,
        type: e.type,
        fromStatus: e.fromStatus ?? null,
        toStatus: e.toStatus ?? null,
        note: e.note ?? null,
        ...(e.metadata !== undefined ? { metadata: e.metadata } : {}),
      },
    });
  }

  /** Sets the status only if nobody changed it since it was read. */
  private async setStatus(tx: Tx, id: string, from: ApplicationStatus, to: ApplicationStatus) {
    const updated = await tx.application.updateMany({
      where: { id, status: from },
      data: { status: to },
    });
    if (updated.count !== 1) throw conflict('The application changed. Reload and try again.');
  }

  async move(
    access: OrgAccess,
    id: string,
    input: { status: EmployerApplicationStatus; note: string | null },
    userId: string,
    meta: RequestMeta,
  ) {
    const app = await this.visible(access, id);
    if (app.status === 'withdrawn') throw conflict('The candidate withdrew this application.');
    if (app.status === input.status && !input.note) return this.detail(access, id);
    await this.prisma.$transaction(async (tx) => {
      if (app.status !== input.status) {
        await this.setStatus(tx, id, app.status, input.status);
        // Leaving the interview stage for anything but "interviewed" calls the interview off.
        if (input.status !== 'interviewed') {
          await tx.interview.updateMany({
            where: {
              applicationId: id,
              organizationId: access.organizationId,
              status: 'scheduled',
            },
            data: { status: 'cancelled', cancelledAt: new Date() },
          });
        }
      }
      await this.event(tx, access, id, userId, {
        type: app.status === input.status ? 'note' : 'moved',
        fromStatus: app.status === input.status ? null : app.status,
        toStatus: app.status === input.status ? null : input.status,
        note: input.note,
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.APPLICATION_MOVED,
          actorUserId: userId,
          organizationId: access.organizationId,
          targetType: 'application',
          targetId: id,
          metadata: { from: app.status, to: input.status },
        },
        meta,
        tx,
      );
    });
    return this.detail(access, id);
  }

  /** Checks a member can take an application or run an interview. */
  private async assignableMember(access: OrgAccess, memberId: string) {
    const member = await this.prisma.organizationMember.findFirst({
      where: {
        id: memberId,
        organizationId: access.organizationId,
        status: 'active',
        roles: {
          some: {
            role: { permissions: { some: { permissionKey: { in: [...ASSIGNABLE_PERMISSIONS] } } } },
          },
        },
      },
      select: { id: true, user: { select: { fullName: true } } },
    });
    if (!member) {
      throw badRequest('Pick a teammate who can review applications or run interviews.');
    }
    return member;
  }

  /**
   * Hands the application to a teammate. Anyone who manages applications can assign;
   * the current assignee can pass it on (HR screens, then hands it to the interviewer).
   */
  async assign(
    access: OrgAccess,
    id: string,
    input: { memberId: string | null; note: string | null },
    userId: string,
    meta: RequestMeta,
  ) {
    const app = await this.visible(access, id);
    if (!has(access, O.APPLICATIONS_MANAGE) && app.assigneeMemberId !== access.memberId) {
      throw forbidden('Only the assigned teammate or a hiring manager can hand this on.');
    }
    if (app.status === 'withdrawn') throw conflict('The candidate withdrew this application.');
    if (app.assigneeMemberId === input.memberId) return this.detail(access, id);
    const member = input.memberId ? await this.assignableMember(access, input.memberId) : null;
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.application.updateMany({
        where: { id, assigneeMemberId: app.assigneeMemberId },
        data: { assigneeMemberId: member?.id ?? null },
      });
      if (updated.count !== 1) throw conflict('The application changed. Reload and try again.');
      await this.event(tx, access, id, userId, {
        type: member ? 'assigned' : 'unassigned',
        note: input.note,
        metadata: member ? { memberId: member.id, name: member.user.fullName } : {},
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.APPLICATION_ASSIGNED,
          actorUserId: userId,
          organizationId: access.organizationId,
          targetType: 'application',
          targetId: id,
          metadata: { from: app.assigneeMemberId, to: member?.id ?? null },
        },
        meta,
        tx,
      );
    });
    return this.detail(access, id);
  }

  /** A private team note. */
  async addNote(access: OrgAccess, id: string, note: string, userId: string, meta: RequestMeta) {
    await this.visible(access, id);
    await this.prisma.$transaction(async (tx) => {
      await this.event(tx, access, id, userId, { type: 'note', note });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.APPLICATION_NOTE_ADDED,
          actorUserId: userId,
          organizationId: access.organizationId,
          targetType: 'application',
          targetId: id,
        },
        meta,
        tx,
      );
    });
    return this.detail(access, id);
  }

  /**
   * Schedules an interview: the application moves to "interview scheduled" and is handed
   * to the interviewer. The candidate sees the time, the mode and the place or link.
   */
  async scheduleInterview(
    access: OrgAccess,
    id: string,
    input: InterviewScheduleInput,
    userId: string,
    meta: RequestMeta,
  ) {
    const app = await this.visible(access, id);
    if (app.status === 'withdrawn') throw conflict('The candidate withdrew this application.');
    if (APPLICATION_FINAL_STATUSES.includes(app.status)) {
      throw conflict('Move the application back into the pipeline before scheduling.');
    }
    const interviewer = await this.assignableMember(access, input.interviewerMemberId);
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.interview.count({
        where: { applicationId: id, organizationId: access.organizationId, status: 'scheduled' },
      });
      if (existing) throw conflict('An interview is already scheduled. Cancel it first.');
      const interview = await tx.interview.create({
        data: {
          organizationId: access.organizationId,
          applicationId: id,
          scheduledAt: new Date(input.scheduledAt),
          durationMinutes: input.durationMinutes,
          mode: input.mode,
          location: input.location,
          messageToCandidate: input.messageToCandidate,
          interviewerMemberId: interviewer.id,
          createdById: userId,
        },
        select: { id: true },
      });
      const updated = await tx.application.updateMany({
        where: { id, status: app.status },
        data: { status: 'interview_scheduled', assigneeMemberId: interviewer.id },
      });
      if (updated.count !== 1) throw conflict('The application changed. Reload and try again.');
      await this.event(tx, access, id, userId, {
        type: 'interview_scheduled',
        fromStatus: app.status === 'interview_scheduled' ? null : app.status,
        toStatus: app.status === 'interview_scheduled' ? null : 'interview_scheduled',
        metadata: {
          interviewId: interview.id,
          scheduledAt: input.scheduledAt,
          mode: input.mode,
          interviewer: interviewer.user.fullName,
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.INTERVIEW_SCHEDULED,
          actorUserId: userId,
          organizationId: access.organizationId,
          targetType: 'application',
          targetId: id,
          metadata: { interviewId: interview.id, interviewer: interviewer.id },
        },
        meta,
        tx,
      );
    });
    return this.detail(access, id);
  }

  /**
   * Completing an interview records the interviewer's feedback, moves the application to
   * "interviewed" and hands it back to whoever scheduled it. Cancelling sends it back to
   * "shortlisted".
   */
  async updateInterview(
    access: OrgAccess,
    id: string,
    interviewId: string,
    input: InterviewUpdateInput,
    userId: string,
    meta: RequestMeta,
  ) {
    const app = await this.visible(access, id);
    const interview = await this.prisma.interview.findFirst({
      where: { id: interviewId, applicationId: id, organizationId: access.organizationId },
      select: { status: true, interviewerMemberId: true, createdById: true },
    });
    if (!interview) throw notFound('Interview not found.');
    if (interview.status !== 'scheduled') throw conflict('This interview is already closed.');
    const manage = has(access, O.APPLICATIONS_MANAGE);
    if (
      input.action === 'complete' &&
      !manage &&
      interview.interviewerMemberId !== access.memberId
    ) {
      throw forbidden('Only the interviewer or a hiring manager can record feedback.');
    }
    if (input.action === 'cancel' && !manage && !has(access, O.INTERVIEWS_SCHEDULE)) {
      throw forbidden('Your role cannot cancel interviews.');
    }
    const scheduler = interview.createdById
      ? await this.prisma.organizationMember.findFirst({
          where: {
            organizationId: access.organizationId,
            userId: interview.createdById,
            status: 'active',
          },
          select: { id: true },
        })
      : null;

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const closed = await tx.interview.updateMany({
        where: { id: interviewId, status: 'scheduled' },
        data:
          input.action === 'complete'
            ? {
                status: 'completed',
                completedAt: now,
                recommendation: input.recommendation,
                feedback: input.feedback,
              }
            : { status: 'cancelled', cancelledAt: now },
      });
      if (closed.count !== 1) throw conflict('This interview is already closed.');
      const next: ApplicationStatus | null =
        app.status !== 'interview_scheduled'
          ? null
          : input.action === 'complete'
            ? 'interviewed'
            : 'shortlisted';
      if (next) {
        await tx.application.updateMany({
          where: { id, status: app.status },
          data: {
            status: next,
            ...(input.action === 'complete' && scheduler ? { assigneeMemberId: scheduler.id } : {}),
          },
        });
      }
      await this.event(tx, access, id, userId, {
        type: input.action === 'complete' ? 'interview_completed' : 'interview_cancelled',
        fromStatus: next ? app.status : null,
        toStatus: next,
        // Feedback stays on the interview, where only feedback readers see it.
        note: input.action === 'cancel' ? input.reason : null,
        metadata:
          input.action === 'complete'
            ? { interviewId, recommendation: input.recommendation }
            : { interviewId },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.INTERVIEW_UPDATED,
          actorUserId: userId,
          organizationId: access.organizationId,
          targetType: 'application',
          targetId: id,
          metadata: { interviewId, action: input.action },
        },
        meta,
        tx,
      );
    });
    return this.detail(access, id);
  }
}

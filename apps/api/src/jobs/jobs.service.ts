import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_ACTIONS, currencyForCountry, JOB_IMPORT_ORG_SLUG } from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import { checkSectorFieldValues, type jobSchema } from '@nearfeeds/validation';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import { fieldDetails } from '../listings/listings.service';
import { badRequest, conflict, invalid, notFound } from '../common/errors';
import { sectorFields } from '../sectors/sectors.service';
import type { RequestMeta } from '../common/request-context';
import { LOCATION_SUMMARY_SELECT } from '../geo/location.service';
import { PRISMA } from '../infrastructure/database.module';
import { withImportedEmployer } from './discovery.service';
import { publicQuestions, readQuestions, storeQuestions } from './screening';

type JobInput = z.output<typeof jobSchema>;
type Tx = Prisma.TransactionClient;

export const JOB_SELECT = {
  id: true,
  organizationId: true,
  title: true,
  description: true,
  status: true,
  moderationReason: true,
  lifetimeDays: true,
  publishedAt: true,
  expiresAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  paidAt: true,
  promotionTier: true,
  promotedUntil: true,
  category: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true, location: { select: LOCATION_SUMMARY_SELECT } } },
  job: {
    select: {
      customFields: true,
      employmentType: true,
      workMode: true,
      openings: true,
      salaryMin: true,
      salaryMax: true,
      currency: true,
      salaryVisible: true,
      minExperienceYears: true,
      educationLevel: true,
      benefits: true,
      remoteCountryCode: true,
      remoteDistrict: true,
      remoteProvince: true,
      screeningQuestions: true,
      skills: {
        select: { isRequired: true, skill: { select: { id: true, name: true } } },
        orderBy: { skill: { name: 'asc' } },
      },
    },
  },
} as const satisfies Prisma.ListingSelect;

type JobRow = Prisma.ListingGetPayload<{ select: typeof JOB_SELECT }>;

/** Published jobs past their expiry date read as "expired". */
export function effectiveStatus(row: { status: string; expiresAt: Date | null }, now = new Date()) {
  return (row.status === 'published' || row.status === 'paused') &&
    row.expiresAt !== null &&
    row.expiresAt <= now
    ? 'expired'
    : row.status;
}

export function shapeJob(row: JobRow) {
  const { job, ...listing } = row;
  if (!job) throw new Error(`Listing ${row.id} has no job posting`);
  const { skills, screeningQuestions, ...posting } = job;
  return {
    ...listing,
    ...posting,
    screeningQuestions: readQuestions(screeningQuestions),
    displayStatus: effectiveStatus(row),
    requiredSkills: skills.filter((s) => s.isRequired).map((s) => s.skill),
    preferredSkills: skills.filter((s) => !s.isRequired).map((s) => s.skill),
  };
}

const MODERATED_FIELDS = ['title', 'description'] as const;

/**
 * Job postings: a listing in the Jobs sector plus its job details. Jobs from
 * Business Verified employers publish at once; others wait for a platform
 * moderator (Q3).
 */
@Injectable()
export class JobsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
  ) {}

  private async jobsSectorId(): Promise<string> {
    const sector = await this.prisma.sector.findUniqueOrThrow({ where: { slug: 'jobs' } });
    return sector.id;
  }

  /** Checks the extra fields a platform admin defined for jobs; returns the clean values. */
  private async customFields(input: JobInput): Promise<Record<string, string | number | boolean>> {
    const sector = await this.prisma.sector.findUniqueOrThrow({
      where: { slug: 'jobs' },
      select: { config: true },
    });
    const checked = checkSectorFieldValues(sectorFields(sector.config), input.fields ?? {});
    if (checked.errors.length) throw invalid('Check the highlighted fields.', checked.errors);
    return checked.values;
  }

  /** Checks the category and branch; returns the currency the salary is in. */
  private async checkRefs(orgId: string, sectorId: string, input: JobInput): Promise<string> {
    const category = await this.prisma.category.findFirst({
      where: { id: input.categoryId, sectorId, isActive: true },
    });
    if (!category) throw badRequest('Choose a category from the list.');
    if (input.workMode !== 'remote') {
      const branch = await this.prisma.branch.findFirst({
        where: { id: input.branchId!, organizationId: orgId, isActive: true },
        select: { location: { select: { countryCode: true } } },
      });
      if (!branch) throw badRequest('Choose an active branch of this organization.');
      return input.currency ?? currencyForCountry(branch.location?.countryCode);
    }
    return input.currency ?? currencyForCountry(input.remoteCountryCode);
  }

  private postingData(input: JobInput, currency: string, customFields: Record<string, unknown>) {
    const remote = input.workMode === 'remote';
    return {
      currency,
      customFields: customFields as Prisma.InputJsonObject,
      employmentType: input.employmentType,
      workMode: input.workMode,
      openings: input.openings,
      salaryMin: input.salaryMin ?? null,
      salaryMax: input.salaryMax ?? null,
      salaryVisible: input.salaryVisible,
      minExperienceYears: input.minExperienceYears ?? null,
      educationLevel: input.educationLevel ?? null,
      benefits: [...new Set(input.benefits)],
      remoteCountryCode: remote ? (input.remoteCountryCode ?? null) : null,
      remoteDistrict: remote ? (input.remoteDistrict ?? null) : null,
      remoteProvince: remote ? (input.remoteProvince ?? null) : null,
      screeningQuestions: storeQuestions(
        input.screeningQuestions,
      ) as unknown as Prisma.InputJsonValue,
    };
  }

  private async writeSkills(tx: Tx, listingId: string, input: JobInput) {
    const wanted = new Map<string, { name: string; isRequired: boolean }>();
    for (const name of input.preferredSkills)
      wanted.set(name.toLowerCase(), { name, isRequired: false });
    // A skill listed as both counts as required.
    for (const name of input.requiredSkills)
      wanted.set(name.toLowerCase(), { name, isRequired: true });
    await tx.jobSkill.deleteMany({ where: { listingId } });
    for (const s of wanted.values()) {
      const skill = await tx.skill.upsert({
        where: { name: s.name },
        create: { name: s.name, isApproved: false },
        update: {},
        select: { id: true },
      });
      await tx.jobSkill.create({
        data: { listingId, skillId: skill.id, isRequired: s.isRequired },
      });
    }
  }

  async list(orgId: string, status?: string) {
    const rows = await this.prisma.listing.findMany({
      where: {
        organizationId: orgId,
        job: { isNot: null },
        ...(status ? { status: status as never } : {}),
      },
      select: JOB_SELECT,
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });
    const counts = await this.prisma.application.groupBy({
      by: ['listingId', 'status'],
      where: { organizationId: orgId, status: { not: 'withdrawn' } },
      _count: true,
    });
    const tally = (id: string, status?: string) =>
      counts
        .filter((c) => c.listingId === id && (!status || c.status === status))
        .reduce((n, c) => n + c._count, 0);
    return rows.map((row) => ({
      ...shapeJob(row),
      applicants: tally(row.id),
      newApplicants: tally(row.id, 'submitted'),
    }));
  }

  async get(orgId: string, jobId: string) {
    const row = await this.prisma.listing.findFirst({
      where: { id: jobId, organizationId: orgId, job: { isNot: null } },
      select: JOB_SELECT,
    });
    if (!row) throw notFound('Job not found.');
    return shapeJob(row);
  }

  async create(orgId: string, userId: string, input: JobInput, meta: RequestMeta) {
    const sectorId = await this.jobsSectorId();
    const currency = await this.checkRefs(orgId, sectorId, input);
    const fields = await this.customFields(input);
    const id = await this.prisma.$transaction(async (tx) => {
      const listing = await tx.listing.create({
        data: {
          sectorId,
          organizationId: orgId,
          branchId: input.workMode === 'remote' ? null : input.branchId!,
          categoryId: input.categoryId,
          createdById: userId,
          title: input.title,
          description: input.description,
          lifetimeDays: input.lifetimeDays,
          job: { create: this.postingData(input, currency, fields) },
        },
        select: { id: true },
      });
      await this.writeSkills(tx, listing.id, input);
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.JOB_CREATED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'listing',
          targetId: listing.id,
        },
        meta,
        tx,
      );
      return listing.id;
    });
    return this.get(orgId, id);
  }

  async update(orgId: string, jobId: string, userId: string, input: JobInput, meta: RequestMeta) {
    const current = await this.get(orgId, jobId);
    if (current.status === 'closed') throw conflict('A closed job cannot be edited.');
    if (current.status === 'removed') {
      throw conflict('NearFeeds removed this job, so it cannot be edited. Contact support.');
    }
    const sectorId = await this.jobsSectorId();
    const currency = await this.checkRefs(orgId, sectorId, input);
    const fields = await this.customFields(input);
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });

    // Unverified employers' live jobs go back to review when their text changes.
    const textChanged = MODERATED_FIELDS.some((f) => current[f] !== input[f]);
    const backToReview =
      org.verification !== 'verified' &&
      textChanged &&
      (current.status === 'published' || current.status === 'paused');

    await this.prisma.$transaction(async (tx) => {
      await tx.listing.update({
        where: { id: jobId },
        data: {
          branchId: input.workMode === 'remote' ? null : input.branchId!,
          categoryId: input.categoryId,
          title: input.title,
          description: input.description,
          lifetimeDays: input.lifetimeDays,
          ...(backToReview ? { status: 'pending_approval', moderationReason: null } : {}),
          job: { update: this.postingData(input, currency, fields) },
        },
      });
      await this.writeSkills(tx, jobId, input);
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.JOB_UPDATED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'listing',
          targetId: jobId,
          metadata: backToReview ? { status: 'pending_approval' } : {},
        },
        meta,
        tx,
      );
    });
    return this.get(orgId, jobId);
  }

  /** publish, pause, resume and close. */
  async act(
    orgId: string,
    jobId: string,
    userId: string,
    action: 'publish' | 'pause' | 'resume' | 'close',
    meta: RequestMeta,
  ) {
    const job = await this.get(orgId, jobId);
    const shown = job.displayStatus;
    const now = new Date();
    let data: Prisma.ListingUpdateInput;

    switch (action) {
      case 'publish': {
        if (!['draft', 'rejected', 'expired', 'awaiting_payment'].includes(shown)) {
          throw conflict('Only drafts, declined or expired jobs can be published.');
        }
        if (job.workMode !== 'remote' && !job.branch) {
          throw badRequest('Choose the branch where the work happens first.');
        }
        const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
        data =
          org.verification === 'verified'
            ? {
                status: 'published',
                moderationReason: null,
                publishedAt: now,
                expiresAt: new Date(now.getTime() + job.lifetimeDays * 86_400_000),
              }
            : { status: 'pending_approval', moderationReason: null };
        break;
      }
      case 'pause':
        if (shown !== 'published') throw conflict('Only live jobs can be paused.');
        data = { status: 'paused' };
        break;
      case 'resume':
        if (shown === 'expired') throw conflict('This job has expired. Publish it again instead.');
        if (shown !== 'paused') throw conflict('Only paused jobs can be resumed.');
        data = { status: 'published' };
        break;
      case 'close':
        if (
          !['published', 'paused', 'pending_approval', 'expired', 'awaiting_payment'].includes(
            shown,
          )
        ) {
          throw conflict('This job is not open.');
        }
        data = { status: 'closed', closedAt: now };
        break;
    }

    await this.prisma.$transaction(async (tx) => {
      if (action === 'publish') {
        // When job posts must be paid for, a credit is used or the job waits for payment.
        const gate = await this.billing.publishGate(tx, orgId, job, 'job_post');
        if (gate === 'payment_required')
          data = { status: 'awaiting_payment', moderationReason: null };
      }
      await tx.listing.update({ where: { id: jobId }, data });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.JOB_STATUS_CHANGED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'listing',
          targetId: jobId,
          metadata: { action, from: shown, to: data.status },
        },
        meta,
        tx,
      );
    });
    return this.get(orgId, jobId);
  }

  // --- Platform moderation -------------------------------------------------

  /**
   * Jobs for moderators: the approval queue (oldest first) by default, or live and
   * declined jobs (newest first), optionally matching a title or organization name.
   */
  async moderationQueue(
    query: { status?: 'pending_approval' | 'published' | 'rejected'; q?: string | undefined } = {},
  ) {
    const status = query.status ?? 'pending_approval';
    const rows = await this.prisma.listing.findMany({
      where: {
        status,
        job: { isNot: null },
        ...(query.q
          ? {
              OR: [
                { title: { contains: query.q, mode: 'insensitive' } },
                { organization: { name: { contains: query.q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      select: {
        ...JOB_SELECT,
        organization: { select: { id: true, name: true, slug: true, verification: true } },
      },
      orderBy: { updatedAt: status === 'pending_approval' ? 'asc' : 'desc' },
      take: 100,
    });
    return rows.map(({ organization, ...row }) => ({ ...shapeJob(row), organization }));
  }

  async decide(
    jobId: string,
    reviewerId: string,
    input: { decision: 'approved' | 'rejected'; reason?: string | undefined },
    meta: RequestMeta,
  ): Promise<void> {
    const job = await this.prisma.listing.findUnique({ where: { id: jobId } });
    if (!job) throw notFound('Job not found.');
    // Pending jobs are approved or declined; a live or paused job can be taken down.
    const takeDown =
      input.decision === 'rejected' && (job.status === 'published' || job.status === 'paused');
    if (job.status !== 'pending_approval' && !takeDown) {
      throw conflict('This job is not waiting for approval.');
    }
    if (input.decision === 'rejected' && !input.reason) {
      throw badRequest('Give the employer a reason so they can fix it.');
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.listing.update({
        where: { id: jobId },
        data:
          input.decision === 'approved'
            ? {
                status: 'published',
                moderationReason: null,
                publishedAt: now,
                expiresAt: new Date(now.getTime() + job.lifetimeDays * 86_400_000),
              }
            : { status: 'rejected', moderationReason: input.reason ?? null },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_JOB_DECIDED,
          actorUserId: reviewerId,
          organizationId: job.organizationId,
          targetType: 'listing',
          targetId: jobId,
          metadata: { decision: input.decision, reason: input.reason, from: job.status },
        },
        meta,
        tx,
      );
    });
  }

  // --- Public --------------------------------------------------------------

  /** A live job as anyone sees it. The workplace point is a business address, so it is shown. */
  /**
   * What search engines may index: live jobs and the companies that have
   * them. Ids, slugs and dates only, newest first, capped for one sitemap file.
   */
  async sitemapEntries() {
    const now = new Date();
    const live = {
      status: 'published' as const,
      expiresAt: { gt: now },
      organization: { status: 'active' as const },
      job: { isNot: null },
    };
    const [jobs, organizations] = await Promise.all([
      this.prisma.listing.findMany({
        // Imported jobs belong to the site they came from, so search engines go there.
        where: { ...live, imported: null },
        select: { id: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 40_000,
      }),
      this.prisma.organization.findMany({
        where: {
          status: 'active',
          slug: { not: JOB_IMPORT_ORG_SLUG },
          listings: { some: { status: 'published', expiresAt: { gt: now }, job: { isNot: null } } },
        },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 5_000,
      }),
    ]);
    return { jobs, organizations };
  }

  async getPublic(jobId: string) {
    const row = await this.prisma.listing.findFirst({
      where: {
        id: jobId,
        status: 'published',
        expiresAt: { gt: new Date() },
        organization: { status: 'active' },
        job: { isNot: null },
      },
      select: {
        ...JOB_SELECT,
        organization: {
          select: { id: true, name: true, slug: true, verification: true, website: true },
        },
        imported: { select: { companyName: true, sourceName: true, applyUrl: true } },
      },
    });
    if (!row) throw notFound('This job is not available.');
    const { organization, imported, ...rest } = row;
    const job = shapeJob(rest);
    const sector = await this.prisma.sector.findUnique({
      where: { slug: 'jobs' },
      select: { config: true },
    });
    let point: { lat: number; lng: number } | null = null;
    // An imported job's pin is often just the town centre, so it is not shown as the workplace.
    if (job.branch && !imported) {
      const rows = await this.prisma.$queryRaw<{ lat: number; lng: number }[]>`
        SELECT ST_Y(l.point::geometry) AS lat, ST_X(l.point::geometry) AS lng
        FROM org.branches b JOIN geo.locations l ON l.id = b.location_id
        WHERE b.id = ${job.branch.id}::uuid`;
      point = rows[0] ?? null;
    }
    return {
      ...job,
      salaryMin: job.salaryVisible ? job.salaryMin : null,
      salaryMax: job.salaryVisible ? job.salaryMax : null,
      moderationReason: undefined,
      screeningQuestions: publicQuestions(job.screeningQuestions),
      organization: withImportedEmployer(organization, imported),
      /** Set for jobs from another site: people apply there. */
      external: imported && { sourceName: imported.sourceName, applyUrl: imported.applyUrl },
      workplace: point,
      /** The admin-defined extra fields, labelled, for the job page. */
      details: fieldDetails(sector?.config, job.customFields),
    };
  }
}

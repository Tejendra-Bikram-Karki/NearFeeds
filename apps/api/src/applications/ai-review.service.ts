import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_ACTIONS, ORGANIZATION_PERMISSIONS as O, RATE_LIMITS } from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import { AuditService } from '../audit/audit.service';
import { badRequest, forbidden } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';
import type { ScreeningAnswer } from '../jobs/screening';
import type { OrgAccess } from '../organizations/org-access.service';
import { anonymisedApplicant, anonymisedJob } from './ai-anonymise';
import { shapeAiReview } from './ai-review.shape';
import { GeminiClient } from './gemini.client';
import { OrgApplicationsService } from './org-applications.service';

/**
 * AI applicant evaluation for employers. It runs only when a teammate asks,
 * sends anonymised facts (see ai-anonymise.ts) and stores the answer on the
 * application so the free quota is spent once per applicant.
 */
@Injectable()
export class AiReviewService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly rateLimits: RateLimitService,
    private readonly gemini: GeminiClient,
    private readonly applications: OrgApplicationsService,
  ) {}

  async evaluate(access: OrgAccess, id: string, userId: string, meta: RequestMeta) {
    if (!access.permissions.has(O.CANDIDATES_PROFILE_VIEW)) {
      throw forbidden('Your role can see the pipeline but not candidate details.');
    }
    const visible = await this.applications.visible(access, id);
    if (visible.status === 'withdrawn') {
      throw badRequest('This application was withdrawn.');
    }
    if (!this.gemini.available) await this.gemini.review(null); // throws "not set up"
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: access.organizationId },
      select: { aiReviewEnabled: true },
    });
    if (!org.aiReviewEnabled) {
      throw forbidden('AI evaluation is off for this employer. Turn it on in the settings.');
    }
    const row = await this.prisma.application.findUniqueOrThrow({
      where: { id },
      select: {
        profileSnapshot: true,
        screeningAnswers: true,
        listing: {
          select: {
            title: true,
            description: true,
            job: {
              select: {
                employmentType: true,
                workMode: true,
                minExperienceYears: true,
                educationLevel: true,
                skills: { select: { isRequired: true, skill: { select: { name: true } } } },
              },
            },
          },
        },
      },
    });
    const job = row.listing.job;
    const input = {
      job: anonymisedJob({
        title: row.listing.title,
        description: row.listing.description,
        employmentType: job?.employmentType ?? null,
        workMode: job?.workMode ?? null,
        minExperienceYears: job?.minExperienceYears ?? null,
        educationLevel: job?.educationLevel ?? null,
        requiredSkills: (job?.skills ?? []).filter((s) => s.isRequired).map((s) => s.skill.name),
        preferredSkills: (job?.skills ?? []).filter((s) => !s.isRequired).map((s) => s.skill.name),
      }),
      applicant: anonymisedApplicant(
        row.profileSnapshot as Record<string, unknown>,
        row.screeningAnswers as ScreeningAnswer[] | null,
      ),
    };

    await this.rateLimits.consume(
      'ai-review',
      access.organizationId,
      RATE_LIMITS.AI_REVIEW_PER_ORG,
    );
    const { score, ...review } = await this.gemini.review(input);
    const stored = { ...review, model: this.gemini.model };
    const saved = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.application.update({
        where: { id },
        data: {
          aiReview: stored as unknown as Prisma.InputJsonValue,
          aiScore: score,
          aiReviewedAt: new Date(),
        },
        select: { aiReview: true, aiScore: true, aiReviewedAt: true },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_APPLICATION_AI_REVIEWED,
          actorUserId: userId,
          organizationId: access.organizationId,
          targetType: 'application',
          targetId: id,
          metadata: { model: stored.model, score },
        },
        meta,
        tx,
      );
      return updated;
    });
    return shapeAiReview(saved);
  }
}

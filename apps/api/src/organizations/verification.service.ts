import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_ACTIONS } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { AuditService } from '../audit/audit.service';
import { BillingService } from '../billing/billing.service';
import { badRequest, conflict, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';

const REQUEST_SELECT = {
  id: true,
  status: true,
  note: true,
  decisionReason: true,
  createdAt: true,
  reviewedAt: true,
  documents: {
    select: {
      document: { select: { id: true, fileName: true, contentType: true, sizeBytes: true } },
    },
  },
} as const;

type RequestRow = {
  documents: {
    document: { id: string; fileName: string; contentType: string; sizeBytes: number };
  }[];
};
const shape = <T extends RequestRow>({ documents, ...rest }: T) => ({
  ...rest,
  documents: documents.map((d) => d.document),
});

/**
 * Employer verification ("Business Verified"). Evidence is the company
 * registration certificate and PAN/VAT document, reviewed by hand
 * (architecture Q8 working assumption).
 */
@Injectable()
export class VerificationService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
  ) {}

  async submit(
    orgId: string,
    userId: string,
    input: { documentIds: string[]; note?: string | undefined },
    meta: RequestMeta,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    if (org.verification === 'verified') throw conflict('This organization is already verified.');
    const ids = [...new Set(input.documentIds)];
    const docs = await this.prisma.document.count({
      where: { id: { in: ids }, organizationId: orgId, kind: 'verification', status: 'ready' },
    });
    if (docs !== ids.length) throw badRequest('Upload the documents for this organization first.');
    const pending = await this.prisma.verificationRequest.findFirst({
      where: { organizationId: orgId, status: 'pending' },
    });
    if (pending) throw conflict('A verification request is already in review.');

    const request = await this.prisma.$transaction(async (tx) => {
      // When verification must be paid for, one verification credit is used.
      const credit = await this.billing.requireCredit(tx, orgId, 'org_verification');
      const created = await tx.verificationRequest.create({
        data: {
          organizationId: orgId,
          submittedById: userId,
          note: input.note ?? null,
          documents: { create: ids.map((documentId) => ({ documentId })) },
        },
        select: REQUEST_SELECT,
      });
      await tx.organization.update({ where: { id: orgId }, data: { verification: 'pending' } });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_VERIFICATION_REQUESTED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'verification_request',
          targetId: created.id,
          metadata: { documents: ids.length, ...(credit ? { creditId: credit.id } : {}) },
        },
        meta,
        tx,
      );
      return created;
    });
    return shape(request);
  }

  async listForOrganization(orgId: string) {
    const rows = await this.prisma.verificationRequest.findMany({
      where: { organizationId: orgId },
      select: REQUEST_SELECT,
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return rows.map(shape);
  }

  /** The review queue, oldest first. */
  async queue(query: {
    status?: 'pending' | 'approved' | 'rejected' | undefined;
    limit: number;
    cursor?: string | undefined;
  }) {
    const status = query.status ?? 'pending';
    const rows = await this.prisma.verificationRequest.findMany({
      where: { status, ...(query.cursor ? { id: { gt: query.cursor } } : {}) },
      select: {
        ...REQUEST_SELECT,
        organization: {
          select: {
            id: true,
            name: true,
            legalName: true,
            slug: true,
            panNumber: true,
            registrationNumber: true,
          },
        },
      },
      orderBy: { id: 'asc' },
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    return {
      data: page.map(shape),
      meta: { nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null },
    };
  }

  async decide(
    requestId: string,
    reviewerId: string,
    input: { decision: 'approved' | 'rejected'; reason?: string | undefined },
    meta: RequestMeta,
  ) {
    const request = await this.prisma.verificationRequest.findUnique({ where: { id: requestId } });
    if (!request) throw notFound('Verification request not found.');
    if (request.status !== 'pending') throw conflict('This request has already been decided.');
    if (input.decision === 'rejected' && !input.reason) {
      throw badRequest('Give the organization a reason so they can fix it.');
    }
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.verificationRequest.update({
        where: { id: requestId },
        data: {
          status: input.decision,
          reviewedById: reviewerId,
          reviewedAt: now,
          decisionReason: input.reason ?? null,
        },
      });
      await tx.organization.update({
        where: { id: request.organizationId },
        data:
          input.decision === 'approved'
            ? { verification: 'verified', verifiedAt: now }
            : { verification: 'rejected', verifiedAt: null },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_ORG_VERIFICATION_DECIDED,
          actorUserId: reviewerId,
          organizationId: request.organizationId,
          targetType: 'verification_request',
          targetId: requestId,
          metadata: { decision: input.decision, reason: input.reason ?? null },
        },
        meta,
        tx,
      );
      // A paid request that is declined gives its credit back, so fixing it costs nothing.
      if (input.decision === 'rejected') {
        const submitted = await tx.auditLog.findFirst({
          where: {
            action: AUDIT_ACTIONS.ORG_VERIFICATION_REQUESTED,
            targetId: requestId,
          },
          select: { metadata: true },
        });
        const creditId = (submitted?.metadata as { creditId?: string } | null)?.creditId;
        if (creditId) {
          await tx.billingCredit.update({
            where: { id: creditId },
            data: { remaining: { increment: 1 } },
          });
        }
      }
    });
  }
}

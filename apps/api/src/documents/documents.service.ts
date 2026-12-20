import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  ORGANIZATION_PERMISSIONS,
  PLATFORM_PERMISSIONS,
} from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { badRequest, forbidden, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';
import { StorageService } from '../infrastructure/storage.service';
import { OrgAccessService } from '../organizations/org-access.service';

const DOCUMENT_SELECT = {
  id: true,
  kind: true,
  fileName: true,
  contentType: true,
  sizeBytes: true,
  status: true,
  organizationId: true,
  createdAt: true,
  uploadedAt: true,
} as const;

function safeFileName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+/, '');
  return (cleaned || 'file').slice(-120);
}

/**
 * Resumes and verification documents. The browser uploads straight to
 * storage with a signed URL, then calls `complete`; the API checks the
 * stored object's size before the document becomes usable.
 */
@Injectable()
export class DocumentsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly storage: StorageService,
    private readonly orgAccess: OrgAccessService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async requestUpload(
    userId: string,
    input: {
      kind:
        | 'resume'
        | 'verification'
        | 'avatar'
        | 'cover'
        | 'post_image'
        | 'listing_image'
        | 'event_poster'
        | 'reel_video'
        | 'payment_proof';
      fileName: string;
      contentType: string;
      sizeBytes: number;
      organizationId?: string | undefined;
    },
  ) {
    if (input.kind === 'verification') {
      const access = input.organizationId
        ? await this.orgAccess.resolve(userId, input.organizationId)
        : null;
      if (!access?.permissions.has(ORGANIZATION_PERMISSIONS.PROFILE_MANAGE)) {
        throw notFound('Organization not found.');
      }
    }
    const owner = input.kind === 'verification' ? `org/${input.organizationId}` : `user/${userId}`;
    const storageKey = `${input.kind}/${owner}/${randomUUID()}/${safeFileName(input.fileName)}`;
    const document = await this.prisma.document.create({
      data: {
        ownerUserId: userId,
        organizationId: input.kind === 'verification' ? (input.organizationId ?? null) : null,
        kind: input.kind,
        fileName: input.fileName,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        storageKey,
      },
      select: DOCUMENT_SELECT,
    });
    const uploadUrl = await this.storage.uploadUrl(storageKey, input.contentType, input.sizeBytes);
    return {
      document,
      upload: { url: uploadUrl, method: 'PUT', headers: { 'content-type': input.contentType } },
    };
  }

  async complete(userId: string, documentId: string) {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, ownerUserId: userId, status: { not: 'deleted' } },
    });
    if (!doc) throw notFound('Document not found.');
    if (doc.status === 'ready') {
      return this.prisma.document.findUniqueOrThrow({
        where: { id: doc.id },
        select: DOCUMENT_SELECT,
      });
    }
    const stored = await this.storage.head(doc.storageKey);
    if (!stored) throw badRequest('The upload has not finished. Try uploading the file again.');
    if (stored.sizeBytes !== doc.sizeBytes) {
      await this.storage.delete(doc.storageKey).catch(() => undefined);
      throw badRequest('The uploaded file does not match what was announced. Upload it again.');
    }
    return this.prisma.document.update({
      where: { id: doc.id },
      data: { status: 'ready', uploadedAt: new Date() },
      select: DOCUMENT_SELECT,
    });
  }

  /**
   * Download access: the owner; members who manage the organization's
   * profile (verification documents); platform verification staff (audited).
   */
  async downloadUrl(userId: string, documentId: string, meta: RequestMeta) {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, status: 'ready' },
    });
    if (!doc) throw notFound('Document not found.');

    let allowed = doc.ownerUserId === userId;
    // Payment receipts: finance staff who check orders (audited).
    if (!allowed && doc.kind === 'payment_proof') {
      const platform = await this.access.platformAccess(userId);
      if (
        platform.permissions.has(PLATFORM_PERMISSIONS.ORDERS_VERIFY) ||
        platform.permissions.has(PLATFORM_PERMISSIONS.BILLING_READ)
      ) {
        allowed = true;
        await this.audit.record(
          {
            action: AUDIT_ACTIONS.ADMIN_DOCUMENT_VIEWED,
            actorUserId: userId,
            targetType: 'document',
            targetId: doc.id,
          },
          meta,
        );
      }
    }
    if (!allowed && doc.kind === 'verification' && doc.organizationId) {
      const org = await this.orgAccess.resolve(userId, doc.organizationId);
      allowed = org?.permissions.has(ORGANIZATION_PERMISSIONS.PROFILE_MANAGE) ?? false;
      if (!allowed) {
        const platform = await this.access.platformAccess(userId);
        if (platform.permissions.has(PLATFORM_PERMISSIONS.VERIFICATION_READ)) {
          allowed = true;
          // Awaited: an admin opening a private document must always leave a trace.
          await this.audit.record(
            {
              action: AUDIT_ACTIONS.ADMIN_DOCUMENT_VIEWED,
              actorUserId: userId,
              organizationId: doc.organizationId,
              targetType: 'document',
              targetId: doc.id,
            },
            meta,
          );
        }
      }
    }
    if (!allowed) throw notFound('Document not found.');
    return { url: await this.storage.downloadUrl(doc.storageKey, doc.fileName) };
  }

  async remove(userId: string, documentId: string) {
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, ownerUserId: userId, status: { not: 'deleted' } },
      include: { verificationRequests: { select: { requestId: true } } },
    });
    if (!doc) throw notFound('Document not found.');
    if (doc.verificationRequests.length > 0) {
      throw forbidden('This document is part of a verification request and is kept as a record.');
    }
    const sent = await this.prisma.application.count({
      where: { resumeDocumentId: doc.id, status: { not: 'withdrawn' } },
    });
    if (sent > 0) {
      throw forbidden(
        'This resume was sent with a job application, so the employer keeps it. Upload a new resume for future applications.',
      );
    }
    await this.prisma.$transaction([
      this.prisma.candidateProfile.updateMany({
        where: { resumeDocumentId: doc.id },
        data: { resumeDocumentId: null },
      }),
      this.prisma.document.update({
        where: { id: doc.id },
        data: { status: 'deleted', deletedAt: new Date() },
      }),
    ]);
    await this.storage.delete(doc.storageKey).catch(() => undefined);
  }

  listMine(userId: string, kind?: 'resume' | 'verification') {
    return this.prisma.document.findMany({
      where: { ownerUserId: userId, status: 'ready', ...(kind ? { kind } : {}) },
      select: DOCUMENT_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }
}

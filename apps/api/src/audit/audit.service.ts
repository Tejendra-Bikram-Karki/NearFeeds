import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AuditAction } from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';

export interface AuditEntry {
  action: AuditAction;
  actorUserId?: string | null;
  targetType?: string;
  targetId?: string;
  organizationId?: string;
  metadata?: Prisma.InputJsonObject;
}

type Db = Pick<PrismaClient, 'auditLog'>;

/**
 * Writes to the append-only audit log. Pass a transaction client when the
 * audited change and its record must commit together.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async record(entry: AuditEntry, meta: RequestMeta | null, db: Db = this.prisma): Promise<void> {
    await db.auditLog.create({
      data: {
        action: entry.action,
        actorUserId: entry.actorUserId ?? null,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        organizationId: entry.organizationId ?? null,
        ip: meta?.ip ?? null,
        userAgent: meta?.userAgent ?? null,
        requestId: meta?.requestId ?? null,
        metadata: entry.metadata ?? {},
      },
    });
  }

  /** For events that must not fail the request (for example a failed login). */
  recordQuietly(entry: AuditEntry, meta: RequestMeta | null): void {
    this.record(entry, meta).catch((error: unknown) =>
      this.logger.error({ err: error, action: entry.action }, 'Audit write failed'),
    );
  }
}

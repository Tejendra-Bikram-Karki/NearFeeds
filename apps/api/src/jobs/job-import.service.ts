import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  JOB_IMPORT_KEYS,
  JOB_IMPORT_ORG_SLUG,
  jobImportState,
  type JobImportStatus,
} from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import { type JobImportConfig, readJobImportConfig } from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { badRequest, conflict } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infrastructure/database.module';
import { isPublicHttpsUrl } from '../listings/place-import.service';

/**
 * The admin side of job imports: the switch, the schedule and the sources. The
 * worker reads these settings every minute and does the importing.
 */
@Injectable()
export class JobImportService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  /** Read straight from the database: the settings cache could hide a Stop for some seconds. */
  private async setting(key: string): Promise<unknown> {
    return (await this.prisma.systemSetting.findUnique({ where: { key } }))?.value ?? null;
  }

  async get() {
    const now = new Date();
    const [stored, status, requestedAt, live] = await Promise.all([
      this.setting(JOB_IMPORT_KEYS.CONFIG),
      this.setting(JOB_IMPORT_KEYS.STATUS) as Promise<JobImportStatus | null>,
      this.setting(JOB_IMPORT_KEYS.REQUESTED_AT) as Promise<string | null>,
      this.prisma.listing.count({
        where: { status: 'published', expiresAt: { gt: now }, imported: { isNot: null } },
      }),
    ]);
    const config = readJobImportConfig(stored);
    const state = jobImportState(config, now);
    return {
      config,
      state,
      status,
      live,
      /** An import is waiting to start or running. */
      pending:
        state === 'on' && (!status || Boolean(requestedAt && requestedAt > status.startedAt)),
    };
  }

  async save(adminId: string, config: JobImportConfig, meta: RequestMeta) {
    const bad = config.feeds.filter((f) => !isPublicHttpsUrl(f.url)).map((f) => f.name);
    if (bad.length) throw badRequest(`Use a public https:// address for: ${bad.join(', ')}`);
    const before = readJobImportConfig(await this.setting(JOB_IMPORT_KEYS.CONFIG));
    await this.prisma.$transaction(async (tx) => {
      // The worker stores jobs under this organization, on this admin's behalf.
      await tx.organization.upsert({
        where: { slug: JOB_IMPORT_ORG_SLUG },
        create: {
          slug: JOB_IMPORT_ORG_SLUG,
          name: 'Jobs from other sites',
          description: 'Open jobs from other job sites. People apply on the site each job is from.',
          createdById: adminId,
        },
        update: {},
      });
      await this.write(tx, JOB_IMPORT_KEYS.CONFIG, config);
      // Switching on, or changing sources, imports straight away.
      if (config.enabled)
        await this.write(tx, JOB_IMPORT_KEYS.REQUESTED_AT, new Date().toISOString());
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.JOB_IMPORT_CHANGED,
          actorUserId: adminId,
          targetType: 'setting',
          targetId: JOB_IMPORT_KEYS.CONFIG,
          metadata: {
            before: before as unknown as Prisma.InputJsonValue,
            after: config as unknown as Prisma.InputJsonValue,
          },
        },
        meta,
        tx,
      );
    });
    return this.get();
  }

  async runNow() {
    const config = readJobImportConfig(await this.setting(JOB_IMPORT_KEYS.CONFIG));
    if (jobImportState(config) !== 'on') throw conflict('Start job imports first.');
    await this.write(this.prisma, JOB_IMPORT_KEYS.REQUESTED_AT, new Date().toISOString());
    return this.get();
  }

  /** Stops imports and takes every imported job off the site at once. */
  async clear(adminId: string, meta: RequestMeta) {
    const config = readJobImportConfig(await this.setting(JOB_IMPORT_KEYS.CONFIG));
    await this.prisma.$transaction(async (tx) => {
      await this.write(tx, JOB_IMPORT_KEYS.CONFIG, { ...config, enabled: false });
      const closed = await tx.listing.updateMany({
        where: { status: 'published', imported: { isNot: null } },
        data: { status: 'closed', closedAt: new Date() },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.JOB_IMPORT_CLEARED,
          actorUserId: adminId,
          targetType: 'setting',
          targetId: JOB_IMPORT_KEYS.CONFIG,
          metadata: { closed: closed.count },
        },
        meta,
        tx,
      );
    });
    return this.get();
  }

  private async write(db: Pick<PrismaClient, 'systemSetting'>, key: string, value: unknown) {
    const json = value as Prisma.InputJsonValue;
    await db.systemSetting.upsert({
      where: { key },
      create: { key, value: json },
      update: { value: json },
    });
  }
}

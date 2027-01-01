import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  BILLING_SETTINGS,
  ANNOUNCEMENT_MAX,
  CHARGING_SWITCHES,
  ERROR_CODES,
  JOB_IMPORT_KEY_PREFIX,
  MODULE_INFO,
  PLATFORM_MODULES,
  PLATFORM_SETTINGS,
  PLATFORM_SETTING_RANGES,
  moduleFlagKey,
} from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import type { CmsPageInput } from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { badRequest, notFound } from '../common/errors';
import { ProblemException } from '../common/problem-details';
import type { RequestMeta } from '../common/request-context';
import { MfaService } from '../identity/mfa.service';
import { isPublicHttpsUrl } from '../listings/place-import.service';
import { PRISMA } from '../infrastructure/database.module';
import { SettingsService } from './settings.service';

/** Settings that hold numbers, with their allowed range. */
const NUMBER_RANGES: Record<string, [number, number]> = {
  ...PLATFORM_SETTING_RANGES,
  [BILLING_SETTINGS.TAX_PERCENT]: [0, 50],
  [BILLING_SETTINGS.FX_MARKUP_PERCENT]: [0, 20],
  [BILLING_SETTINGS.FX_REFRESH_HOURS]: [1, 168],
  'billing.default_service_charge_percent': [0, 50],
  'listings.auto_pause_reports': [0, 100],
};

/** Words the admin types to confirm switching charging on. */
export const CHARGING_CONFIRM_WORD = 'CHARGE';

@Injectable()
export class PlatformAdminService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly settings: SettingsService,
    private readonly mfa: MfaService,
    private readonly audit: AuditService,
  ) {}

  listSettings() {
    return this.prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
  }

  /**
   * Changes one setting. Turning on anything that takes money needs a fresh
   * authenticator code and the typed word CHARGE (SRS 24.2: confirmation for
   * charging-policy activation). Every change is audited with old and new values,
   * which keeps the history of fee configurations.
   */
  async updateSetting(
    actorId: string,
    key: string,
    input: { value: unknown; mfaCode?: string | undefined; confirm?: string | undefined },
    meta: RequestMeta,
  ) {
    if (key.startsWith(JOB_IMPORT_KEY_PREFIX))
      throw badRequest('Change this on the Job import page.');
    const existing = await this.prisma.systemSetting.findUnique({ where: { key } });
    if (!existing) throw notFound('Setting not found.');
    const before = existing.value as unknown;
    const value = input.value;
    if (typeof before === 'boolean' && typeof value !== 'boolean') {
      throw badRequest('This setting is on or off.');
    }
    if (typeof before === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw badRequest('This setting is a number.');
      }
      const range = NUMBER_RANGES[key];
      if (range && (value < range[0] || value > range[1])) {
        throw badRequest(`Use a number from ${range[0]} to ${range[1]}.`);
      }
    }
    if (Array.isArray(before) && !Array.isArray(value)) throw badRequest('This setting is a list.');
    if (
      (key === 'import.overpass_urls' || key === BILLING_SETTINGS.FX_SOURCE_URLS) &&
      Array.isArray(value)
    ) {
      const bad = value.filter((u) => typeof u !== 'string' || !isPublicHttpsUrl(u));
      if (bad.length) throw badRequest(`Use public https:// addresses only: ${bad.join(', ')}`);
    }
    if (typeof before === 'string' && typeof value !== 'string') {
      throw badRequest('This setting is text.');
    }
    if (
      key === PLATFORM_SETTINGS.ANNOUNCEMENT &&
      typeof value === 'string' &&
      value.trim().length > ANNOUNCEMENT_MAX
    ) {
      throw badRequest(`Keep the announcement to ${ANNOUNCEMENT_MAX} characters.`);
    }

    const turningOnCharging = CHARGING_SWITCHES.includes(key) && value === true && before !== true;
    if (turningOnCharging) {
      if (input.confirm?.toUpperCase() !== CHARGING_CONFIRM_WORD) {
        throw new ProblemException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          ERROR_CODES.VALIDATION_FAILED,
          `Type ${CHARGING_CONFIRM_WORD} to confirm that customers will be charged.`,
          [{ path: 'confirm', message: `Type ${CHARGING_CONFIRM_WORD}.` }],
        );
      }
      const ok = input.mfaCode ? await this.mfa.verify(actorId, input.mfaCode, meta) : null;
      if (!ok) {
        throw new ProblemException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          ERROR_CODES.INVALID_CODE,
          'Enter a current code from your authenticator app.',
          [{ path: 'mfaCode', message: 'Enter a current code.' }],
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await this.settings.set(key, value as Prisma.InputJsonValue, tx);
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.SETTING_CHANGED,
          actorUserId: actorId,
          targetType: 'setting',
          targetId: key,
          metadata: {
            before: before as Prisma.InputJsonValue,
            after: value as Prisma.InputJsonValue,
            ...(turningOnCharging ? { stepUp: 'mfa' } : {}),
          },
        },
        meta,
        tx,
      );
    });
    this.settings.invalidate();
    return this.prisma.systemSetting.findUniqueOrThrow({ where: { key } });
  }

  listFlags() {
    return this.prisma.featureFlag.findMany({ orderBy: { key: 'asc' } });
  }

  /** Module switches (modules.*) are created on first change if a seed never added them. */
  async updateFlag(actorId: string, key: string, enabled: boolean, meta: RequestMeta) {
    const flag = await this.prisma.featureFlag.findUnique({ where: { key } });
    const module = PLATFORM_MODULES.find((m) => moduleFlagKey(m) === key);
    if (!flag && !module) throw notFound('Feature flag not found.');
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.featureFlag.upsert({
        where: { key },
        create: { key, enabled, description: module ? MODULE_INFO[module].description : '' },
        update: { enabled },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.FEATURE_FLAG_CHANGED,
          actorUserId: actorId,
          targetType: 'feature_flag',
          targetId: key,
          metadata: { before: flag?.enabled ?? true, after: enabled },
        },
        meta,
        tx,
      );
      return row;
    });
    this.settings.invalidate();
    return updated;
  }

  // --- CMS ------------------------------------------------------------------

  listPages(includeDrafts: boolean) {
    return this.prisma.cmsPage.findMany({
      where: includeDrafts ? {} : { isPublished: true },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
      select: {
        slug: true,
        title: true,
        metaDescription: true,
        isPublished: true,
        showInFooter: true,
        sortOrder: true,
        updatedAt: true,
        ...(includeDrafts ? { body: true } : {}),
      },
    });
  }

  async publicPage(slug: string) {
    const page = await this.prisma.cmsPage.findFirst({
      where: { slug, isPublished: true },
      select: { slug: true, title: true, body: true, metaDescription: true, updatedAt: true },
    });
    if (!page) throw notFound('Page not found.');
    return page;
  }

  async savePage(actorId: string, slug: string | null, input: CmsPageInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      if (slug && slug !== input.slug) {
        const taken = await tx.cmsPage.findUnique({ where: { slug: input.slug } });
        if (taken) throw badRequest('Another page already uses that address.');
        await tx.cmsPage.delete({ where: { slug } }).catch(() => {
          throw notFound('Page not found.');
        });
      }
      const data = {
        title: input.title,
        body: input.body,
        metaDescription: input.metaDescription ?? null,
        isPublished: input.isPublished,
        showInFooter: input.showInFooter,
        sortOrder: input.sortOrder,
        updatedById: actorId,
      };
      const page = await tx.cmsPage.upsert({
        where: { slug: input.slug },
        create: { slug: input.slug, ...data },
        update: data,
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.CMS_PAGE_SAVED,
          actorUserId: actorId,
          targetType: 'cms_page',
          targetId: input.slug,
          metadata: {
            published: input.isPublished,
            ...(slug && slug !== input.slug ? { renamedFrom: slug } : {}),
          },
        },
        meta,
        tx,
      );
      return page;
    });
  }

  async deletePage(actorId: string, slug: string, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const removed = await tx.cmsPage.deleteMany({ where: { slug } });
      if (!removed.count) throw notFound('Page not found.');
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.CMS_PAGE_DELETED,
          actorUserId: actorId,
          targetType: 'cms_page',
          targetId: slug,
        },
        meta,
        tx,
      );
    });
  }
}

import { Inject, Injectable } from '@nestjs/common';
import {
  ANNOUNCEMENT_MAX,
  BILLING_SETTINGS,
  DEFAULT_MAX_SEARCH_RADIUS_KM,
  MAX_RADIUS_KM,
  PLATFORM_MODULES,
  PLATFORM_SETTINGS,
  PLATFORM_SETTING_RANGES,
  REQUIRE_PAYMENT_SETTING,
  moduleFlagKey,
  type GatedKind,
  type PlatformModule,
  type PublicPlatformConfig,
  type SectorPaymentRule,
} from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import { PRISMA } from '../infrastructure/database.module';

const TTL_MS = 10_000;

/** The sector whose payment rule applies to a kind that has no listing of its own. */
const KIND_SECTOR: Partial<Record<GatedKind, string>> = {
  event_hosting: 'events',
  sponsored_ad: 'earn',
};

/**
 * Reads platform settings (ops.system_settings) with a short in-process cache,
 * so hot paths such as publishing can check billing switches cheaply.
 */
@Injectable()
export class SettingsService {
  private cache: { at: number; values: Map<string, unknown> } | null = null;
  private flagCache: { at: number; values: Map<string, boolean> } | null = null;

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  private async all(): Promise<Map<string, unknown>> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.values;
    const rows = await this.prisma.systemSetting.findMany({ select: { key: true, value: true } });
    const values = new Map(rows.map((r) => [r.key, r.value as unknown]));
    this.cache = { at: Date.now(), values };
    return values;
  }

  private async flags(): Promise<Map<string, boolean>> {
    if (this.flagCache && Date.now() - this.flagCache.at < TTL_MS) return this.flagCache.values;
    const rows = await this.prisma.featureFlag.findMany({ select: { key: true, enabled: true } });
    const values = new Map(rows.map((r) => [r.key, r.enabled]));
    this.flagCache = { at: Date.now(), values };
    return values;
  }

  invalidate(): void {
    this.cache = null;
    this.flagCache = null;
  }

  /** Whether a part of NearFeeds is switched on. A flag that was never seeded counts as on. */
  async moduleEnabled(module: PlatformModule): Promise<boolean> {
    return (await this.flags()).get(moduleFlagKey(module)) ?? true;
  }

  /**
   * A number setting kept inside its allowed range, so a bad stored value can
   * never break a hot path.
   */
  async bounded(key: string, fallback: number): Promise<number> {
    const v = await this.number(key, fallback);
    const range = PLATFORM_SETTING_RANGES[key];
    return range ? Math.min(range[1], Math.max(range[0], v)) : v;
  }

  /** Longest distance a search may use, in km. */
  async maxSearchRadiusKm(): Promise<number> {
    return Math.min(
      MAX_RADIUS_KM,
      await this.bounded(PLATFORM_SETTINGS.MAX_SEARCH_RADIUS_KM, DEFAULT_MAX_SEARCH_RADIUS_KM),
    );
  }

  /** What every visitor's browser needs: switched-on parts, search limit, announcement. */
  async publicConfig(): Promise<PublicPlatformConfig> {
    const modules = Object.fromEntries(
      await Promise.all(PLATFORM_MODULES.map(async (m) => [m, await this.moduleEnabled(m)])),
    ) as Record<PlatformModule, boolean>;
    const announcement = (await this.get<unknown>(PLATFORM_SETTINGS.ANNOUNCEMENT, ''))
      ?.toString()
      .trim()
      .slice(0, ANNOUNCEMENT_MAX);
    return {
      modules,
      maxSearchRadiusKm: await this.maxSearchRadiusKm(),
      payments: await this.paymentsOpen(),
      announcement: announcement || null,
    };
  }

  async get<T>(key: string, fallback: T): Promise<T> {
    const v = (await this.all()).get(key);
    return v === undefined || v === null ? fallback : (v as T);
  }

  async bool(key: string): Promise<boolean> {
    return (await this.get<unknown>(key, false)) === true;
  }

  async number(key: string, fallback = 0): Promise<number> {
    const v = await this.get<unknown>(key, fallback);
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  }

  /** Payment can be taken at all: charging and collection are both on. */
  async paymentsOpen(): Promise<boolean> {
    return (
      (await this.bool(BILLING_SETTINGS.CHARGING_ENABLED)) &&
      (await this.bool(BILLING_SETTINGS.PAYMENT_COLLECTION_ENABLED))
    );
  }

  /** Per-sector payment rules: 'required' or 'free' override the kind's switch. */
  async sectorRules(): Promise<Record<string, SectorPaymentRule>> {
    const raw = await this.get<unknown>(BILLING_SETTINGS.SECTOR_RULES, {});
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(
      Object.entries(raw as Record<string, unknown>).filter(
        (e): e is [string, SectorPaymentRule] => e[1] === 'required' || e[1] === 'free',
      ),
    );
  }

  /**
   * Whether this kind must be paid for before it goes ahead. Each sector's
   * rule wins over the kind's switch, so an admin can charge restaurants but
   * keep community posts, or events, free.
   */
  async paymentRequired(kind: GatedKind, sectorSlug?: string | null): Promise<boolean> {
    if (!(await this.paymentsOpen())) return false;
    // Events and sponsored reels live in their own sectors.
    const slug = sectorSlug ?? KIND_SECTOR[kind];
    if (slug) {
      const rule = (await this.sectorRules())[slug];
      if (rule) return rule === 'required';
    }
    return this.bool(REQUIRE_PAYMENT_SETTING[kind]);
  }

  async premiumEnabled(): Promise<boolean> {
    return this.bool(BILLING_SETTINGS.PREMIUM_ENABLED);
  }

  async set(key: string, value: Prisma.InputJsonValue, db: Pick<PrismaClient, 'systemSetting'>) {
    await db.systemSetting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });
    this.invalidate();
  }
}

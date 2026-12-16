import { Inject, Injectable } from '@nestjs/common';
import { BILLING_SETTINGS, REQUIRE_PAYMENT_SETTING, type GatedKind } from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import { PRISMA } from '../infrastructure/database.module';

const TTL_MS = 10_000;

/**
 * Reads platform settings (ops.system_settings) with a short in-process cache,
 * so hot paths such as publishing can check billing switches cheaply.
 */
@Injectable()
export class SettingsService {
  private cache: { at: number; values: Map<string, unknown> } | null = null;

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  private async all(): Promise<Map<string, unknown>> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.values;
    const rows = await this.prisma.systemSetting.findMany({ select: { key: true, value: true } });
    const values = new Map(rows.map((r) => [r.key, r.value as unknown]));
    this.cache = { at: Date.now(), values };
    return values;
  }

  invalidate(): void {
    this.cache = null;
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

  /** Whether this kind must be paid for before it goes ahead. */
  async paymentRequired(kind: GatedKind): Promise<boolean> {
    return (await this.paymentsOpen()) && (await this.bool(REQUIRE_PAYMENT_SETTING[kind]));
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

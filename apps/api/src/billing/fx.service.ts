import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BILLING_SETTINGS as B,
  DEFAULT_CHARGE_CURRENCIES,
  DEFAULT_FX_SOURCES,
  type FxTable,
  convertMinor,
  currencyForVisitorCountry,
  currencyForLocale,
  fxRate,
} from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { PRISMA } from '../infrastructure/database.module';
import { SettingsService } from '../platform/settings.service';

/** Rates older than this are not used for charging at all. */
const STALE_LIMIT_MS = 7 * 86_400_000;

/** Reads rates per US dollar from the shapes free sources use. */
export function parseRates(body: unknown): Record<string, number> | null {
  if (!body || typeof body !== 'object') return null;
  const o = body as Record<string, unknown>;
  const raw = (o['rates'] ?? o['conversion_rates'] ?? o['usd']) as
    Record<string, unknown> | undefined;
  if (!raw || typeof raw !== 'object') return null;
  const rates: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const code = k.toUpperCase();
    if (/^[A-Z]{3}$/.test(code) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
      rates[code] = v;
    }
  }
  return rates['NPR'] || rates['EUR'] ? rates : null;
}

/**
 * Exchange rates for local currency pricing. Rates are fetched from free daily
 * sources when older than the refresh setting (one request at a time), kept in
 * the settings table so every API process shares them, and admin overrides
 * always win. When no fresh enough rate exists, prices stay in their own
 * currency instead of guessing.
 */
@Injectable()
export class FxService {
  private readonly logger = new Logger(FxService.name);
  private inflight: Promise<FxTable | null> | null = null;
  private lastTry = 0;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly settings: SettingsService,
  ) {}

  async enabled(): Promise<boolean> {
    return (await this.settings.get<unknown>(B.FX_ENABLED, true)) !== false;
  }

  async markupPercent(): Promise<number> {
    return Math.min(20, Math.max(0, await this.settings.number(B.FX_MARKUP_PERCENT, 0)));
  }

  async chargeCurrencies(): Promise<string[]> {
    const list = await this.settings.get<unknown>(B.FX_CHARGE_CURRENCIES, null);
    const clean = Array.isArray(list)
      ? list.map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c))
      : [];
    return clean.length ? clean : [...DEFAULT_CHARGE_CURRENCIES];
  }

  /** Current rates with overrides applied, refreshing in the background when due. */
  async table(): Promise<FxTable | null> {
    const stored = await this.settings.get<FxTable | null>(B.FX_RATES, null);
    const hours = Math.min(168, Math.max(1, await this.settings.number(B.FX_REFRESH_HOURS, 6)));
    const age = stored ? Date.now() - Date.parse(stored.fetchedAt) : Infinity;
    let table = stored;
    if (!(age < hours * 3_600_000) && Date.now() - this.lastTry > 5 * 60_000) {
      const refreshing = this.refresh();
      // With no rates at all, wait for the first fetch; otherwise use what we have.
      if (!stored) table = await refreshing;
      else void refreshing.catch(() => undefined);
    }
    const overrides = await this.settings.get<Record<string, number> | null>(B.FX_OVERRIDES, null);
    if (!table && !overrides) return null;
    const merged: FxTable = table
      ? { ...table, rates: { ...table.rates } }
      : { base: 'USD', rates: {}, fetchedAt: new Date().toISOString(), source: 'manual' };
    for (const [k, v] of Object.entries(overrides ?? {})) {
      if (typeof v === 'number' && v > 0) merged.rates[k.toUpperCase()] = v;
    }
    if (Date.now() - Date.parse(merged.fetchedAt) > STALE_LIMIT_MS && !overrides) return null;
    return merged;
  }

  /** Fetches rates now. Returns the stored table, or null when every source failed. */
  refresh(): Promise<FxTable | null> {
    this.inflight ??= this.fetchAll().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fetchAll(): Promise<FxTable | null> {
    this.lastTry = Date.now();
    const configured = await this.settings.get<unknown>(B.FX_SOURCE_URLS, []);
    const urls = [
      ...(Array.isArray(configured) ? configured.map(String) : []),
      ...DEFAULT_FX_SOURCES,
    ].filter((u) => u.startsWith('https://'));
    for (const url of urls) {
      try {
        const res = await fetch(url, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) continue;
        const rates = parseRates(await res.json());
        if (!rates) continue;
        const table: FxTable = {
          base: 'USD',
          rates,
          fetchedAt: new Date().toISOString(),
          source: new URL(url).host,
        };
        await this.settings.set(B.FX_RATES, table as never, this.prisma);
        return table;
      } catch (error) {
        this.logger.warn({ err: error, url }, 'Exchange rates could not be fetched');
      }
    }
    return null;
  }

  /** The currency a visitor most likely pays in, from CDN country headers or language. */
  detect(headers: Record<string, string | string[] | undefined>): string | null {
    const h = (k: string) => {
      const v = headers[k];
      return Array.isArray(v) ? v[0] : v;
    };
    return (
      currencyForVisitorCountry(
        h('cf-ipcountry') ??
          h('x-vercel-ip-country') ??
          h('cloudfront-viewer-country') ??
          h('x-country-code'),
      ) ?? currencyForLocale(h('accept-language')?.split(',')[0])
    );
  }

  /** What browsers need to show local prices. */
  async publicRates(headers: Record<string, string | string[] | undefined>) {
    const [enabled, currencies, markupPercent, table] = await Promise.all([
      this.enabled(),
      this.chargeCurrencies(),
      this.markupPercent(),
      this.table(),
    ]);
    const detected = this.detect(headers);
    const usable = table ? currencies.filter((c) => fxRate('USD', c, table) !== null) : [];
    return {
      enabled: enabled && usable.length > 0,
      base: 'USD',
      rates: Object.fromEntries(usable.map((c) => [c, fxRate('USD', c, table)!])),
      currencies: usable,
      markupPercent,
      fetchedAt: table?.fetchedAt ?? null,
      source: table?.source ?? null,
      detected:
        detected && usable.includes(detected) ? detected : usable.includes('USD') ? 'USD' : null,
    };
  }

  /**
   * Prices an amount in another currency. For a currency the payer chose, it
   * must be on the allowed list; a currency a payment method needs (`forMethod`)
   * only needs a rate. Returns null when it cannot convert.
   */
  async quote(
    minor: number,
    from: string,
    to: string,
    forMethod = false,
  ): Promise<{ minor: number; rate: number } | null> {
    if (from === to) return { minor, rate: 1 };
    if (!forMethod && (!(await this.enabled()) || !(await this.chargeCurrencies()).includes(to))) {
      return null;
    }
    const [table, markup] = await Promise.all([this.table(), this.markupPercent()]);
    const converted = convertMinor(minor, from, to, table, markup);
    const rate = fxRate(from, to, table);
    if (converted === null || rate === null) return null;
    return { minor: converted, rate: rate * (1 + markup / 100) };
  }
}

'use client';

import { type FxTable, convertMinor, currencyForLocale, formatMinor } from '@nearfeeds/constants';
import { useEffect, useState } from 'react';
import { api } from './api-client';

export interface PublicRates {
  enabled: boolean;
  base: string;
  rates: Record<string, number>;
  currencies: string[];
  markupPercent: number;
  fetchedAt: string | null;
  detected: string | null;
}

const KEY = 'nf.currency';
const EVENT = 'nf:currency';

// One request per page, however many prices it shows.
let shared: Promise<PublicRates | null> | null = null;
const loadRates = () =>
  (shared ??= api<{ data: PublicRates }>('/billing/fx').then(
    (r) => r.data,
    () => ((shared = null), null),
  ));

/**
 * The visitor's currency: their own pick, else what their country or browser
 * language suggests. Prices convert at the platform's daily rate, so what is
 * shown here matches what checkout charges.
 */
export function useLocalCurrency() {
  const [rates, setRates] = useState<PublicRates | null | undefined>(undefined);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void loadRates().then((r) => live && setRates(r));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const read = () => setPicked(localStorage.getItem(KEY));
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, []);

  const data = rates?.enabled ? rates : null;
  const browser = typeof navigator === 'undefined' ? null : currencyForLocale(navigator.language);
  const currency =
    [picked, data?.detected, browser].find((c) => c && data?.currencies.includes(c)) ?? null;
  const table: FxTable | null = data
    ? { base: data.base, rates: data.rates, fetchedAt: data.fetchedAt ?? '' }
    : null;

  return {
    /** Null until rates load, or when local prices are switched off. */
    currency,
    currencies: data?.currencies ?? [],
    /** True once rates have loaded (or failed to). */
    loaded: rates !== undefined,
    fetchedAt: data?.fetchedAt ?? null,
    setCurrency(next: string) {
      localStorage.setItem(KEY, next);
      window.dispatchEvent(new Event(EVENT));
    },
    /** An amount in the visitor's currency, or null when it stays as it is. */
    convert(minor: number, from: string): number | null {
      if (!currency || !table || currency === from) return null;
      return convertMinor(minor, from, currency, table, data?.markupPercent ?? 0);
    },
  };
}

/** A price with its local equivalent, e.g. "$3.75 (Rs 500)". */
export function LocalPrice({
  minor,
  currency,
  className,
}: {
  minor: number;
  currency: string;
  className?: string;
}) {
  const local = useLocalCurrency();
  const converted = local.convert(minor, currency);
  if (converted === null || !local.currency) {
    return <span className={className}>{formatMinor(minor, currency)}</span>;
  }
  return (
    <span className={className}>
      {formatMinor(converted, local.currency)}
      <span className="ml-1 align-middle text-xs font-normal text-muted-foreground">
        ({formatMinor(minor, currency)})
      </span>
    </span>
  );
}

/** Lets visitors choose which currency prices show in. */
export function CurrencyPicker({ className }: { className?: string }) {
  const local = useLocalCurrency();
  if (!local.currency || local.currencies.length < 2) return null;
  return (
    <label className={className}>
      <span className="sr-only">Currency</span>
      <select
        value={local.currency}
        onChange={(e) => local.setCurrency(e.target.value)}
        className="rounded-md border border-border bg-background px-2 py-1 text-sm"
      >
        {local.currencies.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </label>
  );
}

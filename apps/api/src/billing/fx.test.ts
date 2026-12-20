import {
  convertMinor,
  currencyForLocale,
  chargeCurrencyFor,
  type FxTable,
} from '@nearfeeds/constants';
import { describe, expect, it } from 'vitest';
import { parseRates } from './fx.service';

const table: FxTable = {
  base: 'USD',
  rates: { NPR: 133.5, EUR: 0.9, JPY: 150, KWD: 0.307 },
  fetchedAt: '2026-12-20T00:00:00Z',
};

describe('local currency pricing', () => {
  it('converts between currencies through the base', () => {
    expect(convertMinor(133_50, 'NPR', 'USD', table)).toBe(100);
    expect(convertMinor(50_000, 'NPR', 'EUR', table)).toBe(337);
    expect(convertMinor(100, 'USD', 'JPY', table)).toBe(150);
    expect(convertMinor(100, 'USD', 'NPR', table, 2)).toBe(13_617);
    expect(convertMinor(1000, 'USD', 'KWD', table)! % 10).toBe(0);
    expect(convertMinor(100, 'USD', 'GBP', table)).toBeNull();
    expect(convertMinor(100, 'GBP', 'GBP', null)).toBe(100);
  });

  it('guesses a currency from a locale and picks one a method takes', () => {
    expect(currencyForLocale('ne-NP')).toBe('NPR');
    expect(currencyForLocale('en_GB')).toBe('GBP');
    expect(currencyForLocale('en')).toBeNull();
    expect(chargeCurrencyFor('esewa', 'USD')).toBe('NPR');
    expect(chargeCurrencyFor('paypal', 'NPR')).toBe('USD');
    expect(chargeCurrencyFor('paypal', 'EUR')).toBe('EUR');
    expect(chargeCurrencyFor('stripe', 'NPR')).toBe('NPR');
  });

  it('reads both free source formats', () => {
    expect(parseRates({ result: 'success', rates: { USD: 1, NPR: 133.5 } })?.['NPR']).toBe(133.5);
    expect(
      parseRates({ date: '2026-12-20', usd: { npr: 133.5, eur: 0.9, btc: 0.00001 } }),
    ).toMatchObject({
      NPR: 133.5,
      EUR: 0.9,
    });
    expect(parseRates({ nope: true })).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import {
  COUNTRY_CODES,
  countryFromLocale,
  countryName,
  countryOptions,
  CURRENCY_CODES,
  currencyForCountry,
  formatMoney,
  isCountryCode,
} from '../src';

describe('countries and currencies', () => {
  it('covers the world, not one market', () => {
    expect(COUNTRY_CODES.length).toBeGreaterThan(240);
    for (const code of ['NP', 'US', 'GB', 'IN', 'DE', 'JP', 'BR', 'NG', 'AU', 'AE']) {
      expect(isCountryCode(code)).toBe(true);
    }
    expect(isCountryCode('ZZ')).toBe(false);
  });

  it('maps every country to a currency Intl can format', () => {
    for (const code of CURRENCY_CODES) {
      expect(
        () => new Intl.NumberFormat('en', { style: 'currency', currency: code }),
      ).not.toThrow();
    }
  });

  it('picks the local currency, with USD for unknown places', () => {
    expect(currencyForCountry('NP')).toBe('NPR');
    expect(currencyForCountry('de')).toBe('EUR');
    expect(currencyForCountry('IN')).toBe('INR');
    expect(currencyForCountry(null)).toBe('USD');
    expect(currencyForCountry('ZZ')).toBe('USD');
  });

  it('names countries and sorts pickers by name', () => {
    expect(countryName('NP')).toBe('Nepal');
    expect(countryName('de', 'de')).toBe('Deutschland');
    const names = countryOptions().map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
  });

  it('formats money in the right currency', () => {
    expect(formatMoney(1200, 'USD')).toBe('$1,200');
    expect(formatMoney(15000, 'NPR')).toMatch(/15,000/);
    expect(formatMoney(45, 'EUR')).toBe('€45');
  });

  it('reads the country from a browser language tag', () => {
    expect(countryFromLocale('en-GB')).toBe('GB');
    expect(countryFromLocale('ne-NP')).toBe('NP');
    expect(countryFromLocale('ja')).toBe('JP');
    expect(countryFromLocale('not a locale!')).toBeNull();
  });
});

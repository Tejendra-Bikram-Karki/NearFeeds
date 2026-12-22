import { describe, expect, it } from 'vitest';
import { countryFromTimeZone, timeZoneCity } from './geo';

describe('countryFromTimeZone', () => {
  it('finds Nepal under both spellings, and nothing for a zone without a country', () => {
    expect(countryFromTimeZone('Asia/Kathmandu')).toBe('NP');
    expect(countryFromTimeZone('Asia/Katmandu')).toBe('NP');
    expect(countryFromTimeZone('UTC')).toBeNull();
    expect(countryFromTimeZone(null)).toBeNull();
  });
});

describe('timeZoneCity', () => {
  it('uses the current name of a city', () => {
    expect(timeZoneCity('Asia/Katmandu')).toBe('Kathmandu');
    expect(timeZoneCity('America/New_York')).toBe('New York');
    expect(timeZoneCity('Etc/UTC')).toBeNull();
  });
});

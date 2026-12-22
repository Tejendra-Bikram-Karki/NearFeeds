import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  callingCode,
  coordinatesSchema,
  currencySchema,
  locationInputSchema,
  optionalCurrencySchema,
  organizationSchema,
  phoneForCountry,
  timeZoneSchema,
  identifierSchema,
  mfaCodeSchema,
  normalizePhone,
  otpCodeSchema,
  paginationQuerySchema,
  problemDetailsSchema,
  registerSchema,
  toFieldErrors,
} from '../src';

describe('paginationQuerySchema', () => {
  it('applies the default page size and coerces strings', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(paginationQuerySchema.parse({ limit: '50', cursor: 'abc' })).toEqual({
      limit: 50,
      cursor: 'abc',
    });
  });

  it('rejects page sizes over the maximum', () => {
    expect(paginationQuerySchema.safeParse({ limit: 101 }).success).toBe(false);
  });
});

describe('coordinatesSchema', () => {
  it('accepts a point in Nepal and rejects out-of-range values', () => {
    expect(coordinatesSchema.safeParse({ lat: 27.6727, lng: 85.3654 }).success).toBe(true);
    expect(coordinatesSchema.safeParse({ lat: 91, lng: 0 }).success).toBe(false);
  });
});

describe('problemDetailsSchema', () => {
  it('accepts a well-formed problem and rejects unknown codes', () => {
    const problem = {
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      code: 'NOT_FOUND',
      requestId: 'req-1',
    };
    expect(problemDetailsSchema.parse(problem)).toEqual(problem);
    expect(problemDetailsSchema.safeParse({ ...problem, code: 'NOPE' }).success).toBe(false);
  });
});

describe('toFieldErrors', () => {
  it('flattens issue paths', () => {
    const result = z.object({ a: z.object({ b: z.number() }) }).safeParse({ a: { b: 'x' } });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(toFieldErrors(result.error)[0]?.path).toBe('a.b');
    }
  });
});

describe('auth schemas', () => {
  it('normalizes Nepali mobile numbers to E.164', () => {
    expect(normalizePhone('9841234567')).toBe('+9779841234567');
    expect(normalizePhone('+977 984-1234567')).toBe('+9779841234567');
    expect(normalizePhone('12345')).toBeNull();
  });

  it('reads an identifier as email or phone', () => {
    expect(identifierSchema.parse(' Asha@Example.COM ')).toEqual({
      kind: 'email',
      value: 'asha@example.com',
    });
    expect(identifierSchema.parse('9801234567')).toEqual({
      kind: 'phone',
      value: '+9779801234567',
    });
    expect(identifierSchema.safeParse('not-a-thing').success).toBe(false);
  });

  it('requires an email or a phone to register, and a 10+ character password', () => {
    expect(
      registerSchema.safeParse({ fullName: 'Asha Rai', password: 'long-enough-pass' }).success,
    ).toBe(false);
    expect(
      registerSchema.safeParse({ fullName: 'Asha Rai', email: 'a@b.co', password: 'short' })
        .success,
    ).toBe(false);
    const ok = registerSchema.parse({
      fullName: 'Asha Rai',
      email: '',
      phone: '9841234567',
      password: 'long-enough-pass',
    });
    expect(ok).toEqual({
      fullName: 'Asha Rai',
      email: undefined,
      phone: '+9779841234567',
      password: 'long-enough-pass',
    });
  });

  it('accepts TOTP and recovery codes for MFA', () => {
    expect(mfaCodeSchema.parse('123456')).toBe('123456');
    expect(mfaCodeSchema.parse('AB12C-DE34F')).toBe('ab12c-de34f');
    expect(mfaCodeSchema.safeParse('12345').success).toBe(false);
  });
});

describe('worldwide inputs', () => {
  it('accepts a location in any country, with its country code', () => {
    for (const [lat, lng, countryCode] of [
      [27.7172, 85.324, 'NP'],
      [51.5072, -0.1276, 'gb'],
      [-33.8688, 151.2093, 'AU'],
      [40.7128, -74.006, 'US'],
    ] as const) {
      const r = locationInputSchema.safeParse({ lat, lng, source: 'manual', countryCode });
      expect(r.success).toBe(true);
      if (r.success) expect(r.data.countryCode).toBe(countryCode.toUpperCase());
    }
    expect(
      locationInputSchema.safeParse({ lat: 1, lng: 1, source: 'manual', countryCode: 'ZZ' })
        .success,
    ).toBe(false);
  });

  it('accepts ISO currencies and rejects made-up ones', () => {
    expect(currencySchema.parse('eur')).toBe('EUR');
    expect(currencySchema.safeParse('ABC').success).toBe(false);
    expect(optionalCurrencySchema.parse('')).toBeUndefined();
  });

  it('accepts real time zones only', () => {
    expect(timeZoneSchema.safeParse('America/New_York').success).toBe(true);
    expect(timeZoneSchema.safeParse('Asia/Kathmandu').success).toBe(true);
    expect(timeZoneSchema.safeParse('Mars/Olympus').success).toBe(false);
  });

  it('reads local phone numbers in the chosen country', () => {
    expect(callingCode('US')).toBe('+1');
    expect(callingCode('NP')).toBe('+977');
    expect(phoneForCountry('020 7946 0958', 'GB')).toBe('+442079460958');
    expect(phoneForCountry('(201) 555-0123', 'US')).toBe('+12015550123');
    expect(phoneForCountry('+977 9841234567', 'US')).toBe('+977 9841234567');
    expect(phoneForCountry('123', 'US')).toBe('123');
  });

  it('takes the tax number of any country', () => {
    for (const tax of ['123456789', 'DE123456789', '12-3456789', '27AAPFU0939F1ZV']) {
      expect(organizationSchema.safeParse({ name: 'Acme', panNumber: tax }).success).toBe(true);
    }
    expect(organizationSchema.safeParse({ name: 'Acme', panNumber: '!' }).success).toBe(false);
  });
});

describe('one-time codes', () => {
  it('accepts codes pasted with spaces or a dash and nothing else', () => {
    for (const code of ['123456', ' 123 456 ', '123-456']) {
      expect(otpCodeSchema.parse(code)).toBe('123456');
    }
    for (const code of ['12345', '1234567', '12a456', '']) {
      expect(otpCodeSchema.safeParse(code).success).toBe(false);
    }
    expect(mfaCodeSchema.parse('123 456')).toBe('123456');
    expect(mfaCodeSchema.parse(' ABCDE-12345 ')).toBe('abcde-12345');
  });
});

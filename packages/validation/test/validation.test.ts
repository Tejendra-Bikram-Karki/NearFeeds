import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  coordinatesSchema,
  paginationQuerySchema,
  problemDetailsSchema,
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

import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-client';
import { applyApiError, safeNext } from './forms';

describe('safeNext', () => {
  it('keeps relative paths and rejects other origins', () => {
    expect(safeNext('/account/security')).toBe('/account/security');
    expect(safeNext('//evil.example')).toBe('/dashboard');
    expect(safeNext('https://evil.example')).toBe('/dashboard');
    expect(safeNext('/\\evil.example')).toBe('/dashboard');
    expect(safeNext('/\t/evil.example')).toBe('/dashboard');
    expect(safeNext('/\n//evil.example')).toBe('/dashboard');
    expect(safeNext('/..//evil.example')).toBe('/dashboard');
    expect(safeNext('/jobs?q=cook&page=2#list')).toBe('/jobs?q=cook&page=2#list');
    expect(safeNext(undefined, '/')).toBe('/');
  });
});

describe('applyApiError', () => {
  it('puts field errors on their fields and returns the rest as a form message', () => {
    const setError = vi.fn();
    const placed = applyApiError(
      new ApiError(422, 'VALIDATION_FAILED', 'Some fields need attention.', [
        { path: 'password', message: 'Too short' },
      ]),
      setError,
      ['password'],
    );
    expect(setError).toHaveBeenCalledWith('password', { message: 'Too short' });
    expect(placed).toBeNull();

    expect(applyApiError(new ApiError(401, 'INVALID_CREDENTIALS', 'Wrong'), setError, [])).toBe(
      'Wrong',
    );
  });
});

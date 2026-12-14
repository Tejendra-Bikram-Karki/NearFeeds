import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from './api-client';

/**
 * Shows API field errors next to their inputs and returns a message for the
 * whole form (or null when every error found its field).
 */
export function applyApiError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): string | null {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  let unplaced = false;
  for (const fieldError of error.fieldErrors) {
    const field = fieldError.path.split('.')[0] as Path<T>;
    if (fields.includes(field)) setError(field, { message: fieldError.message });
    else unplaced = true;
  }
  if (error.fieldErrors.length && !unplaced) return null;
  return error.message;
}

/** Only same-site relative paths are allowed as post-login destinations. */
export function safeNext(next: string | null | undefined, fallback = '/account/security'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) {
    return fallback;
  }
  return next;
}

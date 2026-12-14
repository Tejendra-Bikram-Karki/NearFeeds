import { HttpStatus, type PipeTransform } from '@nestjs/common';
import { ERROR_CODES } from '@nearfeeds/constants';
import { toFieldErrors } from '@nearfeeds/validation';
import type { z } from 'zod';
import { ProblemException } from './problem-details';

/** Validates a body or query with a shared zod schema; 422 with field errors on failure. */
export class ZodPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    throw new ProblemException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ERROR_CODES.VALIDATION_FAILED,
      'Some fields need attention.',
      toFieldErrors(result.error),
    );
  }
}

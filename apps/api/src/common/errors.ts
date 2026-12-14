import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES } from '@nearfeeds/constants';
import type { FieldError } from '@nearfeeds/validation';
import { ProblemException } from './problem-details';

export const notFound = (what = 'Not found.') =>
  new ProblemException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, what);

export const forbidden = (detail = 'You do not have permission to do this.') =>
  new ProblemException(HttpStatus.FORBIDDEN, ERROR_CODES.FORBIDDEN, detail);

export const conflict = (detail: string) =>
  new ProblemException(HttpStatus.CONFLICT, ERROR_CODES.CONFLICT, detail);

export const badRequest = (detail: string) =>
  new ProblemException(HttpStatus.BAD_REQUEST, ERROR_CODES.BAD_REQUEST, detail);

export const invalid = (detail: string, errors: FieldError[]) =>
  new ProblemException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    ERROR_CODES.VALIDATION_FAILED,
    detail,
    errors,
  );

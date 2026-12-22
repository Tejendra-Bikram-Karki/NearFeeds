import { HttpException, HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type ErrorCode } from '@nearfeeds/constants';
import type { FieldError, ProblemDetails } from '@nearfeeds/validation';

const STATUS_TO_CODE: Record<number, ErrorCode> = {
  [HttpStatus.BAD_REQUEST]: ERROR_CODES.BAD_REQUEST,
  [HttpStatus.UNAUTHORIZED]: ERROR_CODES.UNAUTHENTICATED,
  [HttpStatus.FORBIDDEN]: ERROR_CODES.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ERROR_CODES.NOT_FOUND,
  [HttpStatus.CONFLICT]: ERROR_CODES.CONFLICT,
  [HttpStatus.UNPROCESSABLE_ENTITY]: ERROR_CODES.VALIDATION_FAILED,
  [HttpStatus.TOO_MANY_REQUESTS]: ERROR_CODES.RATE_LIMITED,
  [HttpStatus.SERVICE_UNAVAILABLE]: ERROR_CODES.SERVICE_UNAVAILABLE,
};

/**
 * An HTTP error that carries its own stable code and optional field errors.
 * Services throw this; the global filter turns it into problem details.
 */
export class ProblemException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: ErrorCode,
    detail?: string,
    readonly fieldErrors?: FieldError[],
  ) {
    super(detail ?? code, status);
  }
}

function titleFor(status: number): string {
  const name = HttpStatus[status];
  if (!name) return 'Error';
  return name
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Database rules that a person can run into (two people saving at once, removing
 * something still in use) are not server faults. Services check for these first
 * with a better message; this catches the ones that slip through.
 */
function databaseProblem(exception: unknown): ProblemException | null {
  if (!(exception instanceof Error) || exception.name !== 'PrismaClientKnownRequestError') {
    return null;
  }
  switch ((exception as Error & { code?: string }).code) {
    case 'P2002':
      return new ProblemException(
        HttpStatus.CONFLICT,
        ERROR_CODES.CONFLICT,
        'That already exists. Reload the page to see the latest version.',
      );
    case 'P2003':
      return new ProblemException(
        HttpStatus.CONFLICT,
        ERROR_CODES.CONFLICT,
        'This is still used somewhere else, so it cannot be changed or removed yet.',
      );
    case 'P2025':
      return new ProblemException(
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
        'That no longer exists. Reload the page to see the latest version.',
      );
    default:
      return null;
  }
}

/** Maps any thrown value to an RFC 9457 problem body. Never leaks internals for 5xx. */
export function toProblemDetails(
  exception: unknown,
  context: { instance?: string; requestId?: string },
): ProblemDetails {
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const code =
      exception instanceof ProblemException
        ? exception.code
        : (STATUS_TO_CODE[status] ??
          (status >= 500 ? ERROR_CODES.INTERNAL_ERROR : ERROR_CODES.BAD_REQUEST));
    const response = exception.getResponse();
    const message =
      typeof response === 'object' && response !== null && 'message' in response
        ? (response as { message: unknown }).message
        : exception.message;
    // Unexpected 5xx errors never leak their message; a ProblemException's
    // detail is written for people, so it is shown even for 5xx.
    const detail =
      status >= 500 && !(exception instanceof ProblemException && exception.message !== code)
        ? undefined
        : Array.isArray(message)
          ? message.join('; ')
          : String(message);

    return {
      type: 'about:blank',
      title: titleFor(status),
      status,
      code,
      ...(detail ? { detail } : {}),
      ...(context.instance ? { instance: context.instance } : {}),
      ...(context.requestId ? { requestId: context.requestId } : {}),
      ...(exception instanceof ProblemException && exception.fieldErrors
        ? { errors: exception.fieldErrors }
        : {}),
    };
  }

  const database = databaseProblem(exception);
  if (database) return toProblemDetails(database, context);

  return {
    type: 'about:blank',
    title: titleFor(HttpStatus.INTERNAL_SERVER_ERROR),
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: ERROR_CODES.INTERNAL_ERROR,
    ...(context.instance ? { instance: context.instance } : {}),
    ...(context.requestId ? { requestId: context.requestId } : {}),
  };
}

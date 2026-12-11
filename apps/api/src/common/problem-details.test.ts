import { HttpStatus, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { ERROR_CODES } from '@nearfeeds/constants';
import { problemDetailsSchema } from '@nearfeeds/validation';
import { describe, expect, it } from 'vitest';
import { ProblemException, toProblemDetails } from './problem-details';

describe('toProblemDetails', () => {
  it('maps standard HTTP exceptions to stable codes', () => {
    const problem = toProblemDetails(new NotFoundException('Job not found'), {
      instance: '/api/v1/jobs/1',
      requestId: 'req-12345678',
    });
    expect(problem).toEqual({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      code: ERROR_CODES.NOT_FOUND,
      detail: 'Job not found',
      instance: '/api/v1/jobs/1',
      requestId: 'req-12345678',
    });
    expect(problemDetailsSchema.safeParse(problem).success).toBe(true);
  });

  it('keeps the code and field errors of a ProblemException', () => {
    const problem = toProblemDetails(
      new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.TENANT_FORBIDDEN,
        'Not your workspace',
      ),
      {},
    );
    expect(problem.code).toBe(ERROR_CODES.TENANT_FORBIDDEN);
    expect(problem.status).toBe(403);

    const invalid = toProblemDetails(
      new ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ERROR_CODES.VALIDATION_FAILED,
        'Invalid',
        [{ path: 'radiusKm', message: 'Too large' }],
      ),
      {},
    );
    expect(invalid.errors).toEqual([{ path: 'radiusKm', message: 'Too large' }]);
  });

  it('joins array messages from validation exceptions', () => {
    const problem = toProblemDetails(
      new UnprocessableEntityException(['a is required', 'b is invalid']),
      {},
    );
    expect(problem.code).toBe(ERROR_CODES.VALIDATION_FAILED);
    expect(problem.detail).toBe('a is required; b is invalid');
  });

  it('hides details of unexpected errors', () => {
    const problem = toProblemDetails(new Error('connection string leaked here'), {
      requestId: 'r-12345678',
    });
    expect(problem).toEqual({
      type: 'about:blank',
      title: 'Internal Server Error',
      status: 500,
      code: ERROR_CODES.INTERNAL_ERROR,
      requestId: 'r-12345678',
    });
  });
});

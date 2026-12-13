import { type ArgumentsHost, Catch, type ExceptionFilter, Logger } from '@nestjs/common';
import { PROBLEM_CONTENT_TYPE } from '@nearfeeds/constants';
import type { Request, Response } from 'express';
import { toProblemDetails } from './problem-details';

/** Every error leaves the API as `application/problem+json` with the request ID. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request & { id?: string }>();
    const res = http.getResponse<Response>();

    const problem = toProblemDetails(exception, {
      instance: req.originalUrl ?? req.url,
      ...(req.id ? { requestId: String(req.id) } : {}),
    });

    if (problem.status >= 500) {
      this.logger.error(
        { err: exception, requestId: problem.requestId },
        'Unhandled error while processing request',
      );
    }

    res.status(problem.status).type(PROBLEM_CONTENT_TYPE).json(problem);
  }
}

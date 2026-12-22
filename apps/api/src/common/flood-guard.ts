import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES, PROBLEM_CONTENT_TYPE } from '@nearfeeds/constants';
import type { NextFunction, Request, Response } from 'express';
import { ProblemException, toProblemDetails } from './problem-details';

/** Generous, because many people on one mobile network can share an address. */
export const FLOOD_MAX_PER_MINUTE = 1200;
const WINDOW_MS = 60_000;

/**
 * Stops one address from using up the whole server. It counts in memory, so it
 * costs nothing per request; sign-in, codes and posting have their own, much
 * tighter limits in Redis. Only requests that came through the reverse proxy
 * count: the site's own page rendering calls the API directly, for everyone.
 */
export function floodGuard(max = FLOOD_MAX_PER_MINUTE, now: () => number = Date.now) {
  let windowStart = now();
  let counts = new Map<string, number>();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.headers['x-forwarded-for'] || !req.ip) return next();
    const at = now();
    if (at - windowStart >= WINDOW_MS) {
      windowStart = at;
      counts = new Map();
    }
    const count = (counts.get(req.ip) ?? 0) + 1;
    counts.set(req.ip, count);
    if (count <= max) return next();

    const problem = toProblemDetails(
      new ProblemException(
        HttpStatus.TOO_MANY_REQUESTS,
        ERROR_CODES.RATE_LIMITED,
        'Too many requests. Please wait a minute and try again.',
      ),
      { instance: req.path },
    );
    res
      .status(problem.status)
      .set('retry-after', String(Math.ceil((windowStart + WINDOW_MS - at) / 1000)))
      .type(PROBLEM_CONTENT_TYPE)
      .json(problem);
  };
}

import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ERROR_CODES } from '@nearfeeds/constants';
import { ProblemException } from '../../common/problem-details';
import { API_CONFIG } from '../../config/config.module';
import type { ApiEnv } from '../../config/env';

/**
 * SMS delivery behind one interface. A local gateway per market (Sparrow SMS or
 * Aakash SMS) plugs in here once the account and sender ID are approved.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(@Inject(API_CONFIG) private readonly config: ApiEnv) {}

  get available(): boolean {
    return this.config.SMS_PROVIDER !== 'none';
  }

  /** Throws 503 when no SMS provider is configured. */
  assertAvailable(): void {
    if (!this.available) {
      throw new ProblemException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ERROR_CODES.SERVICE_UNAVAILABLE,
        'Phone verification is not available yet. Use an email address.',
      );
    }
  }

  send(to: string, text: string): Promise<void> {
    this.assertAvailable();
    // Log provider: development and test only (refused in production by env validation).
    this.logger.warn({ to, text }, 'SMS (log provider, not delivered)');
    return Promise.resolve();
  }
}

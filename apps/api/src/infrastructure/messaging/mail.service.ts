import { HttpStatus, Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ERROR_CODES } from '@nearfeeds/constants';
import { createTransport, type Transporter } from 'nodemailer';
import { ProblemException } from '../../common/problem-details';
import { API_CONFIG } from '../../config/config.module';
import type { ApiEnv } from '../../config/env';
import { sendWithBrevo } from './brevo';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Sends transactional email over SMTP (Mailpit locally), or over Brevo's HTTPS
 * API when BREVO_API_KEY is set.
 */
@Injectable()
export class MailService implements OnApplicationShutdown {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter;

  constructor(@Inject(API_CONFIG) private readonly config: ApiEnv) {
    this.transport = createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_SECURE,
      ...(config.SMTP_USER ? { auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } } : {}),
    });
  }

  async send(message: MailMessage): Promise<void> {
    try {
      const email = { from: this.config.EMAIL_FROM, ...message };
      if (this.config.BREVO_API_KEY) await sendWithBrevo(this.config.BREVO_API_KEY, email);
      else await this.transport.sendMail(email);
    } catch (error) {
      this.logger.error({ err: error }, 'Email delivery failed');
      // A provider outage or missing SMTP settings is a 503 with a plain
      // message, not an unexplained 500.
      throw new ProblemException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ERROR_CODES.SERVICE_UNAVAILABLE,
        'We could not send the email just now. Please try again in a few minutes.',
      );
    }
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }
}

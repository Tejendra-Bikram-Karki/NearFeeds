import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { API_CONFIG } from '../../config/config.module';
import type { ApiEnv } from '../../config/env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Sends transactional email over SMTP (Mailpit locally). Delivery moves to
 * the worker's notification queue in the notifications milestone.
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
      await this.transport.sendMail({ from: this.config.EMAIL_FROM, ...message });
    } catch (error) {
      this.logger.error({ err: error }, 'Email delivery failed');
      throw error;
    }
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }
}

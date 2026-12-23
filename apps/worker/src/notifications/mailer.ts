import { createTransport } from 'nodemailer';
import type { WorkerEnv } from '../config/env';
import { sendWithBrevo } from './brevo';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
  close?(): void;
}

/** Injection token for the mail transport, so tests can swap in a fake. */
export const MAILER = Symbol('MAILER');

/** Brevo's HTTPS API when BREVO_API_KEY is set, SMTP otherwise. */
export function createMailer(config: WorkerEnv): Mailer {
  const apiKey = config.BREVO_API_KEY;
  if (!apiKey) return smtpMailer(config);
  return { send: (message) => sendWithBrevo(apiKey, { from: config.EMAIL_FROM, ...message }) };
}

/** SMTP delivery (Mailpit locally). */
export function smtpMailer(config: WorkerEnv): Mailer {
  const transport = createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    ...(config.SMTP_USER ? { auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } } : {}),
  });
  return {
    async send(message) {
      await transport.sendMail({ from: config.EMAIL_FROM, ...message });
    },
    close: () => transport.close(),
  };
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A plain, branded email for one notification. */
export function renderNotificationEmail(input: {
  name: string;
  title: string;
  body: string;
  url: string | null;
  settingsUrl: string;
}): Omit<MailMessage, 'to'> {
  const greeting = `Namaste ${input.name.split(/\s+/)[0] ?? ''},`.replace(' ,', ',');
  const text = [
    greeting,
    '',
    input.body,
    '',
    ...(input.url ? [`Open NearFeeds: ${input.url}`, ''] : []),
    '— NearFeeds',
  ].join('\n');
  const button = input.url
    ? `<p style="margin:24px 0"><a href="${escape(input.url)}" style="background:#6629fa;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;display:inline-block">Open NearFeeds</a></p>`
    : '';
  const html = `<!doctype html><html><body style="margin:0;background:#f7f7f9;font-family:Inter,Segoe UI,Arial,sans-serif;color:#17151f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border:1px solid #e3e2ea;border-radius:12px" cellpadding="0" cellspacing="0">
<tr><td style="padding:24px 28px 0;font-size:18px;font-weight:700">Near<span style="color:#6629fa">Feeds</span></td></tr>
<tr><td style="padding:16px 28px 28px">
<h1 style="font-size:20px;line-height:1.3;margin:8px 0 16px">${escape(input.title)}</h1>
<p style="margin:0 0 12px">${escape(greeting)}</p>
<p style="margin:0;line-height:1.6">${escape(input.body)}</p>
${button}
</td></tr></table>
<p style="font-size:12px;color:#5d5a6b;margin:16px 0 0">You get this email because of activity on your NearFeeds account. <a href="${escape(input.settingsUrl)}" style="color:#5d5a6b">Account settings</a></p>
</td></tr></table></body></html>`;
  return { subject: input.title, text, html };
}

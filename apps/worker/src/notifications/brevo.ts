const ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 15_000;

export interface BrevoMessage {
  /** "Name <address>" or a bare address. */
  from: string;
  to: string;
  subject: string;
  text: string;
  html?: string | undefined;
}

/** Brevo refused the message. Holds its answer, never the API key. */
export class BrevoError extends Error {
  override readonly name = 'BrevoError';
  constructor(
    readonly status: number,
    readonly code: string,
    detail: string,
  ) {
    super(`Brevo answered ${status} ${code}: ${detail}`);
  }
}

export function parseSender(from: string): { email: string; name?: string } {
  const match = /^\s*"?([^"<]*?)"?\s*<([^<>\s]+)>\s*$/.exec(from);
  if (!match?.[2]) return { email: from.trim() };
  return match[1] ? { email: match[2], name: match[1] } : { email: match[2] };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Brevo requires an HTML body, so a text-only message is wrapped as it is. */
const textAsHtml = (text: string) =>
  `<p style="font-family:Arial,sans-serif;white-space:pre-line">${escapeHtml(text)}</p>`;

/**
 * Sends one email over Brevo's HTTPS API instead of SMTP. It uses port 443, so it
 * works on hosts that block mail ports and does not depend on Brevo's SMTP server
 * name. The API has the same file (apps/api/src/infrastructure/messaging/brevo.ts);
 * change both together.
 */
export async function sendWithBrevo(apiKey: string, message: BrevoMessage): Promise<void> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: parseSender(message.from),
      to: [{ email: message.to }],
      subject: message.subject,
      textContent: message.text,
      htmlContent: message.html ?? textAsHtml(message.text),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.ok) {
    await res.body?.cancel();
    return;
  }
  const answer = (await res.json().catch(() => null)) as {
    code?: unknown;
    message?: unknown;
  } | null;
  throw new BrevoError(
    res.status,
    typeof answer?.code === 'string' ? answer.code : 'unknown',
    typeof answer?.message === 'string' ? answer.message.slice(0, 300) : 'no details',
  );
}

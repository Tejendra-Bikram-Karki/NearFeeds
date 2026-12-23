import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

export const workerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Most database connections the worker keeps open. It handles one job at a time. */
  WORKER_DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(3),
  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  EMAIL_FROM: z.string().min(3).default('NearFeeds <no-reply@nearfeeds.local>'),
  /** Set it to send email over Brevo's HTTPS API; the SMTP settings are then unused. */
  BREVO_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((key) => key || undefined),
  WEB_PUBLIC_URL: z.url().default('http://localhost:3000'),
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export function parseWorkerEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
  const result = workerEnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid worker environment:\n${problems}`);
  }
  return result.data;
}

/** Loads the repository's root .env in local development; real variables always win. */
export function loadLocalEnvFile(): void {
  if (process.env['NODE_ENV'] === 'production') return;
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return;
    }
  }
}

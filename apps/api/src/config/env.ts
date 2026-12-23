import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

export const apiEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    /**
     * Most database connections this API keeps open. Each one costs PostgreSQL
     * about 5 to 10 MB, so small servers keep it low (4 on a 1 GB server).
     */
    DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    SWAGGER_ENABLED: booleanString.default(false),
    /** Send session cookies over HTTPS only. Defaults to on in production. */
    SESSION_COOKIE_SECURE: booleanString.optional(),
    /**
     * Reverse proxies in front of the API in production, so req.ip is the
     * visitor's address. 1 behind Caddy or a load balancer; 2 when another
     * proxy (such as Vercel) forwards to a hosted API.
     */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
    /** 32 random bytes, base64. Encrypts TOTP secrets at rest (AES-256-GCM). */
    MFA_ENCRYPTION_KEY: z.string().refine((value) => Buffer.from(value, 'base64').length === 32, {
      message: 'must be 32 bytes encoded as base64 (openssl rand -base64 32)',
    }),
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(1025),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_SECURE: booleanString.default(false),
    EMAIL_FROM: z.string().min(3).default('NearFeeds <no-reply@nearfeeds.local>'),
    /** Set it to send email over Brevo's HTTPS API; the SMTP settings are then unused. */
    BREVO_API_KEY: z
      .string()
      .trim()
      .optional()
      .transform((key) => key || undefined),
    /**
     * SMS delivery. `log` writes codes to the API log and is refused in
     * production. `none` disables phone codes (they return 503).
     */
    SMS_PROVIDER: z.enum(['log', 'none']).default('log'),
    SEED_SUPER_ADMIN_EMAIL: z.string().optional(),
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_BUCKET: z.string().min(3).default('nearfeeds-local'),
    S3_ACCESS_KEY_ID: z.string().min(1).default('local'),
    S3_SECRET_ACCESS_KEY: z.string().min(1).default('local'),
    S3_FORCE_PATH_STYLE: booleanString.default(false),
    /** Origin of the web app, used in emailed links. */
    WEB_PUBLIC_URL: z.url().default('http://localhost:3000'),
    /**
     * Google Gemini key for AI applicant evaluation. Optional: without it the
     * feature reports that it is not set up. Only anonymised data is sent.
     */
    GEMINI_API_KEY: z
      .string()
      .optional()
      .transform((v) => v || undefined),
    /** A model id or alias; the "-latest" alias follows Google's current Flash-Lite. */
    GEMINI_MODEL: z.string().min(1).default('gemini-flash-lite-latest'),
    GEMINI_API_BASE: z.url().default('https://generativelanguage.googleapis.com/v1beta'),
    /**
     * OpenStreetMap Overpass endpoints for importing places, comma-separated. When
     * set they replace the built-in public servers. Admins can add more in
     * Admin > Settings (import.overpass_urls). Data is ODbL: listings credit
     * "OpenStreetMap contributors".
     */
    OVERPASS_URL: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((url) => url.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url())),
    /**
     * Nominatim-compatible geocoder for worldwide place search, such as a
     * self-hosted Nominatim or a commercial provider. Unset, place search uses
     * the built-in gazetteer only. Public nominatim.openstreetmap.org allows
     * light use only (one request a second, with attribution).
     */
    GEOCODER_URL: z.url().optional(),
    /** Turns off login and code rate limits for end-to-end tests. Refused in production. */
    RATE_LIMITS_ENABLED: booleanString.default(true),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.RATE_LIMITS_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['RATE_LIMITS_ENABLED'],
        message: 'rate limits cannot be turned off in production',
      });
    }
    if (env.NODE_ENV === 'production' && env.SMS_PROVIDER === 'log') {
      ctx.addIssue({
        code: 'custom',
        path: ['SMS_PROVIDER'],
        message: 'the log provider prints codes and is not allowed in production',
      });
    }
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

/**
 * Validates the environment once at startup. The process refuses to start
 * with a clear list of problems rather than failing later on first use.
 */
export function parseApiEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  // A setting left blank in .env (`GEOCODER_URL=`) means "not set", so optional
  // settings stay off and defaulted ones use their default instead of failing.
  const set = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ''),
  );
  const result = apiEnvSchema.safeParse(set);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => {
        const key = issue.path.join('.');
        const missing = issue.code === 'invalid_type' && set[key] === undefined;
        return `  - ${key}: ${missing ? 'is missing' : issue.message}`;
      })
      .join('\n');
    throw new Error(
      `Invalid API environment:\n${problems}\nFix these in the .env file at the repository root (see .env.example), then start the API again.`,
    );
  }
  return result.data;
}

/**
 * Loads the repository's root .env in local development. Production and CI
 * provide real environment variables, and existing variables always win.
 */
export function loadLocalEnvFile(): void {
  if (process.env['NODE_ENV'] === 'production') return;
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return;
    }
  }
}

import {
  DEFAULT_PHONE_COUNTRY,
  OTP_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  TOTP_DIGITS,
} from '@nearfeeds/constants';
import {
  type CountryCode,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/max';
import { z } from 'zod';
import { timeZoneSchema } from './common';
import { paginationQuerySchema } from './pagination';

/**
 * Normalizes a phone number to E.164. Numbers without a country code are
 * read as numbers of the first market (forms send E.164 with the +code). Returns null for anything that is not a valid number.
 */
export function normalizePhone(
  input: string,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY,
): string | null {
  const parsed = parsePhoneNumberFromString(input.trim(), defaultCountry);
  if (!parsed?.isValid()) return null;
  return parsed.number;
}

/** "+977" for NP, "+1" for US; null for a country without phone numbering data. */
export function callingCode(country: string): string | null {
  return isSupportedCountry(country) ? `+${getCountryCallingCode(country)}` : null;
}

/**
 * Turns a number typed in a form into E.164 using the country the person
 * picked, so "0612345678" with France becomes "+33612345678". Numbers that
 * already start with + are left alone. Invalid input is returned unchanged
 * for the schema to reject with a helpful message.
 */
export function phoneForCountry(input: string, country: string | null | undefined): string {
  const text = input.trim();
  if (!text || text.startsWith('+') || !country || !isSupportedCountry(country)) return text;
  return normalizePhone(text, country) ?? text;
}

export const emailSchema = z
  .string()
  .trim()
  .max(254)
  .pipe(z.email({ message: 'Enter a valid email address.' }))
  .transform((email) => email.toLowerCase());

export const phoneSchema = z
  .string()
  .trim()
  .min(1, 'Enter a phone number.')
  .max(32)
  .transform((value, ctx) => {
    const phone = normalizePhone(value);
    if (!phone) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number.' });
      return z.NEVER;
    }
    return phone;
  });

/** Length is the rule that matters (NIST SP 800-63B); no composition rules. */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters.`);

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter your full name.')
  .max(120, 'Use at most 120 characters.');

/** Codes are often pasted or shown as "123 456" or "123-456". */
export const otpCodeSchema = z
  .string()
  .transform((code) => code.replace(/[\s-]/g, ''))
  .pipe(
    z.string().regex(new RegExp(`^\\d{${OTP_LENGTH}}$`), `Enter the ${OTP_LENGTH}-digit code.`),
  );

/** A TOTP code, or a recovery code in the form xxxxx-xxxxx. */
export const mfaCodeSchema = z
  .string()
  .transform((code) => code.replace(/\s/g, '').toLowerCase())
  .pipe(
    z
      .string()
      .regex(
        new RegExp(`^(\\d{${TOTP_DIGITS}}|[a-z0-9]{5}-[a-z0-9]{5})$`),
        'Enter the code from your authenticator app or a recovery code.',
      ),
  );

/** An email address or a phone number, decided by the presence of "@". */
export const identifierSchema = z
  .string()
  .trim()
  .min(1, 'Enter your email or phone number.')
  .max(254)
  .transform((value, ctx) => {
    if (value.includes('@')) {
      const email = emailSchema.safeParse(value);
      if (email.success) return { kind: 'email' as const, value: email.data };
    } else {
      const phone = normalizePhone(value);
      if (phone) return { kind: 'phone' as const, value: phone };
    }
    ctx.addIssue({ code: 'custom', message: 'Enter a valid email or phone number.' });
    return z.NEVER;
  });
export type Identifier = z.output<typeof identifierSchema>;

export const registerSchema = z
  .object({
    fullName: fullNameSchema,
    email: z.union([z.literal(''), emailSchema]).optional(),
    phone: z.union([z.literal(''), phoneSchema]).optional(),
    password: passwordSchema,
    /** The browser's IANA time zone, so dates in messages read in local time. */
    timeZone: timeZoneSchema.optional(),
  })
  .transform(({ email, phone, ...rest }) => ({
    ...rest,
    email: email || undefined,
    phone: phone || undefined,
  }))
  .refine((value) => value.email ?? value.phone, {
    message: 'Enter an email address or a phone number.',
    path: ['email'],
  });
export type RegisterInput = z.input<typeof registerSchema>;

export const verificationChannelSchema = z.enum(['email', 'sms']);

export const sendCodeSchema = z.object({
  identifier: identifierSchema,
});

export const verifyCodeSchema = z.object({
  identifier: identifierSchema,
  code: otpCodeSchema,
});

export const loginSchema = z.object({
  identifier: identifierSchema,
  password: z.string().min(1, 'Enter your password.').max(PASSWORD_MAX_LENGTH),
});
export type LoginInput = z.input<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ identifier: identifierSchema });

export const resetPasswordSchema = z.object({
  identifier: identifierSchema,
  code: otpCodeSchema,
  password: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: passwordSchema,
});

export const mfaVerifySchema = z.object({ code: mfaCodeSchema });
export const mfaConfirmSchema = z.object({
  code: z
    .string()
    .transform((code) => code.replace(/\s/g, ''))
    .pipe(z.string().regex(new RegExp(`^\\d{${TOTP_DIGITS}}$`), 'Enter the 6-digit code.')),
});
export const mfaDisableSchema = z.object({
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  code: mfaCodeSchema,
});

export const disableUserSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason.').max(500),
});

export const roleGrantSchema = z.object({
  roleKey: z.string().trim().min(1).max(64),
  /** The granting admin's own password; required to grant Super Admin. */
  confirmPassword: z.string().max(PASSWORD_MAX_LENGTH).optional(),
});

export const auditLogQuerySchema = paginationQuerySchema.extend({
  action: z.string().trim().max(100).optional(),
  actorUserId: z.uuid().optional(),
  targetId: z.string().trim().max(100).optional(),
});

export const adminUserListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(254).optional(),
  status: z.enum(['pending_verification', 'active', 'disabled']).optional(),
});

/** Personal settings a member can change themselves. */
export const preferencesSchema = z
  .object({ employerMode: z.boolean(), timeZone: timeZoneSchema })
  .partial()
  .refine((p) => p.employerMode !== undefined || p.timeZone !== undefined, 'Nothing to update.');

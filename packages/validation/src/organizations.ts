import {
  COMPANY_SIZES,
  DOCUMENT_RULES,
  LOCATION_SOURCES,
  ORGANIZATION_PERMISSIONS,
  ORGANIZATION_TYPES,
} from '@nearfeeds/constants';
import { z } from 'zod';
import { emailSchema, phoneSchema } from './auth';
import { optionalCountrySchema } from './common';

/** Optional text: trims, and turns an empty string into undefined. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .optional()
    .transform((v) => (v ? v : undefined));

const optionalPhone = z
  .union([z.literal(''), phoneSchema])
  .optional()
  .transform((v) => v || undefined);
const optionalEmail = z
  .union([z.literal(''), emailSchema])
  .optional()
  .transform((v) => v || undefined);

/**
 * A place anywhere in the world. Address parts are generic: municipality is
 * the town or city, district the county or district, province the state,
 * province or region, and ward a neighbourhood or postcode.
 */
export const locationInputSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  source: z.enum(LOCATION_SOURCES),
  accuracyM: z.number().int().min(0).max(100_000).optional(),
  addressLine: optionalText(200),
  ward: optionalText(20),
  municipality: optionalText(100),
  district: optionalText(100),
  province: optionalText(100),
  countryCode: optionalCountrySchema,
});
export type LocationInput = z.output<typeof locationInputSchema>;

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Use at least 3 characters.')
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens.');

const currentYear = new Date().getUTCFullYear();

export const organizationSchema = z.object({
  name: z.string().trim().min(2, 'Enter the organization name.').max(150),
  legalName: optionalText(200),
  type: z.enum(ORGANIZATION_TYPES).default('private_company'),
  industry: optionalText(100),
  size: z
    .union([z.literal(''), z.enum(COMPANY_SIZES)])
    .optional()
    .transform((v) => v || undefined),
  description: optionalText(5000),
  website: z
    .union([z.literal(''), z.url({ protocol: /^https?$/, message: 'Enter a full web address.' })])
    .optional()
    .transform((v) => v || undefined),
  email: optionalEmail,
  phone: optionalPhone,
  /** Tax number (PAN, VAT, EIN, GST...). Kept as panNumber for older clients. */
  panNumber: z
    .union([
      z.literal(''),
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9][A-Z0-9 ./-]{2,28}[A-Z0-9]$/, 'Enter the tax number as written.'),
    ])
    .optional()
    .transform((v) => v || undefined),
  registrationNumber: optionalText(50),
  /** Opt-in AI applicant evaluation; off until the employer turns it on. */
  aiReviewEnabled: z.boolean().optional(),
  foundedYear: z
    .union([z.literal(''), z.coerce.number().int().min(1800).max(currentYear)])
    .optional()
    .transform((v) => (v === '' ? undefined : v)),
});
export const createOrganizationSchema = organizationSchema.extend({
  slug: z
    .union([z.literal(''), slugSchema])
    .optional()
    .transform((v) => v || undefined),
});
export const updateOrganizationSchema = organizationSchema.partial();

export const branchSchema = z.object({
  name: z.string().trim().min(2, 'Enter a branch name.').max(150),
  location: locationInputSchema,
  phone: optionalPhone,
  email: optionalEmail,
  isHeadquarters: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
export const updateBranchSchema = branchSchema.partial();

export const invitationSchema = z.object({
  email: emailSchema,
  roleId: z.uuid('Choose a role.'),
});

export const memberRolesSchema = z.object({
  roleIds: z.array(z.uuid()).min(1, 'Choose at least one role.').max(10),
});

const orgPermissionValues = Object.values(ORGANIZATION_PERMISSIONS) as [string, ...string[]];

export const customRoleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: optionalText(300),
  permissions: z
    .array(z.enum(orgPermissionValues))
    .min(1, 'Choose at least one permission.')
    .refine((p) => !p.includes(ORGANIZATION_PERMISSIONS.OWNERSHIP_TRANSFER), {
      message: 'Only the owner can transfer ownership.',
    }),
});
export const updateCustomRoleSchema = customRoleSchema.partial();

export const transferOwnershipSchema = z.object({
  memberId: z.uuid(),
  password: z.string().min(1, 'Enter your password.').max(128),
});

export const documentUploadSchema = z
  .object({
    kind: z.enum([
      'resume',
      'verification',
      'avatar',
      'cover',
      'post_image',
      'listing_image',
      'event_poster',
      'reel_video',
      'payment_proof',
    ]),
    fileName: z.string().trim().min(1).max(200),
    contentType: z.string().trim().min(1).max(100),
    sizeBytes: z.number().int().min(1),
    organizationId: z.uuid().optional(),
  })
  .superRefine((d, ctx) => {
    const rules = DOCUMENT_RULES[d.kind];
    if (!(rules.contentTypes as readonly string[]).includes(d.contentType)) {
      ctx.addIssue({
        code: 'custom',
        path: ['contentType'],
        message:
          d.kind === 'resume'
            ? 'Upload a PDF or Word file.'
            : d.kind === 'verification' || d.kind === 'payment_proof'
              ? 'Upload a PDF, JPG, PNG or WebP file.'
              : d.kind === 'reel_video'
                ? 'Upload an MP4, WebM or MOV video.'
                : 'Upload a JPG, PNG or WebP image.',
      });
    }
    if (d.sizeBytes > rules.maxBytes) {
      ctx.addIssue({
        code: 'custom',
        path: ['sizeBytes'],
        message: `The file must be ${rules.maxBytes / 1024 / 1024} MB or smaller.`,
      });
    }
    if ((d.kind === 'verification') !== Boolean(d.organizationId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['organizationId'],
        message: 'Verification documents belong to an organization.',
      });
    }
  });

export const verificationRequestSchema = z.object({
  documentIds: z.array(z.uuid()).min(1, 'Upload at least one document.').max(10),
  note: optionalText(1000),
});

export const verificationDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reason: optionalText(1000),
});

export const organizationStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
  reason: z.string().trim().min(3).max(500),
});

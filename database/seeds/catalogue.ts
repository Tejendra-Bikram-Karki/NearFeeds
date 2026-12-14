import type { PrismaClient } from '../src/client';

/** Sector registry (SRS Part 8). Only Jobs is open in Phase 1. */
export const SECTORS = [
  { slug: 'jobs', name: 'Jobs', icon: 'briefcase', isActive: true },
  { slug: 'shops', name: 'Shops', icon: 'store', isActive: false },
  { slug: 'offers', name: 'Offers', icon: 'tag', isActive: false },
  { slug: 'services', name: 'Services', icon: 'wrench', isActive: false },
  { slug: 'rentals', name: 'Rentals', icon: 'home', isActive: false },
  { slug: 'events', name: 'Events', icon: 'calendar', isActive: false },
  { slug: 'education', name: 'Education', icon: 'graduation-cap', isActive: false },
  { slug: 'products', name: 'Products', icon: 'package', isActive: false },
  { slug: 'freelance', name: 'Freelance', icon: 'laptop', isActive: false },
  { slug: 'community', name: 'Community', icon: 'users', isActive: false },
] as const;

export const FEATURE_FLAGS = [
  {
    key: 'auth.phone_signup',
    enabled: true,
    description: 'Allow sign-up and login with a phone number and SMS code.',
  },
  {
    key: 'auth.google_login',
    enabled: false,
    description: 'Show "Continue with Google". Off until OAuth is configured.',
  },
  {
    key: 'auth.mfa_for_platform_roles',
    enabled: true,
    description: 'Require two-factor sign-in for every platform role.',
  },
] as const;

/** Creates missing sectors and flags. Never overwrites what an admin changed. */
export async function seedCatalogue(prisma: PrismaClient): Promise<void> {
  for (const [index, sector] of SECTORS.entries()) {
    await prisma.sector.upsert({
      where: { slug: sector.slug },
      create: { ...sector, sortOrder: (index + 1) * 10 },
      update: {},
    });
  }
  for (const flag of FEATURE_FLAGS) {
    await prisma.featureFlag.upsert({
      where: { key: flag.key },
      create: flag,
      update: { description: flag.description },
    });
  }
}

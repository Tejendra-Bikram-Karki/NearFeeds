import type { PrismaClient } from '../src/client';

/**
 * Starter packages in Nepali rupees (minor units: paisa). Admins change or
 * replace them in Admin > Billing. Seeding never overwrites an edited package.
 */
export const STARTER_PACKAGES = [
  {
    code: 'job-post-single',
    kind: 'job_post',
    name: 'Single job post',
    description: 'Publish one vacancy for 30 days.',
    priceMinor: 50_000,
    quantity: 1,
    durationDays: 90,
    perks: ['Live for 30 days', 'Nearby candidate matches', 'Applicant tracking'],
    sortOrder: 10,
  },
  {
    code: 'job-post-pack-5',
    kind: 'job_post',
    name: 'Hiring pack (5 posts)',
    description: 'Five job posts to use within six months.',
    priceMinor: 200_000,
    quantity: 5,
    durationDays: 180,
    perks: ['5 job posts', 'Save 20%', 'Use within 6 months'],
    highlight: true,
    sortOrder: 20,
  },
  {
    code: 'premium-job-7',
    kind: 'premium_job',
    name: 'Premium job, 7 days',
    description:
      'Top of nearby search, Premium badge, twice the reach and alerts to matching job seekers.',
    priceMinor: 75_000,
    durationDays: 7,
    perks: [
      'Shown first nearby',
      'Premium badge',
      '2x discovery radius',
      'Sent to matching job seekers',
    ],
    sortOrder: 30,
  },
  {
    code: 'premium-job-30',
    kind: 'premium_job',
    name: 'Premium job, 30 days',
    description: 'A full month at the top of nearby search.',
    priceMinor: 250_000,
    durationDays: 30,
    perks: [
      'Shown first nearby',
      'Premium badge',
      '2x discovery radius',
      'Sent to matching job seekers',
    ],
    highlight: true,
    sortOrder: 40,
  },
  {
    code: 'listing-post-single',
    kind: 'listing_post',
    name: 'Business listing',
    description: 'Publish one place, offer or tour on Explore.',
    priceMinor: 30_000,
    durationDays: 90,
    perks: ['Map pin and directions', 'Photos and opening hours'],
    sortOrder: 50,
  },
  {
    code: 'featured-listing-7',
    kind: 'featured_listing',
    name: 'Featured listing, 7 days',
    description: 'First on Explore with a Featured badge.',
    priceMinor: 50_000,
    durationDays: 7,
    perks: ['Shown first on Explore', 'Featured badge', 'Wider reach'],
    sortOrder: 60,
  },
  {
    code: 'org-verification',
    kind: 'org_verification',
    name: 'Business verification',
    description: 'Our team checks your documents and adds the Business Verified badge.',
    priceMinor: 100_000,
    durationDays: 365,
    perks: [
      'Business Verified badge',
      'Jobs go live without waiting for review',
      'More applicant trust',
    ],
    sortOrder: 70,
  },
  {
    code: 'sponsored-ad-1000',
    kind: 'sponsored_ad',
    name: 'Sponsored reel, 1,000 views',
    description: 'Run one sponsored reel on Earn for up to 1,000 rewarded views.',
    priceMinor: 150_000,
    adViews: 1000,
    durationDays: 90,
    perks: ['1,000 rewarded views', 'Link button to your site'],
    sortOrder: 80,
  },
  {
    code: 'event-hosting',
    kind: 'event_hosting',
    name: 'Event hosting',
    description:
      'Host one event on Explore: a hackathon, meetup, match, gig, class or anything else.',
    priceMinor: 30_000,
    perks: [
      'Listed on Explore for people nearby',
      'Interested, Joining and sign-up form',
      'Participant list with Excel export',
    ],
    sortOrder: 90,
  },
] as const;

export const STARTER_GATEWAYS = [
  {
    method: 'wallet',
    displayName: 'NearFeeds wallet',
    instructions: 'Pay instantly from your organization wallet.',
    enabled: true,
    sortOrder: 10,
  },
  {
    method: 'esewa',
    displayName: 'eSewa',
    instructions: 'Pay with your eSewa account.',
    publicConfig: { productCode: 'EPAYTEST' },
    sortOrder: 20,
  },
  {
    method: 'khalti',
    displayName: 'Khalti',
    instructions: 'Pay with Khalti, mobile banking or cards in Nepal.',
    sortOrder: 30,
  },
  {
    method: 'connectips',
    displayName: 'connectIPS',
    instructions: 'Pay straight from your account at any bank in Nepal.',
    publicConfig: { merchantId: '', appId: '', appName: '' },
    sortOrder: 35,
  },
  {
    method: 'stripe',
    displayName: 'Card',
    instructions: 'Pay by Visa, Mastercard or another card, from any country.',
    sortOrder: 40,
  },
  {
    method: 'paypal',
    displayName: 'PayPal',
    instructions: 'Pay with your PayPal balance or a card, from any country.',
    publicConfig: { clientId: '' },
    sortOrder: 45,
  },
  {
    method: 'bank_transfer',
    displayName: 'Bank transfer or deposit',
    instructions:
      'Transfer the total to the account below, then enter your transfer reference and upload the receipt. We confirm it within one working day.',
    publicConfig: {
      bankName: '',
      accountName: '',
      accountNumber: '',
      branch: '',
      swift: '',
      iban: '',
      requireReceipt: 'yes',
    },
    sortOrder: 50,
  },
] as const;

export async function seedBilling(prisma: PrismaClient): Promise<void> {
  for (const p of STARTER_PACKAGES) {
    await prisma.billingPackage.upsert({
      where: { code: p.code },
      create: { ...p, perks: [...p.perks], currency: 'NPR' },
      update: {},
    });
  }
  for (const g of STARTER_GATEWAYS) {
    await prisma.paymentGateway.upsert({
      where: { method: g.method },
      create: { ...g, publicConfig: 'publicConfig' in g ? { ...g.publicConfig } : {} },
      update: {},
    });
  }
}

export const STARTER_PAGES = [
  {
    slug: 'about',
    title: 'About NearFeeds',
    metaDescription:
      'NearFeeds connects people with jobs, shops, places and opportunities around them.',
    body: '# Opportunities around you\n\nNearFeeds is a location-first marketplace. Job seekers find work close to home, employers find candidates nearby, and everyone discovers shops, places, offers and people around them.\n\n## Why nearby matters\n\n- Shorter commutes and faster hiring\n- Local businesses reach local customers\n- Every listing has a map pin and directions',
  },
  {
    slug: 'terms',
    title: 'Terms of use',
    metaDescription: 'The rules for using NearFeeds.',
    body: '# Terms of use\n\nBy using NearFeeds you agree to post only real, legal opportunities and to treat others with respect.\n\n## Posting rules\n\n- Never ask applicants for money to apply or to get a job\n- Do not discriminate by gender, caste, religion, ethnicity, disability or age unless the law requires it\n- Describe pay, location and duties honestly\n\nWe may remove content that breaks these rules and suspend accounts that repeat it.',
  },
  {
    slug: 'privacy',
    title: 'Privacy policy',
    metaDescription: 'How NearFeeds collects, uses and protects your information.',
    body: '# Privacy policy\n\nWe collect what you give us to run NearFeeds: your account, profile and listings. Candidates choose who can discover them, and exact home locations are never shown.\n\n## Your choices\n\n- Hide or pause your profile at any time\n- Download or delete your data from your account settings\n- Contact us about any privacy question',
  },
  {
    slug: 'refunds',
    title: 'Payments and refunds',
    metaDescription: 'How payments, wallet balances and refunds work on NearFeeds.',
    body: '# Payments and refunds\n\nPrices are shown before you pay, including any tax. Payments are confirmed by the payment provider before anything is published.\n\n## Refunds\n\n- If a paid job or listing is declined by our reviewers, the payment returns to your NearFeeds wallet\n- Unused wallet balance can be refunded on request\n- Bank transfers are refunded to the same account',
  },
] as const;

export async function seedPages(prisma: PrismaClient): Promise<void> {
  for (const [i, p] of STARTER_PAGES.entries()) {
    await prisma.cmsPage.upsert({
      where: { slug: p.slug },
      create: { ...p, isPublished: true, sortOrder: (i + 1) * 10 },
      update: {},
    });
  }
}

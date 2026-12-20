import { MODULE_INFO, PLATFORM_MODULES, moduleFlagKey } from '@nearfeeds/constants';
import type { PrismaClient } from '../src/client';

/**
 * Sector registry (SRS Part 8). Only Jobs is open at first; a platform admin
 * switches the others on from the admin area. `kind` picks the listing form
 * and page layout a sector uses.
 */
export const SECTORS = [
  {
    slug: 'jobs',
    name: 'Jobs',
    icon: 'briefcase',
    isActive: true,
    description: 'Jobs near you, ranked by fit and distance.',
    kind: 'job',
  },
  {
    slug: 'shops',
    name: 'Shops',
    icon: 'store',
    isActive: false,
    description: 'Local shops and stores around you.',
    kind: 'place',
  },
  {
    slug: 'restaurants',
    name: 'Restaurants',
    icon: 'utensils',
    isActive: false,
    description: 'Places to eat and drink nearby.',
    kind: 'place',
  },
  {
    slug: 'stays',
    name: 'Hotels and stays',
    icon: 'bed',
    isActive: false,
    description: 'Hotels, guest houses and homestays.',
    kind: 'place',
  },
  {
    slug: 'offers',
    name: 'Offers',
    icon: 'tag',
    isActive: false,
    description: 'Discounts and deals from businesses near you.',
    kind: 'offer',
  },
  {
    slug: 'tours',
    name: 'Tours and travel',
    icon: 'map',
    isActive: false,
    description: 'Treks, tours and trips run by local operators.',
    kind: 'tour',
  },
  {
    slug: 'services',
    name: 'Services',
    icon: 'wrench',
    isActive: false,
    description: 'Repairs, cleaning, tutoring and more.',
    kind: 'place',
  },
  {
    slug: 'rentals',
    name: 'Rentals',
    icon: 'home',
    isActive: false,
    description: 'Rooms, flats and things to rent.',
    kind: 'place',
  },
  {
    slug: 'events',
    name: 'Events',
    icon: 'calendar',
    isActive: false,
    description:
      'Hackathons, meetups, matches, gigs and classes near you. Host your own or join one.',
    kind: 'event',
  },
  {
    slug: 'education',
    name: 'Education',
    icon: 'graduation-cap',
    isActive: false,
    description: 'Schools, colleges and courses.',
    kind: 'place',
  },
  {
    slug: 'products',
    name: 'Products',
    icon: 'package',
    isActive: false,
    description: 'Things for sale from local sellers.',
    kind: 'offer',
  },
  {
    slug: 'freelance',
    name: 'Freelance',
    icon: 'laptop',
    isActive: false,
    description: 'Short gigs and freelance work.',
    kind: 'job',
  },
  {
    slug: 'community',
    name: 'Community',
    icon: 'users',
    isActive: false,
    description: 'Groups and notices from your area.',
    kind: 'place',
  },
  {
    slug: 'walk',
    name: 'Walk Together',
    icon: 'footprints',
    isActive: false,
    description:
      'Adults find people nearby to walk with. Approximate areas only, and both must say yes before chatting.',
    kind: 'people',
  },
  {
    slug: 'earn',
    name: 'Earn',
    icon: 'play',
    isActive: false,
    description:
      'Watch short videos, like, comment and share, and collect points for sponsored reels.',
    kind: 'media',
  },
] as const;

/** Starter categories for the non-job sectors. */
export const SECTOR_CATEGORIES: Record<string, [string, string][]> = {
  shops: [
    ['grocery', 'Grocery and supermarkets'],
    ['electronics', 'Electronics and mobiles'],
    ['fashion', 'Clothing and fashion'],
    ['pharmacy', 'Pharmacy and health'],
    ['hardware', 'Hardware and building'],
    ['books-stationery', 'Books and stationery'],
    ['furniture', 'Furniture and home'],
    ['other', 'Other shops'],
  ],
  restaurants: [
    ['cafe', 'Cafes and bakeries'],
    ['nepali', 'Nepali and momo'],
    ['fast-food', 'Fast food'],
    ['indian', 'Indian'],
    ['chinese-asian', 'Chinese and Asian'],
    ['continental', 'Continental'],
    ['bars', 'Bars and lounges'],
    ['other', 'Other places to eat'],
  ],
  stays: [
    ['hotels', 'Hotels'],
    ['guest-houses', 'Guest houses'],
    ['homestays', 'Homestays'],
    ['resorts', 'Resorts'],
    ['hostels', 'Hostels'],
  ],
  offers: [
    ['food-drink', 'Food and drink'],
    ['fashion', 'Fashion'],
    ['electronics', 'Electronics'],
    ['beauty', 'Beauty and wellness'],
    ['travel', 'Travel and stays'],
    ['services', 'Services'],
    ['other', 'Other offers'],
  ],
  services: [
    ['health', 'Clinics and health'],
    ['beauty', 'Salons and beauty'],
    ['finance', 'Banks and money'],
    ['vehicles', 'Vehicles and fuel'],
    ['repairs', 'Repairs, laundry and tailoring'],
    ['other', 'Other services'],
  ],
  education: [
    ['kindergartens', 'Kindergartens'],
    ['schools', 'Schools'],
    ['colleges', 'Colleges and universities'],
    ['training', 'Training and language schools'],
    ['other', 'Other learning'],
  ],
  tours: [
    ['trekking', 'Trekking'],
    ['city-tours', 'City and heritage tours'],
    ['adventure', 'Rafting, paragliding and adventure'],
    ['safari', 'Jungle safari'],
    ['pilgrimage', 'Pilgrimage'],
    ['mountain-flights', 'Mountain flights'],
  ],
};

export const FEATURE_FLAGS = [
  {
    key: 'auth.google_login',
    enabled: false,
    description: 'Show "Continue with Google". Off until OAuth is configured.',
  },
  ...PLATFORM_MODULES.map((m) => ({
    key: moduleFlagKey(m),
    enabled: true,
    description: MODULE_INFO[m].description,
  })),
];

/** Creates missing sectors and flags. Never overwrites what an admin changed. */
export async function seedCatalogue(prisma: PrismaClient): Promise<void> {
  for (const [index, { kind, ...sector }] of SECTORS.entries()) {
    const row = await prisma.sector.upsert({
      where: { slug: sector.slug },
      create: { ...sector, sortOrder: (index + 1) * 10, config: { kind } },
      update: {},
    });
    // Fill in details on rows seeded before sectors had them; never undo admin edits.
    const config = (row.config ?? {}) as Record<string, unknown>;
    if (!config['kind'] || !row.description) {
      await prisma.sector.update({
        where: { id: row.id },
        data: {
          config: { ...config, kind: config['kind'] ?? kind },
          description: row.description ?? sector.description,
        },
      });
    }
    for (const [i, [slug, name]] of (SECTOR_CATEGORIES[sector.slug] ?? []).entries()) {
      await prisma.category.upsert({
        where: { sectorId_slug: { sectorId: row.id, slug } },
        create: { sectorId: row.id, slug, name, sortOrder: (i + 1) * 10 },
        update: {},
      });
    }
  }
  for (const flag of FEATURE_FLAGS) {
    await prisma.featureFlag.upsert({
      where: { key: flag.key },
      create: flag,
      update: { description: flag.description },
    });
  }
}

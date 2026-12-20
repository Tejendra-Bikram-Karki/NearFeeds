/**
 * Sample data for demos and local testing: people, organizations, jobs, places,
 * offers, tours, feed posts, reels, walkers, applications and messages around
 * the Kathmandu Valley.
 *
 *   pnpm demo:seed            adds the sample data (once; run again to see the logins)
 *   pnpm demo:seed --reset    removes it and adds it again
 *   pnpm demo:seed --remove   removes it
 *   pnpm demo:code            prints the demo admin's current two-factor code
 *
 * Every sample account uses an @demo.example.com address, which is how the
 * script finds them again. Production databases are refused unless
 * DEMO_SEED_ALLOW_PRODUCTION=true and DEMO_PASSWORD are both set.
 */
import { readFileSync, statSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { hash } from '@node-rs/argon2';
import { createPrismaClient, Prisma, type PrismaClient } from '@nearfeeds/database';
import { decrypt, encrypt } from '../src/common/crypto';
import { hotp, totpStep } from '../src/identity/totp';

const DOMAIN = 'demo.example.com';
const MEDIA_DIR = resolve(__dirname, 'media');
/** A fixed secret so every developer can add the demo admin to an authenticator app. */
const ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXPNEARFEEDSDEMO234';

for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
  try {
    statSync(candidate);
    if (process.env['NODE_ENV'] !== 'production') process.loadEnvFile(candidate);
    break;
  } catch {
    // not here
  }
}

const env = (key: string, fallback?: string): string => {
  const value = process.env[key]?.trim();
  if (value) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`${key} is not set`);
};

const log = (line = '') => process.stdout.write(`${line}\n`);
const days = (n: number) => new Date(Date.now() + n * 86_400_000);
const hours = (n: number) => new Date(Date.now() + n * 3_600_000);

// ---------------------------------------------------------------------------
// Places used below (approximate, public spots in the Kathmandu Valley)
// ---------------------------------------------------------------------------

interface Spot {
  lat: number;
  lng: number;
  address: string;
  municipality: string;
  district: string;
  province: string;
}
const spot = (
  lat: number,
  lng: number,
  address: string,
  municipality: string,
  district = 'Kathmandu',
): Spot => ({ lat, lng, address, municipality, district, province: 'Bagmati' });

const SPOTS = {
  baneshwor: spot(27.6893, 85.3393, 'Shantinagar Marg', 'New Baneshwor'),
  thamel: spot(27.7149, 85.3109, 'Chaksibari Marg', 'Thamel'),
  thamel2: spot(27.7162, 85.3128, 'Paknajol Marg', 'Thamel'),
  lazimpat: spot(27.7225, 85.3204, 'Lazimpat Road', 'Lazimpat'),
  jawalakhel: spot(27.6731, 85.3135, 'Jawalakhel Chowk', 'Jawalakhel', 'Lalitpur'),
  patan: spot(27.6727, 85.3252, 'Mangal Bazaar', 'Patan', 'Lalitpur'),
  koteshwor: spot(27.6786, 85.3489, 'Koteshwor Chowk', 'Koteshwor'),
  boudha: spot(27.7213, 85.3613, 'Boudha Stupa area', 'Boudha'),
  bhaktapur: spot(27.6722, 85.4279, 'Durbar Square', 'Bhaktapur', 'Bhaktapur'),
  maharajgunj: spot(27.7366, 85.3305, 'Narayan Gopal Chowk', 'Maharajgunj'),
};

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

interface PersonSeed {
  key: string;
  name: string;
  phone: string;
  headline?: string;
  summary?: string;
  at: keyof typeof SPOTS;
  skills?: string[];
  experience?: { title: string; company: string; years: number; current?: boolean }[];
  education?: {
    level: 'see' | 'plus_two' | 'diploma' | 'bachelor' | 'master';
    institution: string;
    field?: string;
    endYear: number;
  };
  salary?: [number, number];
  walk?: { bio: string; paces: string[]; times: string[]; purposes: string[]; born: string };
}

const PEOPLE: PersonSeed[] = [
  { key: 'admin', name: 'Aarav Shrestha', phone: '+9779800000001', at: 'baneshwor' },
  {
    key: 'sita',
    name: 'Sita Gurung',
    phone: '+9779800000002',
    at: 'thamel',
    headline: 'Owner, Himalayan Brew Café',
    walk: {
      bio: 'Café owner. Early walks around Garden of Dreams before opening.',
      paces: ['steady'],
      times: ['early_morning'],
      purposes: ['fitness', 'friendship'],
      born: '1988-04-12',
    },
  },
  {
    key: 'rohan',
    name: 'Rohan Maharjan',
    phone: '+9779800000003',
    at: 'baneshwor',
    headline: 'Engineering lead, Kathmandu Tech Labs',
  },
  {
    key: 'pema',
    name: 'Pema Sherpa',
    phone: '+9779800000004',
    at: 'thamel2',
    headline: 'General manager, Thamel Boutique Hotel',
  },
  {
    key: 'maya',
    name: 'Maya Tamang',
    phone: '+9779800000005',
    at: 'lazimpat',
    headline: 'Founder, Everest Base Treks',
    walk: {
      bio: 'Trek leader. Happy to show newcomers the Shivapuri trails on weekends.',
      paces: ['brisk', 'hiking'],
      times: ['morning'],
      purposes: ['explore', 'fitness'],
      born: '1990-09-03',
    },
  },
  {
    key: 'kiran',
    name: 'Kiran Joshi',
    phone: '+9779800000006',
    at: 'jawalakhel',
    headline: 'HR manager, Patan Care Hospital',
  },
  {
    key: 'deepa',
    name: 'Deepa Bajracharya',
    phone: '+9779800000007',
    at: 'koteshwor',
    headline: 'Owner, Valley Fresh Mart',
  },
  {
    key: 'anisha',
    name: 'Anisha Karki',
    phone: '+9779800000011',
    at: 'baneshwor',
    headline: 'Frontend developer (React, TypeScript)',
    summary:
      'Three years building web apps for Nepali startups. I care about fast, accessible interfaces and clean component libraries.',
    skills: ['React', 'TypeScript', 'JavaScript', 'HTML', 'CSS', 'Git'],
    experience: [
      { title: 'Frontend developer', company: 'Sajilo Apps', years: 2, current: true },
      { title: 'Web development intern', company: 'Pixel Studio', years: 1 },
    ],
    education: {
      level: 'bachelor',
      institution: 'Kathmandu University',
      field: 'Computer Engineering',
      endYear: 2022,
    },
    salary: [80_000, 120_000],
    walk: {
      bio: 'Developer who needs to get away from the screen. Evening walks, any pace.',
      paces: ['relaxed', 'steady'],
      times: ['evening'],
      purposes: ['fitness', 'friendship'],
      born: '1999-02-21',
    },
  },
  {
    key: 'bikash',
    name: 'Bikash Thapa',
    phone: '+9779800000012',
    at: 'thamel2',
    headline: 'Barista and line cook',
    summary:
      'Four years in Thamel cafés: espresso bar, breakfast line and opening shifts. Food safety trained.',
    skills: ['Customer service', 'Cooking', 'Barista', 'Food safety'],
    experience: [{ title: 'Barista', company: 'Garden Café', years: 3, current: true }],
    education: { level: 'plus_two', institution: 'Shanker Dev Campus', endYear: 2019 },
    salary: [25_000, 35_000],
    walk: {
      bio: 'Barista. Morning walks before shift, love discovering new tea shops.',
      paces: ['relaxed'],
      times: ['early_morning', 'midday'],
      purposes: ['explore', 'friendship'],
      born: '1997-11-05',
    },
  },
  {
    key: 'nisha',
    name: 'Nisha Rai',
    phone: '+9779800000013',
    at: 'jawalakhel',
    headline: 'Staff nurse (NNC registered)',
    summary: 'Registered nurse with ward and emergency experience. BLS certified.',
    skills: ['Nursing', 'Patient care', 'First aid'],
    experience: [
      { title: 'Staff nurse', company: 'Lalitpur Community Hospital', years: 2, current: true },
    ],
    education: {
      level: 'bachelor',
      institution: 'Tribhuvan University',
      field: 'Nursing',
      endYear: 2021,
    },
    salary: [40_000, 55_000],
    walk: {
      bio: 'Night shifts mean I walk at odd hours. Looking for a midday walking buddy in Patan.',
      paces: ['steady'],
      times: ['midday'],
      purposes: ['fitness'],
      born: '1996-06-18',
    },
  },
  {
    key: 'suman',
    name: 'Suman Adhikari',
    phone: '+9779800000014',
    at: 'koteshwor',
    headline: 'Delivery rider with own scooter',
    summary: 'Know every gali between Koteshwor and Thimi. Clean licence, smartphone, on time.',
    skills: ['Driving', 'Customer service'],
    experience: [
      { title: 'Delivery rider', company: 'Food delivery app', years: 2, current: true },
    ],
    education: { level: 'see', institution: 'Shree Koteshwor Secondary School', endYear: 2016 },
    salary: [22_000, 30_000],
  },
  {
    key: 'prakash',
    name: 'Prakash Lama',
    phone: '+9779800000015',
    at: 'boudha',
    headline: 'Accountant (Tally, VAT, payroll)',
    summary: 'Five years of bookkeeping, VAT returns and payroll for hotels and trading firms.',
    skills: ['Accounting', 'Tally', 'Microsoft Excel', 'Tax filing'],
    experience: [
      { title: 'Accountant', company: 'Boudha Trading Pvt. Ltd.', years: 5, current: true },
    ],
    education: {
      level: 'bachelor',
      institution: 'Tribhuvan University',
      field: 'Business Studies',
      endYear: 2018,
    },
    salary: [45_000, 60_000],
    walk: {
      bio: 'Kora around the stupa most evenings. Join me!',
      paces: ['relaxed'],
      times: ['evening'],
      purposes: ['friendship', 'explore'],
      born: '1993-03-30',
    },
  },
];

// ---------------------------------------------------------------------------
// Organizations, jobs and listings
// ---------------------------------------------------------------------------

interface JobSeed {
  title: string;
  category: string;
  type: 'full_time' | 'part_time' | 'contract' | 'internship';
  mode?: 'on_site' | 'remote' | 'hybrid';
  salary: [number, number];
  openings?: number;
  experience?: number;
  skills: string[];
  benefits?: string[];
  description: string;
}

interface PlaceSeed {
  sector: string;
  kind: 'place' | 'offer' | 'tour';
  category: string;
  title: string;
  description: string;
  image: string;
  price?: [number, number?];
  unit?: string;
  discount?: number;
  code?: string;
  durationDays?: number;
  startsInDays?: number;
  endsInDays?: number;
  hours?: string;
  features?: string[];
}

interface OrgSeed {
  slug: string;
  name: string;
  owner: string;
  industry: string;
  size: 'size_1_10' | 'size_11_50' | 'size_51_200' | 'size_201_500';
  at: keyof typeof SPOTS;
  verified: boolean;
  founded: number;
  website?: string;
  description: string;
  jobs: JobSeed[];
  places?: PlaceSeed[];
}

const ORGS: OrgSeed[] = [
  {
    slug: 'kathmandu-tech-labs',
    name: 'Kathmandu Tech Labs',
    owner: 'rohan',
    industry: 'Software',
    size: 'size_51_200',
    at: 'baneshwor',
    verified: true,
    founded: 2016,
    description:
      'We build banking, logistics and health software for clients in Nepal and abroad. Flexible hours, a learning budget and a rooftop with a view of the hills.',
    jobs: [
      {
        title: 'Frontend developer (React)',
        category: 'it-software',
        type: 'full_time',
        mode: 'hybrid',
        salary: [90_000, 140_000],
        experience: 2,
        skills: ['React', 'TypeScript', 'CSS'],
        benefits: ['Health insurance', 'Learning budget', 'Lunch'],
        description:
          'Build fast, accessible screens for a banking app used by 400,000 people.\n\nYou will:\n- Turn designs into React components with TypeScript\n- Work with designers and backend engineers in small squads\n- Review code and help interns grow\n\nHybrid: three days a week in our Baneshwor office.',
      },
      {
        title: 'Backend developer (Node.js)',
        category: 'it-software',
        type: 'full_time',
        mode: 'hybrid',
        salary: [100_000, 160_000],
        experience: 3,
        skills: ['Node.js', 'PostgreSQL', 'TypeScript'],
        benefits: ['Health insurance', 'Learning budget'],
        description:
          'Design and run the APIs behind our logistics platform. PostgreSQL, queues and a lot of care for reliability.',
      },
      {
        title: 'QA intern',
        category: 'it-software',
        type: 'internship',
        salary: [15_000, 20_000],
        skills: ['Testing'],
        description:
          'Six-month paid internship. Learn manual and automated testing with a mentor. Final-year students welcome.',
      },
      {
        title: 'UI/UX designer',
        category: 'design-media',
        type: 'full_time',
        mode: 'hybrid',
        salary: [70_000, 110_000],
        experience: 2,
        skills: ['Figma', 'UI design'],
        description: 'Own the design of two products, from research to the final pixel.',
      },
    ],
  },
  {
    slug: 'himalayan-brew-cafe',
    name: 'Himalayan Brew Café',
    owner: 'sita',
    industry: 'Food and drink',
    size: 'size_11_50',
    at: 'thamel',
    verified: true,
    founded: 2014,
    description:
      'A neighbourhood café in Thamel roasting beans from Gulmi and Nuwakot. Breakfast all day, live music on Fridays.',
    jobs: [
      {
        title: 'Barista',
        category: 'hospitality-tourism',
        type: 'full_time',
        salary: [25_000, 32_000],
        openings: 2,
        experience: 1,
        skills: ['Barista', 'Customer service'],
        benefits: ['Meals on shift', 'Tips shared'],
        description:
          'Pull great espresso, keep the bar spotless and make regulars feel at home. Morning or evening shifts.',
      },
      {
        title: 'Line cook (breakfast)',
        category: 'hospitality-tourism',
        type: 'full_time',
        salary: [28_000, 36_000],
        skills: ['Cooking', 'Food safety'],
        benefits: ['Meals on shift'],
        description:
          'Eggs, pancakes and Nepali breakfast sets for 150 guests a day. Shift starts 6:30 AM.',
      },
      {
        title: 'Part-time cashier',
        category: 'retail-shop',
        type: 'part_time',
        salary: [15_000, 18_000],
        skills: ['Customer service'],
        description: 'Evening shifts, 4 PM to 9 PM. Students welcome.',
      },
    ],
    places: [
      {
        sector: 'restaurants',
        kind: 'place',
        category: 'cafe',
        title: 'Himalayan Brew Café',
        description:
          'Single-origin Nepali coffee, all-day breakfast and fresh bakery. Quiet upstairs room for working, Wi-Fi included.',
        image: 'cafe.jpg',
        price: [250, 900],
        unit: 'per person',
        hours: 'Daily 7:00–21:00',
        features: ['Wi-Fi', 'Outdoor seating', 'Vegetarian options', 'Cards accepted'],
      },
      {
        sector: 'offers',
        kind: 'offer',
        category: 'food-drink',
        title: '20% off breakfast before 10 AM',
        description:
          'Any breakfast set or coffee before 10 AM, Sunday to Friday. Show the code at the counter.',
        image: 'offer-breakfast.jpg',
        discount: 20,
        code: 'EARLYBIRD',
        startsInDays: -2,
        endsInDays: 28,
      },
    ],
  },
  {
    slug: 'thamel-boutique-hotel',
    name: 'Thamel Boutique Hotel',
    owner: 'pema',
    industry: 'Hotels and travel',
    size: 'size_11_50',
    at: 'thamel2',
    verified: true,
    founded: 2011,
    description: 'Twenty-four rooms in a restored Newari house, two minutes from Thamel Chowk.',
    jobs: [
      {
        title: 'Front desk executive',
        category: 'hospitality-tourism',
        type: 'full_time',
        salary: [30_000, 40_000],
        experience: 1,
        skills: ['Customer service', 'English'],
        benefits: ['Meals on shift', 'Service charge'],
        description:
          'Welcome guests, manage bookings and help travellers plan their stay. Good spoken English needed.',
      },
      {
        title: 'Housekeeping staff',
        category: 'cleaning-housekeeping',
        type: 'full_time',
        salary: [20_000, 24_000],
        openings: 3,
        skills: ['Housekeeping'],
        benefits: ['Meals on shift', 'Service charge', 'Uniform'],
        description: 'Keep rooms and common areas spotless. Training given.',
      },
    ],
    places: [
      {
        sector: 'stays',
        kind: 'place',
        category: 'hotels',
        title: 'Thamel Boutique Hotel',
        description:
          'Quiet rooms around a courtyard garden, rooftop breakfast with mountain views and free airport pickup for stays of three nights or more.',
        image: 'hotel.jpg',
        price: [4_500, 9_000],
        unit: 'per night',
        hours: 'Reception open 24 hours',
        features: ['Wi-Fi', 'Breakfast included', 'Airport pickup', 'Rooftop'],
      },
    ],
  },
  {
    slug: 'everest-base-treks',
    name: 'Everest Base Treks',
    owner: 'maya',
    industry: 'Travel and tourism',
    size: 'size_11_50',
    at: 'lazimpat',
    verified: true,
    founded: 2009,
    description: 'Licensed trekking agency. Small groups, local guides and fair pay for porters.',
    jobs: [
      {
        title: 'Trekking guide (Annapurna region)',
        category: 'hospitality-tourism',
        type: 'contract',
        salary: [50_000, 70_000],
        experience: 2,
        skills: ['English', 'First aid'],
        description:
          'Lead groups of up to 8 on Annapurna and Poon Hill routes. Government guide licence required.',
      },
    ],
    places: [
      {
        sector: 'tours',
        kind: 'tour',
        category: 'trekking',
        title: 'Poon Hill sunrise trek (5 days)',
        description:
          'Rhododendron forests, Gurung villages and sunrise over Dhaulagiri and Annapurna. Teahouse stays, permits and a licensed guide included.',
        image: 'trek.jpg',
        price: [38_000],
        unit: 'per person',
        durationDays: 5,
        startsInDays: 9,
        features: ['Guide included', 'Permits', 'Teahouse stays'],
      },
      {
        sector: 'tours',
        kind: 'tour',
        category: 'city-tours',
        title: 'Three Durbar Squares in one day',
        description:
          'Kathmandu, Patan and Bhaktapur with a heritage guide. Pickup from your hotel at 8 AM.',
        image: 'heritage.jpg',
        price: [6_500],
        unit: 'per person',
        durationDays: 1,
        startsInDays: 2,
        features: ['Hotel pickup', 'Entry fees', 'Lunch'],
      },
    ],
  },
  {
    slug: 'patan-care-hospital',
    name: 'Patan Care Hospital',
    owner: 'kiran',
    industry: 'Healthcare',
    size: 'size_201_500',
    at: 'jawalakhel',
    verified: true,
    founded: 2003,
    description: 'A 150-bed community hospital in Lalitpur with 24-hour emergency care.',
    jobs: [
      {
        title: 'Staff nurse',
        category: 'healthcare',
        type: 'full_time',
        salary: [42_000, 55_000],
        openings: 4,
        experience: 1,
        skills: ['Nursing', 'Patient care'],
        benefits: ['Health insurance', 'Provident fund', 'Night allowance'],
        description: 'Ward and emergency rotations. NNC registration required.',
      },
      {
        title: 'Pharmacist',
        category: 'healthcare',
        type: 'full_time',
        salary: [45_000, 60_000],
        skills: ['Pharmacy'],
        description: 'Run the in-patient pharmacy with a team of three. NPC registration required.',
      },
    ],
  },
  {
    slug: 'valley-fresh-mart',
    name: 'Valley Fresh Mart',
    owner: 'deepa',
    industry: 'Retail',
    size: 'size_11_50',
    at: 'koteshwor',
    verified: true,
    founded: 2018,
    description:
      'Neighbourhood supermarket with fresh vegetables from Kavre farms, delivered within the hour.',
    jobs: [
      {
        title: 'Delivery rider',
        category: 'delivery-driving',
        type: 'full_time',
        salary: [22_000, 30_000],
        openings: 3,
        skills: ['Driving'],
        benefits: ['Fuel allowance', 'Phone allowance'],
        description: 'Deliver groceries within 5 km of Koteshwor. Own scooter and licence needed.',
      },
      {
        title: 'Store assistant',
        category: 'retail-shop',
        type: 'full_time',
        salary: [18_000, 22_000],
        skills: ['Customer service'],
        description: 'Stock shelves, help customers and run the till.',
      },
      {
        title: 'Accountant',
        category: 'accounting-finance',
        type: 'full_time',
        salary: [40_000, 55_000],
        experience: 3,
        skills: ['Accounting', 'Tally', 'Tax filing'],
        description: 'Daily sales, VAT returns and supplier payments for two stores.',
      },
    ],
    places: [
      {
        sector: 'shops',
        kind: 'place',
        category: 'grocery',
        title: 'Valley Fresh Mart',
        description:
          'Fresh vegetables, dairy and daily goods. Free delivery over NPR 1,500 within 5 km.',
        image: 'grocery.jpg',
        hours: 'Daily 7:00–21:00',
        features: ['Delivery', 'Cards accepted', 'Parking'],
      },
      {
        sector: 'offers',
        kind: 'offer',
        category: 'food-drink',
        title: 'Weekend saver: 15% off fruit and vegetables',
        description:
          'Every Saturday and Sunday on all fresh produce, in store and on delivery orders.',
        image: 'offer-grocery.jpg',
        discount: 15,
        startsInDays: -1,
        endsInDays: 45,
      },
    ],
  },
  {
    slug: 'newa-kitchen',
    name: 'Newa Kitchen',
    owner: 'kiran',
    industry: 'Food and drink',
    size: 'size_1_10',
    at: 'patan',
    verified: false,
    founded: 2020,
    description: 'Family-run Newari kitchen near Patan Durbar Square.',
    jobs: [
      {
        title: 'Kitchen helper',
        category: 'hospitality-tourism',
        type: 'full_time',
        salary: [18_000, 22_000],
        skills: ['Cooking'],
        description:
          'Prep vegetables, help with momo and keep the kitchen clean. Waiting for admin review.',
      },
    ],
    places: [
      {
        sector: 'restaurants',
        kind: 'place',
        category: 'nepali',
        title: 'Newa Kitchen',
        description:
          'Bara, chatamari, yomari and buff or veg momo, cooked the way our grandmother taught us.',
        image: 'momo.jpg',
        price: [200, 600],
        unit: 'per plate',
        hours: 'Daily 10:00–20:30',
        features: ['Vegetarian options', 'Takeaway'],
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Feed posts and reels
// ---------------------------------------------------------------------------

const POSTS: {
  by: string;
  kind: 'update' | 'hiring' | 'seeking' | 'question';
  locality: string;
  body: string;
  image?: string;
  ageHours: number;
  comments?: [string, string][];
  reactions?: string[];
}[] = [
  {
    by: 'maya',
    kind: 'update',
    locality: 'Thamel',
    ageHours: 70,
    image: 'sunrise.jpg',
    body: 'Sunrise from Nagarkot this morning. Clear skies all the way to Langtang. Season is here!',
    reactions: ['sita', 'anisha', 'bikash', 'prakash'],
    comments: [
      ['anisha', 'Wow, that view! Going this weekend.'],
      ['prakash', 'Best time of year for it.'],
    ],
  },
  {
    by: 'rohan',
    kind: 'hiring',
    locality: 'New Baneshwor',
    ageHours: 60,
    image: 'office.jpg',
    body: 'We are hiring a frontend developer and a backend developer at Kathmandu Tech Labs. Hybrid, great team, real users. Apply on NearFeeds or send me a message.',
    reactions: ['anisha', 'kiran'],
    comments: [['anisha', 'Just applied for the frontend role!']],
  },
  {
    by: 'bikash',
    kind: 'seeking',
    locality: 'Thamel',
    ageHours: 52,
    body: 'Barista with 4 years in Thamel cafés looking for a full-time morning shift. Latte art, opening and closing, stock. Happy to do a trial shift.',
    reactions: ['sita'],
    comments: [['sita', 'Check our Barista job, we would love to meet you.']],
  },
  {
    by: 'anisha',
    kind: 'question',
    locality: 'New Baneshwor',
    ageHours: 44,
    body: 'Any good co-working spaces near Baneshwor with reliable internet and power backup? Asking for remote days.',
    comments: [
      ['rohan', 'Try the one above the bank near Shantinagar. Solid backup.'],
      ['prakash', 'Ask for a monthly desk, much cheaper.'],
    ],
  },
  {
    by: 'sita',
    kind: 'update',
    locality: 'Thamel',
    ageHours: 36,
    image: 'cafe.jpg',
    body: 'New beans in from Gulmi this week. Fruity, light roast. Come try a pour-over on the house before 9 AM tomorrow.',
    reactions: ['bikash', 'maya', 'pema', 'anisha', 'nisha'],
  },
  {
    by: 'kiran',
    kind: 'hiring',
    locality: 'Jawalakhel',
    ageHours: 30,
    image: 'clinic.jpg',
    body: 'Patan Care Hospital is hiring 4 staff nurses for ward and emergency rotations. Night allowance and health insurance included.',
    reactions: ['nisha'],
    comments: [['nisha', 'Applied, thank you for sharing!']],
  },
  {
    by: 'prakash',
    kind: 'update',
    locality: 'Boudha',
    ageHours: 24,
    image: 'street.jpg',
    body: 'Evening kora around the stupa. Butter lamps lit for the full moon. Peaceful way to end a long week of VAT returns.',
    reactions: ['maya', 'nisha'],
  },
  {
    by: 'deepa',
    kind: 'hiring',
    locality: 'Koteshwor',
    ageHours: 18,
    body: 'Valley Fresh Mart needs 3 delivery riders around Koteshwor. Fuel and phone allowance. Own scooter needed.',
    reactions: ['suman'],
    comments: [['suman', 'Sent my application this morning.']],
  },
  {
    by: 'pema',
    kind: 'question',
    locality: 'Thamel',
    ageHours: 12,
    body: 'Hotel owners in Thamel: which laundry service do you trust for linen? Ours keeps missing pickups.',
    comments: [['sita', 'We use a family in Paknajol, I will DM you their number.']],
  },
  {
    by: 'nisha',
    kind: 'update',
    locality: 'Lalitpur',
    ageHours: 6,
    body: 'Free blood pressure and sugar check at Jawalakhel ground this Saturday, 9 AM to 1 PM. Bring a friend!',
    reactions: ['kiran', 'prakash', 'anisha'],
  },
  {
    by: 'suman',
    kind: 'seeking',
    locality: 'Koteshwor',
    ageHours: 3,
    body: 'Delivery rider with own scooter looking for evening work in Koteshwor, Tinkune and Sinamangal.',
  },
];

const REELS: {
  by: string;
  file: string;
  caption: string;
  ageHours: number;
  org?: string;
  ad?: {
    status: 'active' | 'pending';
    reward: number;
    maxViews: number;
    link: string;
    label: string;
  };
  likes?: string[];
  comments?: [string, string][];
}[] = [
  {
    by: 'maya',
    file: 'reel-sunrise.mp4',
    caption: 'Nagarkot sunrise in 6 seconds ☀️🏔️',
    ageHours: 66,
    likes: ['anisha', 'bikash', 'sita', 'prakash'],
    comments: [['anisha', 'Need to go!']],
  },
  {
    by: 'sita',
    file: 'reel-cafe.mp4',
    caption: 'Morning pour-over at Himalayan Brew Café. Watch to the end for 10 points!',
    ageHours: 50,
    org: 'himalayan-brew-cafe',
    ad: {
      status: 'active',
      reward: 10,
      maxViews: 500,
      link: '/explore/offers',
      label: 'See the offer',
    },
    likes: ['bikash', 'pema'],
  },
  {
    by: 'bikash',
    file: 'reel-momo.mp4',
    caption: 'Steaming momo at Newa Kitchen, Patan 🥟',
    ageHours: 40,
    likes: ['nisha', 'sita', 'suman'],
    comments: [
      ['nisha', 'Buff or veg?'],
      ['bikash', 'Both 😄'],
    ],
  },
  {
    by: 'prakash',
    file: 'reel-street.mp4',
    caption: 'Kathmandu after dark. Lights coming on across the valley.',
    ageHours: 20,
    likes: ['maya'],
  },
  {
    by: 'maya',
    file: 'reel-trek.mp4',
    caption: 'Day 2 on the Poon Hill trail. Join our next group, link in profile.',
    ageHours: 10,
    likes: ['anisha', 'prakash'],
  },
  {
    by: 'deepa',
    file: 'reel-grocery.mp4',
    caption: 'Fresh from Kavre farms every morning. Weekend saver is on!',
    ageHours: 4,
    org: 'valley-fresh-mart',
    ad: {
      status: 'pending',
      reward: 5,
      maxViews: 1000,
      link: '/explore/offers',
      label: 'Shop the deal',
    },
  },
];

// ---------------------------------------------------------------------------

type Db = PrismaClient;

function storage() {
  const endpoint = process.env['S3_ENDPOINT']?.trim();
  return {
    bucket: env('S3_BUCKET'),
    client: new S3Client({
      region: env('S3_REGION', 'us-east-1'),
      forcePathStyle: env('S3_FORCE_PATH_STYLE', 'false') === 'true',
      ...(process.env['S3_ACCESS_KEY_ID']
        ? {
            credentials: {
              accessKeyId: env('S3_ACCESS_KEY_ID'),
              secretAccessKey: env('S3_SECRET_ACCESS_KEY'),
            },
          }
        : {}),
      ...(endpoint ? { endpoint } : {}),
    }),
  };
}

async function location(db: Db, s: Spot, candidate = false): Promise<string> {
  const pt = Prisma.sql`ST_SetSRID(ST_MakePoint(${s.lng}, ${s.lat}), 4326)`;
  const rows = await db.$queryRaw<{ id: string }[]>`
    INSERT INTO geo.locations (point, display_point, address_line, municipality, district, province, country_code, source)
    VALUES (${pt}::geography,
      CASE WHEN ${candidate} THEN ST_Transform(ST_SnapToGrid(ST_Transform(${pt}, 3857), 500::float8), 4326)::geography ELSE NULL END,
      ${s.address}, ${s.municipality}, ${s.district}, ${s.province}, 'NP',
      ${candidate ? 'manual' : 'map_pin'}::geo."LocationSource")
    RETURNING id::text`;
  return rows[0]!.id;
}

async function remove(db: Db): Promise<number> {
  const users = await db.user.findMany({
    where: { email: { endsWith: `@${DOMAIN}` } },
    select: { id: true },
  });
  if (users.length === 0) return 0;
  const ids = users.map((u) => u.id);
  const orgs = await db.organization.findMany({
    where: { createdById: { in: ids } },
    select: { id: true, slug: true, branches: { select: { locationId: true } } },
  });
  const orgIds = orgs.map((o) => o.id);
  const docs = await db.document.findMany({
    where: { ownerUserId: { in: ids } },
    select: { storageKey: true },
  });
  const businessLocations = await db.businessListing.findMany({
    where: { listing: { OR: [{ organizationId: { in: orgIds } }, { createdById: { in: ids } }] } },
    select: { locationId: true },
  });
  const profileLocations = await db.candidateProfile.findMany({
    where: { userId: { in: ids } },
    select: { locationId: true },
  });
  if (orgs.some((o) => o.slug === 'nearfeeds-directory')) {
    log(
      'Note: the NearFeeds Directory (imported places) was created by the demo admin and is removed too.',
    );
  }

  await db.$transaction(
    async (tx) => {
      await tx.reel.deleteMany({
        where: { OR: [{ authorUserId: { in: ids } }, { organizationId: { in: orgIds } }] },
      });
      await tx.application.deleteMany({
        where: { OR: [{ userId: { in: ids } }, { organizationId: { in: orgIds } }] },
      });
      await tx.listing.deleteMany({
        where: { OR: [{ organizationId: { in: orgIds } }, { createdById: { in: ids } }] },
      });
      await tx.event.deleteMany({
        where: { OR: [{ organizationId: { in: orgIds } }, { hostUserId: { in: ids } }] },
      });
      await tx.branch.deleteMany({ where: { organizationId: { in: orgIds } } });
      await tx.organization.deleteMany({ where: { id: { in: orgIds } } });
      await tx.conversation.deleteMany({ where: { members: { some: { userId: { in: ids } } } } });
      await tx.post.deleteMany({ where: { authorUserId: { in: ids } } });
      await tx.user.deleteMany({ where: { id: { in: ids } } });
      const locs = [
        ...orgs.flatMap((o) => o.branches.map((b) => b.locationId)),
        ...businessLocations.map((b) => b.locationId),
        ...profileLocations.map((p) => p.locationId),
      ].filter((x): x is string => Boolean(x));
      if (locs.length) {
        await tx.$executeRaw`DELETE FROM geo.locations WHERE id = ANY(${locs}::uuid[])`;
      }
    },
    { timeout: 60_000 },
  );

  const s3 = storage();
  await Promise.all(
    docs.map((d) =>
      s3.client
        .send(new DeleteObjectCommand({ Bucket: s3.bucket, Key: d.storageKey }))
        .catch(() => undefined),
    ),
  );
  return users.length;
}

async function seed(db: Db, password: string, mfaKey: Buffer): Promise<void> {
  const s3 = storage();
  const passwordHash = await hash(password, {
    algorithm: 2,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });

  // Sectors the sample data lives in are switched on.
  await db.sector.updateMany({
    where: {
      slug: {
        in: ['jobs', 'restaurants', 'stays', 'shops', 'offers', 'tours', 'walk', 'earn', 'events'],
      },
    },
    data: { isActive: true },
  });

  const roles = new Map(
    (
      await db.role.findMany({
        where: { organizationId: null },
        select: { id: true, key: true, scope: true },
      })
    ).map((r) => [`${r.scope}:${r.key}`, r.id]),
  );
  const sectors = new Map(
    (
      await db.sector.findMany({
        select: { id: true, slug: true, categories: { select: { id: true, slug: true } } },
      })
    ).map((s) => [
      s.slug,
      { id: s.id, categories: new Map(s.categories.map((c) => [c.slug, c.id])) },
    ]),
  );
  const localities = new Map(
    (
      await db.locality.findMany({ where: { countryCode: 'NP' }, select: { id: true, name: true } })
    ).map((l) => [l.name, l.id]),
  );
  const skillId = async (name: string) =>
    (
      await db.skill.upsert({
        where: { name },
        create: { name, isApproved: true },
        update: {},
        select: { id: true },
      })
    ).id;

  async function upload(
    owner: string,
    kind: 'post_image' | 'listing_image' | 'reel_video' | 'event_poster',
    file: string,
  ) {
    const body = readFileSync(resolve(MEDIA_DIR, file));
    const contentType = file.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg';
    const storageKey = `${kind}/user/${owner}/${randomUUID()}/${file}`;
    await s3.client.send(
      new PutObjectCommand({
        Bucket: s3.bucket,
        Key: storageKey,
        Body: body,
        ContentType: contentType,
      }),
    );
    const doc = await db.document.create({
      data: {
        ownerUserId: owner,
        kind,
        fileName: file,
        contentType,
        sizeBytes: body.length,
        storageKey,
        status: 'ready',
        uploadedAt: new Date(),
      },
      select: { id: true },
    });
    return doc.id;
  }

  // People ------------------------------------------------------------------
  const user = new Map<string, { id: string; name: string; profileId?: string }>();
  for (const p of PEOPLE) {
    const email = `${p.key}@${DOMAIN}`;
    const u = await db.user.create({
      data: {
        email,
        emailVerifiedAt: new Date(),
        phone: p.phone,
        phoneVerifiedAt: new Date(),
        fullName: p.name,
        status: 'active',
        timezone: 'Asia/Kathmandu',
        employerMode: ORGS.some((o) => o.owner === p.key),
        lastLoginAt: new Date(),
        credential: { create: { passwordHash } },
      },
      select: { id: true },
    });
    const entry: { id: string; name: string; profileId?: string } = { id: u.id, name: p.name };
    if (p.headline) {
      const locationId = await location(db, SPOTS[p.at], true);
      const profile = await db.candidateProfile.create({
        data: {
          userId: u.id,
          headline: p.headline,
          summary: p.summary ?? null,
          salaryCurrency: 'NPR',
          expectedSalaryMin: p.salary?.[0] ?? null,
          expectedSalaryMax: p.salary?.[1] ?? null,
          availability: p.skills ? 'within_2_weeks' : 'not_looking',
          employmentTypes: ['full_time'],
          workModes: ['on_site', 'hybrid'],
          preferredRadiusKm: 10,
          locationId,
          visibility: p.skills ? 'employer_discoverable' : 'private',
          experiences: {
            create: (p.experience ?? []).map((e, i) => ({
              title: e.title,
              companyName: e.company,
              employmentType: 'full_time' as const,
              location: SPOTS[p.at].municipality,
              startDate: days(-365 * (e.years + i * 2)),
              endDate: e.current ? null : days(-365 * i * 2 + 30),
            })),
          },
          educations: p.education
            ? {
                create: {
                  level: p.education.level,
                  institution: p.education.institution,
                  fieldOfStudy: p.education.field ?? null,
                  endYear: p.education.endYear,
                  startYear: p.education.endYear - (p.education.level === 'bachelor' ? 4 : 2),
                },
              }
            : undefined,
          languages: {
            create: [
              { languageCode: 'ne', proficiency: 'native' as const },
              {
                languageCode: 'en',
                proficiency: p.skills ? ('fluent' as const) : ('conversational' as const),
              },
            ],
          },
        },
        select: { id: true },
      });
      for (const [i, name] of (p.skills ?? []).entries()) {
        await db.candidateSkill.create({
          data: { profileId: profile.id, skillId: await skillId(name), years: Math.max(1, 3 - i) },
        });
      }
      entry.profileId = profile.id;
    }
    if (p.walk) {
      const s = SPOTS[p.at];
      await db.$executeRaw`
        INSERT INTO social.walk_profiles
          (user_id, birth_date, bio, paces, times, purposes, area_point, area_label, country_code, safety_ack_at)
        VALUES (${u.id}::uuid, ${p.walk.born}::date, ${p.walk.bio}, ${p.walk.paces}::text[],
                ${p.walk.times}::text[], ${p.walk.purposes}::text[],
                ST_Transform(ST_SnapToGrid(ST_Transform(ST_SetSRID(ST_MakePoint(${s.lng}, ${s.lat}), 4326), 3857), 1000::float8), 4326)::geography,
                ${`${s.municipality}, ${s.district}`}, 'NP', now())`;
    }
    user.set(p.key, entry);
  }
  const id = (key: string) => user.get(key)!.id;

  // The demo admin: Super Admin with two-factor sign-in already on.
  await db.platformUserRole.create({
    data: { userId: id('admin'), roleId: roles.get('platform:super_admin')! },
  });
  await db.mfaFactor.create({
    data: {
      userId: id('admin'),
      secretEncrypted: encrypt(ADMIN_TOTP_SECRET, mfaKey),
      confirmedAt: new Date(),
    },
  });

  // Organizations, jobs and listings ---------------------------------------------
  const jobIds = new Map<string, string>();
  const orgIds = new Map<string, string>();
  for (const o of ORGS) {
    const owner = id(o.owner);
    const org = await db.organization.create({
      data: {
        slug: o.slug,
        name: o.name,
        industry: o.industry,
        size: o.size,
        description: o.description,
        foundedYear: o.founded,
        email: `hello@${o.slug}.${DOMAIN}`,
        verification: o.verified ? 'verified' : 'unverified',
        verifiedAt: o.verified ? days(-30) : null,
        createdById: owner,
      },
      select: { id: true },
    });
    orgIds.set(o.slug, org.id);
    const member = await db.organizationMember.create({
      data: { organizationId: org.id, userId: owner, title: 'Owner' },
      select: { id: true },
    });
    await db.memberRole.create({
      data: {
        memberId: member.id,
        organizationId: org.id,
        roleId: roles.get('organization:owner')!,
      },
    });
    if (o.slug === 'kathmandu-tech-labs') {
      // A teammate with a narrower role, to try team permissions.
      const m = await db.organizationMember.create({
        data: { organizationId: org.id, userId: id('admin'), title: 'Recruiter' },
        select: { id: true },
      });
      await db.memberRole.create({
        data: {
          memberId: m.id,
          organizationId: org.id,
          roleId: roles.get('organization:recruiter')!,
        },
      });
    }
    const branch = await db.branch.create({
      data: {
        organizationId: org.id,
        name: `${SPOTS[o.at].municipality} office`,
        locationId: await location(db, SPOTS[o.at]),
        isHeadquarters: true,
      },
      select: { id: true },
    });

    const jobs = sectors.get('jobs')!;
    for (const [i, j] of o.jobs.entries()) {
      const publishedAt = days(-(i * 2 + 1));
      const listing = await db.listing.create({
        data: {
          sectorId: jobs.id,
          organizationId: org.id,
          branchId: branch.id,
          categoryId: jobs.categories.get(j.category) ?? null,
          createdById: owner,
          title: j.title,
          description: j.description,
          status: o.verified ? 'published' : 'pending_approval',
          lifetimeDays: 30,
          publishedAt: o.verified ? publishedAt : null,
          expiresAt: o.verified ? new Date(publishedAt.getTime() + 30 * 86_400_000) : null,
          job: {
            create: {
              employmentType: j.type,
              workMode: j.mode ?? 'on_site',
              openings: j.openings ?? 1,
              salaryMin: j.salary[0],
              salaryMax: j.salary[1],
              currency: 'NPR',
              minExperienceYears: j.experience ?? null,
              benefits: j.benefits ?? [],
            },
          },
        },
        select: { id: true },
      });
      for (const [k, name] of j.skills.entries()) {
        await db.jobSkill.create({
          data: { listingId: listing.id, skillId: await skillId(name), isRequired: k < 2 },
        });
      }
      jobIds.set(j.title, listing.id);
    }

    for (const pl of o.places ?? []) {
      const sector = sectors.get(pl.sector);
      if (!sector) continue;
      const imageId = await upload(owner, 'listing_image', pl.image);
      const publishedAt = days(-3);
      await db.listing.create({
        data: {
          sectorId: sector.id,
          organizationId: org.id,
          branchId: branch.id,
          categoryId: sector.categories.get(pl.category) ?? null,
          createdById: owner,
          title: pl.title,
          description: pl.description,
          status: 'published',
          lifetimeDays: 90,
          publishedAt,
          expiresAt: days(87),
          business: {
            create: {
              kind: pl.kind,
              priceMin: pl.price?.[0] ?? null,
              priceMax: pl.price?.[1] ?? null,
              currency: 'NPR',
              priceUnit: pl.unit ?? null,
              discountPercent: pl.discount ?? null,
              offerCode: pl.code ?? null,
              startsAt: pl.startsInDays !== undefined ? days(pl.startsInDays) : null,
              endsAt: pl.endsInDays !== undefined ? days(pl.endsInDays) : null,
              durationDays: pl.durationDays ?? null,
              phone: '+97715550100',
              openingHours: pl.hours ?? null,
              features: pl.features ?? [],
              imageIds: [imageId],
            },
          },
        },
      });
    }
  }

  // Applications -------------------------------------------------------------
  const applications: [string, string, 'submitted' | 'shortlisted' | 'screening', string][] = [
    [
      'anisha',
      'Frontend developer (React)',
      'shortlisted',
      'I have built React apps for two fintech startups and would love to work on your banking app.',
    ],
    [
      'bikash',
      'Barista',
      'submitted',
      'Four years on the espresso bar in Thamel. Happy to do a trial shift any morning.',
    ],
    [
      'nisha',
      'Staff nurse',
      'screening',
      'Registered nurse with emergency experience, available within two weeks.',
    ],
    ['suman', 'Delivery rider', 'submitted', 'I live in Koteshwor and have my own scooter.'],
    ['prakash', 'Accountant', 'submitted', 'Five years of VAT and payroll work for trading firms.'],
  ];
  for (const [who, title, status, note] of applications) {
    const listingId = jobIds.get(title)!;
    const listing = await db.listing.findUniqueOrThrow({
      where: { id: listingId },
      select: { organizationId: true, title: true, organization: { select: { name: true } } },
    });
    const p = PEOPLE.find((x) => x.key === who)!;
    const snapshot = {
      fullName: p.name,
      headline: p.headline,
      summary: p.summary ?? null,
      area: `${SPOTS[p.at].municipality}, ${SPOTS[p.at].district}`,
      availability: 'within_2_weeks',
      employmentTypes: ['full_time'],
      workModes: ['on_site', 'hybrid'],
      expectedSalaryMin: p.salary?.[0] ?? null,
      expectedSalaryMax: p.salary?.[1] ?? null,
      salaryCurrency: 'NPR',
      totalExperienceMonths: (p.experience ?? []).reduce((n, e) => n + e.years * 12, 0),
      experiences: (p.experience ?? []).map((e) => ({
        title: e.title,
        companyName: e.company,
        employmentType: 'full_time',
        location: SPOTS[p.at].municipality,
        startDate: days(-365 * e.years)
          .toISOString()
          .slice(0, 10),
        endDate: e.current ? null : days(-30).toISOString().slice(0, 10),
        description: null,
      })),
      educations: p.education
        ? [
            {
              level: p.education.level,
              institution: p.education.institution,
              fieldOfStudy: p.education.field ?? null,
              endYear: p.education.endYear,
            },
          ]
        : [],
      skills: (p.skills ?? []).map((name) => ({ name, years: null })),
      languages: [
        { code: 'ne', name: 'Nepali', proficiency: 'native' },
        { code: 'en', name: 'English', proficiency: 'fluent' },
      ],
      hasResume: false,
      contact: { email: `${who}@${DOMAIN}`, phone: p.phone },
      resume: null,
      snapshotAt: new Date().toISOString(),
    };
    const app = await db.application.create({
      data: {
        organizationId: listing.organizationId,
        listingId,
        candidateProfileId: user.get(who)!.profileId!,
        userId: id(who),
        status,
        coverNote: note,
        profileSnapshot: snapshot,
        matchScore: status === 'shortlisted' ? 86 : 72,
        matchAlgorithmVersion: 'v1',
        submittedAt: hours(-30),
      },
      select: { id: true },
    });
    await db.applicationEvent.create({
      data: {
        organizationId: listing.organizationId,
        applicationId: app.id,
        type: 'submitted',
        toStatus: 'submitted',
        actorUserId: id(who),
      },
    });
    if (status !== 'submitted') {
      await db.applicationEvent.create({
        data: {
          organizationId: listing.organizationId,
          applicationId: app.id,
          type: 'status_changed',
          fromStatus: 'submitted',
          toStatus: status,
        },
      });
      await db.notification.create({
        data: {
          userId: id(who),
          type: 'application.status_changed',
          title: `Update on ${listing.title}`,
          body:
            status === 'shortlisted'
              ? `${listing.organization.name} shortlisted you. They may get in touch soon.`
              : `${listing.organization.name} is reviewing your application.`,
          link: '/applications',
        },
      });
    }
    const owner = ORGS.find((o) => orgIds.get(o.slug) === listing.organizationId)!.owner;
    await db.notification.create({
      data: {
        userId: id(owner),
        type: 'application.received',
        title: `New applicant for ${listing.title}`,
        body: `${p.name} applied. Open the application to start screening.`,
        link: `/employer/${listing.organizationId}/applicants/${app.id}`,
      },
    });
  }
  for (const title of ['Backend developer (Node.js)', 'UI/UX designer']) {
    await db.savedListing.create({ data: { userId: id('anisha'), listingId: jobIds.get(title)! } });
  }

  // Feed (oldest first: posts are ordered by their time-ordered ids) -------------
  for (const post of [...POSTS].sort((a, b) => b.ageHours - a.ageHours)) {
    const createdAt = hours(-post.ageHours);
    const localityId = localities.get(post.locality) ?? localities.get('Kathmandu')!;
    const created = await db.post.create({
      data: {
        authorUserId: id(post.by),
        kind: post.kind,
        body: post.body,
        localityId,
        createdAt,
        reactionCount: post.reactions?.length ?? 0,
        commentCount: post.comments?.length ?? 0,
        reactions: post.reactions
          ? {
              create: post.reactions.map((who, i) => ({
                userId: id(who),
                type: (['like', 'celebrate', 'support', 'insightful'] as const)[i % 4]!,
              })),
            }
          : undefined,
      },
      select: { id: true },
    });
    for (const [who, body] of post.comments ?? []) {
      await db.postComment.create({ data: { postId: created.id, authorUserId: id(who), body } });
    }
    if (post.image) {
      const documentId = await upload(id(post.by), 'post_image', post.image);
      await db.postImage.create({ data: { postId: created.id, position: 0, documentId } });
    }
  }

  // Reels ---------------------------------------------------------------------
  let paidCampaign: { id: string; reelId: string; reward: number } | null = null;
  for (const r of [...REELS].sort((a, b) => b.ageHours - a.ageHours)) {
    const videoDocumentId = await upload(id(r.by), 'reel_video', r.file);
    const reel = await db.reel.create({
      data: {
        authorUserId: id(r.by),
        organizationId: r.org ? orgIds.get(r.org)! : null,
        videoDocumentId,
        caption: r.caption,
        createdAt: hours(-r.ageHours),
        likeCount: r.likes?.length ?? 0,
        commentCount: r.comments?.length ?? 0,
        viewCount: 20 + (r.likes?.length ?? 0) * 13,
        likes: r.likes ? { create: r.likes.map((who) => ({ userId: id(who) })) } : undefined,
        comments: r.comments
          ? { create: r.comments.map(([who, body]) => ({ userId: id(who), body })) }
          : undefined,
      },
      select: { id: true },
    });
    if (r.ad) {
      const campaign = await db.adCampaign.create({
        data: {
          reelId: reel.id,
          organizationId: orgIds.get(r.org!)!,
          createdById: id(r.by),
          linkUrl: r.ad.link,
          linkLabel: r.ad.label,
          rewardPoints: r.ad.reward,
          maxViews: r.ad.maxViews,
          status: r.ad.status,
          paidViews: r.ad.status === 'active' ? 1 : 0,
          reviewedById: r.ad.status === 'active' ? id('admin') : null,
          reviewedAt: r.ad.status === 'active' ? hours(-48) : null,
        },
        select: { id: true },
      });
      if (r.ad.status === 'active')
        paidCampaign = { id: campaign.id, reelId: reel.id, reward: r.ad.reward };
    }
  }
  if (paidCampaign) {
    await db.pointsEntry.create({
      data: {
        userId: id('bikash'),
        delta: paidCampaign.reward,
        reason: 'ad_view',
        reelId: paidCampaign.reelId,
        campaignId: paidCampaign.id,
      },
    });
  }

  // Walk Together: one invite waiting, one accepted ----------------------------
  await db.walkInvite.create({
    data: {
      fromUserId: id('bikash'),
      toUserId: id('anisha'),
      message: 'Evening walk around Ratna Park this week?',
    },
  });
  await db.walkInvite.create({
    data: {
      fromUserId: id('maya'),
      toUserId: id('prakash'),
      message: 'Shivapuri on Saturday morning?',
      status: 'accepted',
      respondedAt: hours(-5),
    },
  });

  // Events: live ones nearby, one waiting for review, with sign-ups ------------
  await db.eventOrganizer.create({
    data: { userId: id('maya'), decidedById: id('admin'), note: 'Known trek organizer' },
  });
  const at = (days: number, hour: number) => {
    const d = hours(days * 24);
    d.setUTCHours(hour - 6, 15, 0, 0); // hour in Nepal time (UTC+5:45)
    return d;
  };
  const EVENTS: {
    by: string;
    org?: string;
    type: string;
    title: string;
    description: string;
    audience: string;
    venue: string;
    at: keyof typeof SPOTS;
    start: [number, number];
    hours: number;
    fee: number;
    capacity?: number;
    facilities: string[];
    rules?: string;
    poster: string;
    status: 'published' | 'pending_review';
    team: { name: string; role: string }[];
    going?: string[];
    interested?: string[];
  }[] = [
    {
      by: 'rohan',
      org: 'kathmandu-tech-labs',
      type: 'hackathon',
      title: 'Valley Civic Hackathon 2027',
      description:
        'Two days of building tools that make life in the valley easier: transport, waste, local business. Teams of up to four, mentors on site, prizes for the top three.',
      audience: 'Developers, designers and students who want to build for their city.',
      venue: 'Kathmandu Tech Labs, Level 3',
      at: 'baneshwor',
      start: [12, 9],
      hours: 33,
      fee: 50_000,
      capacity: 120,
      facilities: ['Wi-Fi', 'Food and drinks', 'Power outlets', 'Certificate', 'Prizes'],
      rules: 'Bring your own laptop. Teams of 1 to 4. All code must be written during the event.',
      poster: 'office.jpg',
      status: 'published',
      team: [
        { name: 'Rohan Maharjan', role: 'Lead organizer' },
        { name: 'Anisha Karki', role: 'Volunteer coordinator' },
      ],
      going: ['anisha', 'suman', 'nisha'],
      interested: ['bikash'],
    },
    {
      by: 'sita',
      org: 'himalayan-brew-cafe',
      type: 'music',
      title: 'Friday Unplugged: Live Acoustic Night',
      description:
        'Local bands play acoustic sets on the rooftop. Free entry, order from the café menu.',
      audience: 'Anyone who loves live music.',
      venue: 'Himalayan Brew Café rooftop',
      at: 'thamel',
      start: [5, 18],
      hours: 3,
      fee: 0,
      facilities: ['Seating', 'Food and drinks', 'Wi-Fi'],
      poster: 'cafe.jpg',
      status: 'published',
      team: [{ name: 'Sita Gurung', role: 'Host' }],
      going: ['bikash', 'prakash'],
      interested: ['anisha', 'nisha', 'suman'],
    },
    {
      by: 'maya',
      type: 'sports',
      title: 'Shivapuri Sunrise Trail Run (10 km)',
      description:
        'A friendly 10 km trail run through Shivapuri National Park. Water points every 3 km and a breakfast at the finish.',
      audience: 'Runners of every level, 16 years and older.',
      venue: 'Budhanilkantha park gate',
      at: 'maharajgunj',
      start: [9, 6],
      hours: 4,
      fee: 150_000,
      capacity: 80,
      facilities: ['Drinking water', 'First aid', 'Medal', 'Breakfast'],
      rules: 'Wear trail shoes. Park entry ticket is included. Sign the safety form at the start.',
      poster: 'trek.jpg',
      status: 'published',
      team: [
        { name: 'Maya Tamang', role: 'Race director' },
        { name: 'Prakash Lama', role: 'Sweeper' },
      ],
      going: ['prakash', 'suman'],
    },
    {
      by: 'kiran',
      org: 'patan-care-hospital',
      type: 'charity',
      title: 'Free Health Camp and Blood Donation',
      description:
        'Free check-ups for blood pressure, sugar and eyes, plus a blood donation drive with the Red Cross.',
      audience: 'Everyone. Donors must be 18 to 60 and weigh over 45 kg.',
      venue: 'Patan Durbar Square, Mangal Bazaar side',
      at: 'patan',
      start: [3, 9],
      hours: 7,
      fee: 0,
      facilities: ['First aid', 'Drinking water', 'Seating'],
      poster: 'clinic.jpg',
      status: 'published',
      team: [{ name: 'Kiran Joshi', role: 'Camp lead' }],
      interested: ['deepa'],
    },
    {
      by: 'bikash',
      type: 'meetup',
      title: 'Bhaktapur Street Photography Walk',
      description:
        'Meet other photographers and walk the old lanes of Bhaktapur at golden hour. Phones welcome.',
      audience: 'Beginner and hobby photographers.',
      venue: 'Bhaktapur Durbar Square, main gate',
      at: 'bhaktapur',
      start: [16, 15],
      hours: 3,
      fee: 0,
      capacity: 25,
      facilities: ['Guide'],
      poster: 'street.jpg',
      status: 'pending_review',
      team: [{ name: 'Bikash Thapa', role: 'Organizer' }],
    },
  ];
  for (const e of EVENTS) {
    const s = SPOTS[e.at];
    const host = id(e.by);
    const posterDocumentId = await upload(host, 'event_poster', e.poster);
    const startsAt = at(e.start[0], e.start[1]);
    const going = e.going ?? [];
    const interested = e.interested ?? [];
    await db.event.create({
      data: {
        hostUserId: host,
        organizationId: e.org ? orgIds.get(e.org)! : null,
        type: e.type,
        title: e.title,
        description: e.description,
        audience: e.audience,
        team: e.team,
        venueName: e.venue,
        addressLine: s.address,
        areaLabel: `${s.municipality}, ${s.district}`,
        countryCode: 'NP',
        lat: s.lat,
        lng: s.lng,
        startsAt,
        endsAt: new Date(startsAt.getTime() + e.hours * 3_600_000),
        entryFeeMinor: e.fee,
        capacity: e.capacity ?? null,
        facilities: e.facilities,
        rules: e.rules ?? null,
        contactPhone: '+9779800000100',
        posterDocumentId,
        status: e.status,
        submittedAt: hours(-30),
        paidAt: e.org || e.status === 'pending_review' ? null : hours(-30),
        publishedAt: e.status === 'published' ? hours(-24) : null,
        reviewedById: e.status === 'published' && !e.org ? id('admin') : null,
        reviewedAt: e.status === 'published' && !e.org ? hours(-24) : null,
        goingCount: going.length,
        interestedCount: interested.length,
        attendees: {
          create: [
            ...going.map((who, i) => ({
              userId: id(who),
              response: 'going' as const,
              fullName: user.get(who)!.name,
              phone: `+97798000002${String(i).padStart(2, '0')}`,
              email: `${who}@${DOMAIN}`,
              createdAt: hours(-20 + i),
            })),
            ...interested.map((who, i) => ({
              userId: id(who),
              response: 'interested' as const,
              fullName: user.get(who)!.name,
              email: `${who}@${DOMAIN}`,
              createdAt: hours(-10 + i),
            })),
          ],
        },
      },
    });
  }

  // Messages ------------------------------------------------------------------
  const chats: [string, string, [string, string][]][] = [
    [
      'rohan',
      'anisha',
      [
        ['rohan', 'Hi Anisha, thanks for applying. Could you share a project you are proud of?'],
        [
          'anisha',
          'Hi Rohan! Sure, I built the booking flow for a clinic app. Happy to walk you through it.',
        ],
        ['rohan', 'Great. Does Thursday 3 PM at our Baneshwor office work for a chat?'],
      ],
    ],
    [
      'sita',
      'bikash',
      [
        ['sita', 'Saw your post. Can you come in for a trial shift on Sunday morning?'],
        ['bikash', 'Yes, 7 AM works. Thank you!'],
      ],
    ],
    [
      'maya',
      'prakash',
      [
        ['maya', 'Meet at Budhanilkantha gate at 7 on Saturday?'],
        ['prakash', 'See you there.'],
      ],
    ],
  ];
  for (const [a, b, msgs] of chats) {
    const pair = [id(a), id(b)].sort();
    const conv = await db.conversation.create({
      data: {
        pairKey: pair.join(':'),
        lastMessageAt: new Date(),
        members: { create: pair.map((userId) => ({ userId })) },
      },
      select: { id: true },
    });
    for (const [i, [who, body]] of msgs.entries()) {
      await db.message.create({
        data: {
          conversationId: conv.id,
          senderUserId: id(who),
          body,
          createdAt: hours(-(msgs.length - i)),
        },
      });
    }
    for (const who of [a, b]) {
      const lastSent = msgs.filter(([w]) => w === who).length ? hours(-1) : null;
      await db.conversationMember.update({
        where: { conversationId_userId: { conversationId: conv.id, userId: id(who) } },
        data: { lastSentAt: lastSent, lastReadAt: who === msgs.at(-1)![0] ? new Date() : null },
      });
    }
  }
}

function printLogins(password: string) {
  log('');
  log(`Sample accounts (password: ${password})`);
  log('  admin@demo.example.com    Super Admin (two-factor on; run `pnpm demo:code` for a code)');
  log('  rohan@demo.example.com    Employer: Kathmandu Tech Labs (IT jobs, applicants)');
  log(
    '  sita@demo.example.com     Employer: Himalayan Brew Café (jobs, café, offer, sponsored reel)',
  );
  log('  pema@ / maya@ / kiran@ / deepa@demo.example.com   Hotel, treks, hospital, supermarket');
  log(
    '  anisha@demo.example.com   Job seeker: frontend developer (applications, saved jobs, walk invite)',
  );
  log('  bikash@ / nisha@ / suman@ / prakash@demo.example.com   More seekers and walkers');
  log('');
  log(`Demo admin authenticator secret: ${ADMIN_TOTP_SECRET}`);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const production = process.env['NODE_ENV'] === 'production';
  if (production && process.env['DEMO_SEED_ALLOW_PRODUCTION'] !== 'true') {
    throw new Error(
      'Refusing to add sample data in production. Set DEMO_SEED_ALLOW_PRODUCTION=true to allow it.',
    );
  }
  const password = production ? env('DEMO_PASSWORD') : env('DEMO_PASSWORD', 'NearFeeds@2026');
  const mfaKey = Buffer.from(env('MFA_ENCRYPTION_KEY'), 'base64');
  const db = createPrismaClient({ connectionString: env('DATABASE_URL') });
  try {
    if (args.has('--code')) {
      const factor = await db.mfaFactor.findFirst({
        where: { user: { email: `admin@${DOMAIN}` }, confirmedAt: { not: null } },
      });
      if (!factor) throw new Error('No demo admin yet. Run pnpm demo:seed first.');
      log(hotp(decrypt(factor.secretEncrypted, mfaKey), totpStep()));
      return;
    }
    if (args.has('--remove') || args.has('--reset')) {
      const n = await remove(db);
      log(`Removed ${n} sample accounts and everything they created.`);
      if (args.has('--remove')) return;
    }
    const exists = await db.user.count({ where: { email: `admin@${DOMAIN}` } });
    if (exists) {
      log('Sample data is already there. Use --reset to start it over.');
    } else {
      await seed(db, password, mfaKey);
      log(
        `Added ${PEOPLE.length} people, ${ORGS.length} organizations, ${ORGS.reduce((n, o) => n + o.jobs.length, 0)} jobs, ` +
          `${ORGS.reduce((n, o) => n + (o.places?.length ?? 0), 0)} places, offers and tours, ${POSTS.length} posts, ${REELS.length} reels and sample events around Kathmandu.`,
      );
    }
    printLogins(password);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  process.exit(1);
});

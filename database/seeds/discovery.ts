import type { PrismaClient } from '../src/client';

/** Job categories for the Jobs sector (flat for now; parents can be added later). */
export const JOB_CATEGORIES = [
  ['accounting-finance', 'Accounting and finance'],
  ['administration', 'Administration and office'],
  ['agriculture', 'Agriculture and livestock'],
  ['banking-insurance', 'Banking and insurance'],
  ['beauty-wellness', 'Beauty and wellness'],
  ['cleaning-housekeeping', 'Cleaning and housekeeping'],
  ['construction-engineering', 'Construction and engineering'],
  ['customer-service', 'Customer service'],
  ['delivery-driving', 'Delivery and driving'],
  ['design-media', 'Design and media'],
  ['education-teaching', 'Education and teaching'],
  ['healthcare', 'Healthcare and nursing'],
  ['hospitality-tourism', 'Hotels, restaurants and tourism'],
  ['human-resources', 'Human resources'],
  ['it-software', 'IT and software'],
  ['legal', 'Legal'],
  ['manufacturing', 'Manufacturing and production'],
  ['ngo-development', 'NGO and development'],
  ['retail-shop', 'Retail and shop'],
  ['sales-marketing', 'Sales and marketing'],
  ['security', 'Security'],
  ['other', 'Other'],
] as const;

/**
 * Starting gazetteer: neighbourhoods of the Kathmandu Valley (the launch
 * area, Q12) and the main towns elsewhere. Points are approximate centres.
 */
export const LOCALITIES: [
  name: string,
  district: string,
  province: string,
  lat: number,
  lng: number,
][] = [
  ['Kathmandu', 'Kathmandu', 'Bagmati', 27.7172, 85.324],
  ['Thamel', 'Kathmandu', 'Bagmati', 27.7153, 85.3123],
  ['New Baneshwor', 'Kathmandu', 'Bagmati', 27.6887, 85.342],
  ['Koteshwor', 'Kathmandu', 'Bagmati', 27.6789, 85.3496],
  ['Kalanki', 'Kathmandu', 'Bagmati', 27.6935, 85.2817],
  ['Chabahil', 'Kathmandu', 'Bagmati', 27.7174, 85.346],
  ['Boudha', 'Kathmandu', 'Bagmati', 27.7215, 85.362],
  ['Maharajgunj', 'Kathmandu', 'Bagmati', 27.7369, 85.33],
  ['Balaju', 'Kathmandu', 'Bagmati', 27.734, 85.304],
  ['Gongabu', 'Kathmandu', 'Bagmati', 27.735, 85.314],
  ['Kapan', 'Kathmandu', 'Bagmati', 27.736, 85.361],
  ['Budhanilkantha', 'Kathmandu', 'Bagmati', 27.765, 85.365],
  ['Tokha', 'Kathmandu', 'Bagmati', 27.769, 85.326],
  ['Kirtipur', 'Kathmandu', 'Bagmati', 27.6787, 85.2775],
  ['Sitapaila', 'Kathmandu', 'Bagmati', 27.709, 85.281],
  ['Lalitpur', 'Lalitpur', 'Bagmati', 27.6644, 85.3188],
  ['Jawalakhel', 'Lalitpur', 'Bagmati', 27.6727, 85.3141],
  ['Satdobato', 'Lalitpur', 'Bagmati', 27.659, 85.324],
  ['Imadol', 'Lalitpur', 'Bagmati', 27.66, 85.342],
  ['Bhaktapur', 'Bhaktapur', 'Bagmati', 27.671, 85.4298],
  ['Madhyapur Thimi', 'Bhaktapur', 'Bagmati', 27.681, 85.387],
  ['Banepa', 'Kavrepalanchok', 'Bagmati', 27.6298, 85.5214],
  ['Dhulikhel', 'Kavrepalanchok', 'Bagmati', 27.62, 85.556],
  ['Bidur', 'Nuwakot', 'Bagmati', 27.9, 85.15],
  ['Hetauda', 'Makwanpur', 'Bagmati', 27.428, 85.0322],
  ['Bharatpur', 'Chitwan', 'Bagmati', 27.6833, 84.4333],
  ['Biratnagar', 'Morang', 'Koshi', 26.4525, 87.2718],
  ['Dharan', 'Sunsari', 'Koshi', 26.812, 87.2836],
  ['Itahari', 'Sunsari', 'Koshi', 26.663, 87.274],
  ['Birtamod', 'Jhapa', 'Koshi', 26.6439, 87.99],
  ['Damak', 'Jhapa', 'Koshi', 26.661, 87.703],
  ['Ilam', 'Ilam', 'Koshi', 26.9094, 87.9282],
  ['Janakpur', 'Dhanusha', 'Madhesh', 26.7288, 85.9263],
  ['Birgunj', 'Parsa', 'Madhesh', 27.0104, 84.877],
  ['Kalaiya', 'Bara', 'Madhesh', 27.0333, 85.0],
  ['Gaur', 'Rautahat', 'Madhesh', 26.7667, 85.2667],
  ['Lahan', 'Siraha', 'Madhesh', 26.72, 86.4833],
  ['Rajbiraj', 'Saptari', 'Madhesh', 26.5397, 86.7472],
  ['Pokhara', 'Kaski', 'Gandaki', 28.2096, 83.9856],
  ['Gorkha', 'Gorkha', 'Gandaki', 28.0, 84.6333],
  ['Baglung', 'Baglung', 'Gandaki', 28.2719, 83.5898],
  ['Butwal', 'Rupandehi', 'Lumbini', 27.7006, 83.4484],
  ['Siddharthanagar (Bhairahawa)', 'Rupandehi', 'Lumbini', 27.505, 83.45],
  ['Tansen', 'Palpa', 'Lumbini', 27.8673, 83.5467],
  ['Ghorahi', 'Dang', 'Lumbini', 28.0333, 82.4833],
  ['Tulsipur', 'Dang', 'Lumbini', 28.131, 82.297],
  ['Nepalgunj', 'Banke', 'Lumbini', 28.05, 81.6167],
  ['Birendranagar', 'Surkhet', 'Karnali', 28.6019, 81.6339],
  ['Dhangadhi', 'Kailali', 'Sudurpashchim', 28.6833, 80.6],
  ['Bhimdatta (Mahendranagar)', 'Kanchanpur', 'Sudurpashchim', 28.9631, 80.1781],
];

/** Creates missing categories and localities; never changes what an admin edited. */
export async function seedDiscovery(prisma: PrismaClient): Promise<void> {
  const jobs = await prisma.sector.findUniqueOrThrow({ where: { slug: 'jobs' } });
  for (const [index, [slug, name]] of JOB_CATEGORIES.entries()) {
    await prisma.category.upsert({
      where: { sectorId_slug: { sectorId: jobs.id, slug } },
      create: { sectorId: jobs.id, slug, name, sortOrder: (index + 1) * 10 },
      update: {},
    });
  }
  for (const [index, [name, district, province, lat, lng]] of LOCALITIES.entries()) {
    await prisma.$executeRaw`
      INSERT INTO geo.localities (name, district, province, point, sort_order)
      VALUES (${name}, ${district}, ${province},
        ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, ${(index + 1) * 10})
      ON CONFLICT (name, district) DO NOTHING`;
  }
}

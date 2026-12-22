import { APP_NAME } from '@nearfeeds/constants';
import { browseIndex } from '@/lib/browse';
import { paymentsOpen } from '@/lib/payments-server';
import { openSectors } from '@/lib/sectors';
import { siteUrl } from '@/lib/seo';

export const revalidate = 3600;

/**
 * A plain-text guide for AI search and answer engines (llmstxt.org): what
 * NearFeeds is, the facts people ask about, and links to the live pages.
 */
export async function GET() {
  const base = siteUrl();
  const [index, sectors, payments] = await Promise.all([
    browseIndex(),
    openSectors(),
    paymentsOpen(),
  ]);
  const places = (index?.places ?? [])
    .filter((p) => p.jobs > 0)
    .sort((a, b) => b.jobs - a.jobs)
    .slice(0, 20);
  const categories = (index?.categories ?? []).filter((c) => c.jobs > 0).slice(0, 20);
  const explore = (sectors ?? []).filter(
    (s) => !['jobs', 'walk', 'earn', 'events'].includes(s.slug),
  );

  const lines = [
    `# ${APP_NAME}`,
    '',
    `> ${APP_NAME} is a location-first platform for every country. People find jobs near them, ranked by fit and distance, explore nearby places (restaurants, stays, shops, offers and tours) and talk with their neighbourhood in a local feed. Employers post jobs per branch, screen applicants and run a hiring pipeline.`,
    '',
    '## Main pages',
    `- [Find jobs near you](${base}/jobs): search by keyword, category and distance (1 km to hundreds of km) from any place.`,
    `- [Explore nearby](${base}/explore): local businesses by sector, with maps and directions.`,
    `- [For employers](${base}/employer): post jobs, find candidates nearby, schedule interviews.`,
    ...(payments
      ? [
          `- [Pricing](${base}/pricing): job posts, Premium jobs, business listings and verification.`,
        ]
      : []),
    `- [About](${base}/p/about), [Privacy](${base}/p/privacy), [Terms](${base}/p/terms)`,
    '',
    ...(places.length
      ? [
          '## Jobs by place',
          ...places.map((p) => `- [Jobs in ${p.name}](${base}/jobs/in/${p.slug}): ${p.jobs} open`),
          '',
        ]
      : []),
    ...(categories.length
      ? [
          '## Jobs by category',
          ...categories.map(
            (c) => `- [${c.name} jobs](${base}/jobs/category/${c.slug}): ${c.jobs} open`,
          ),
          '',
        ]
      : []),
    ...(explore.length
      ? [
          '## Places nearby',
          ...explore.map(
            (s) =>
              `- [${s.name}](${base}/explore/${s.slug})${s.description ? `: ${s.description}` : ''}`,
          ),
          '',
        ]
      : []),
    '## Facts',
    '- Free for job seekers. Location is chosen per search and never tracked in the background.',
    '- Results are newest first by default; people can switch to oldest, nearest or best match.',
    "- A job seeker's contact details reach an employer only when that person applies.",
    '- Employers can turn on optional AI applicant evaluation, which sees anonymised facts only.',
    '- Businesses with the Business Verified badge have had their documents checked by the NearFeeds team.',
    '- Every job page carries schema.org JobPosting data; places carry LocalBusiness data.',
    '',
    '## Optional',
    `- [Sitemap](${base}/sitemap.xml)`,
  ];
  return new Response(lines.join('\n'), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
}

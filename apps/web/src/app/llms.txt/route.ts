import { APP_NAME } from '@nearfeeds/constants';
import { siteUrl } from '@/lib/seo';

export const revalidate = 86400;

/** A plain-text guide for AI search assistants (llmstxt.org). */
export function GET() {
  const base = siteUrl();
  const body = `# ${APP_NAME}

> ${APP_NAME} is a location-first platform for every country. People find jobs near them, ranked by fit and distance, and explore nearby places (restaurants, stays, shops, communities); employers post jobs per branch and run a hiring pipeline.

## Main pages
- [Find jobs near you](${base}/jobs): search by keyword, category and distance from any place.
- [Jobs by place](${base}/jobs/in/kathmandu): newest jobs in each city or district, for example Kathmandu.
- [Explore nearby](${base}/explore): restaurants, stays, shops, offers and more, by sector.
- [Jobs by category](${base}/jobs/category/it-software): newest jobs in each category.
- [For employers](${base}/employer): post jobs, screen applicants and schedule interviews.

## Facts
- Free for job seekers. Location is chosen per search and never tracked in the background.
- Contact details are shared with an employer only when the person applies.
- Employers can turn on optional AI applicant evaluation, which sees anonymised facts only.
`;
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

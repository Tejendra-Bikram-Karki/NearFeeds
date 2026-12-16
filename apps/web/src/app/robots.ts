import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/seo';

/** Signed-in areas, sign-in pages and the API. */
const PRIVATE = [
  '/api/',
  '/dashboard',
  '/feed',
  '/people',
  '/messages',
  '/profile',
  '/applications',
  '/notifications',
  '/employer',
  '/account',
  '/admin',
  '/login',
  '/register',
  '/verify',
  '/forgot-password',
  '/reset-password',
  '/invitations',
];

/**
 * AI search and answer engines, named so the rules are explicit: they may read
 * public pages (jobs, places, companies, guides) and never signed-in areas.
 */
const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'Bingbot',
  'DuckAssistBot',
];

/** Public pages are open to search engines; signed-in areas and the API are not. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  // A test copy (SEARCH_INDEXING=off) stays out of search engines and AI answers.
  if (process.env['SEARCH_INDEXING'] === 'off') {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }
  return {
    rules: [
      { userAgent: AI_CRAWLERS, allow: ['/', '/llms.txt'], disallow: PRIVATE },
      {
        userAgent: '*',
        allow: '/',
        disallow: PRIVATE,
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}

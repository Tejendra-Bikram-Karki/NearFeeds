import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/seo';

/** Public pages are open to search engines; signed-in areas and the API are not. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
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
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}

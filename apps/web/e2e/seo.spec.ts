import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { publishJob, verifiedEmployer } from './support/helpers';

test('public pages are ready for search engines and link previews', async ({ page, request }) => {
  const employer = await verifiedEmployer('seo-owner');
  const title = `Store Manager ${randomUUID().slice(0, 6)}`;
  const jobId = await publishJob(employer, title);
  await employer.session.dispose();

  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Disallow: /dashboard');
  expect(robots).toContain('/sitemap.xml');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  // Cached for an hour, so it may not list the job just posted (the API test covers that).
  expect(sitemap).toContain('/jobs</loc>');

  await page.goto(`/jobs/${jobId}`);
  await expect(page).toHaveTitle(new RegExp(title));
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    new RegExp(`/jobs/${jobId}$`),
  );
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(ld).toMatchObject({ '@type': 'JobPosting', title, directApply: true });
  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  const card = await request.get(new URL(image!).pathname + new URL(image!).search);
  expect(card.headers()['content-type']).toBe('image/png');

  await page.goto('/login');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});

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
  // The job posting comes first, then the breadcrumb trail.
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const [ld, crumbs] = blocks.map((b) => JSON.parse(b) as Record<string, unknown>);
  expect(ld).toMatchObject({ '@type': 'JobPosting', title, directApply: true });
  expect(crumbs).toMatchObject({ '@type': 'BreadcrumbList' });
  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  const card = await request.get(new URL(image!).pathname + new URL(image!).search);
  expect(card.headers()['content-type']).toBe('image/png');

  await page.goto('/login');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});

test('place and category pages list jobs for search engines', async ({ page, request }) => {
  const employer = await verifiedEmployer('seo-browse');
  await publishJob(employer, `Bookkeeper ${randomUUID().slice(0, 6)}`);
  await employer.session.dispose();

  await page.goto('/jobs/category/accounting-finance');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accounting and finance jobs');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/jobs\/category\/accounting-finance$/,
  );
  const types = await page
    .locator('script[type="application/ld+json"]')
    .evaluateAll((els) =>
      els.flatMap((e) => JSON.parse(e.textContent!).map((x: { '@type': string }) => x['@type'])),
    );
  expect(types).toEqual(['BreadcrumbList', 'ItemList']);
  // Lists are cached for five minutes, so the job just posted may not be on it yet.
  await expect(page.getByText(/^\d[\d,]* open jobs?/)).toBeVisible();
  await expect(page.locator('main article').first()).toBeVisible();
  await page
    .getByRole('link', { name: /^Jobs in Kathmandu/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/jobs\/in\/kathmandu$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jobs in Kathmandu');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText(
    'Jobs in Kathmandu',
  );

  expect((await request.get('/jobs/in/atlantis')).status()).toBe(404);
  const llms = await request.get('/llms.txt');
  expect(await llms.text()).toContain('# NearFeeds');
});

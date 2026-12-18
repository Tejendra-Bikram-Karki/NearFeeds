import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { setSectorActive, verifiedEmployer } from './support/helpers';

async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
}

const PHOTO = {
  name: 'dal-bhat.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  ),
};

test('a business lists its restaurant and visitors find it nearby', async ({ page, browser }) => {
  test.setTimeout(90_000);
  await setSectorActive('restaurants', true);
  try {
    // The open-sector list is cached for up to 30 seconds.
    await expect
      .poll(
        async () => {
          const res = await page.request.get('/api/v1/sectors');
          const body = (await res.json()) as { data: { slug: string }[] };
          return body.data.some((s) => s.slug === 'restaurants');
        },
        { timeout: 40_000, intervals: [1_000] },
      )
      .toBe(true);
    const owner = await verifiedEmployer('listing-owner');
    const name = `Thakali Kitchen ${randomUUID().slice(0, 6)}`;

    await logIn(page, owner.email, owner.password);
    await page.goto(`/employer/${owner.orgId}`);
    await page
      .getByRole('navigation', { name: 'Organization' })
      .getByRole('link', { name: 'Listings' })
      .click();
    await page.getByRole('link', { name: 'New listing' }).click();
    await page.getByText('Restaurants', { exact: true }).click();
    await page.getByLabel('Name').fill(name);
    await page
      .getByLabel('Description')
      .fill('Thakali set meals with buckwheat dhido, gundruk and local ghee, served all day.');
    await expect(page.getByLabel('Category').locator('option')).not.toHaveCount(1);
    await page.getByLabel('Category').selectOption({ label: 'Nepali and momo' });
    await page.getByLabel('Price from').fill('350');
    await page.getByLabel('Price is').fill('per set');
    await page.getByLabel('Opening hours').fill('Every day 10am to 9pm');
    await page.getByLabel('Highlights').fill('Family seating, Parking');
    await page.locator('input[type=file]').setInputFiles(PHOTO);
    await expect(page.getByRole('button', { name: 'Remove photo 1' })).toBeVisible();
    await page.getByRole('button', { name: 'Save draft' }).click();

    await expect(page.getByRole('heading', { name })).toBeVisible();
    await page.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText('Your listing is live.')).toBeVisible();
    await page.getByRole('link', { name: 'View public page' }).click();

    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByText('From NPR 350 per set')).toBeVisible();
    await expect(page.getByText('Family seating')).toBeVisible();
    const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
    expect(JSON.parse(ld!)).toMatchObject({ '@type': 'Restaurant', name });

    // A visitor searches around Basantapur and finds it.
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto('/explore/restaurants');
    await expect(visitor.getByRole('heading', { name: /Restaurants near you/ })).toBeVisible();
    await visitor.getByLabel('What are you looking for?').fill('Thakali');
    await visitor.getByRole('button', { name: 'Search' }).click();
    await expect(visitor.getByRole('link', { name })).toBeVisible();
    await visitor.getByRole('link', { name }).click();
    await expect(visitor).toHaveURL(/\/explore\/restaurants\/[0-9a-f-]{36}$/);
    await expect(visitor.getByRole('link', { name: 'Get directions' })).toBeVisible();

    // A visitor who shares their location sees it without typing anything,
    // searched within 5 km of them.
    const nearby = await (
      await browser.newContext({
        geolocation: { latitude: 27.7041, longitude: 85.3073 },
        permissions: ['geolocation'],
      })
    ).newPage();
    await nearby.goto('/explore/restaurants');
    await expect(nearby.getByText('Your current location')).toBeVisible();
    await expect(nearby.getByRole('button', { name: '5 km', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(nearby.getByRole('link', { name })).toBeVisible();
  } finally {
    await setSectorActive('restaurants', false);
  }
});

import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { verifiedEmployer } from './support/helpers';

async function logIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

test('an employer posts a job and a visitor finds it near Kathmandu', async ({ page, browser }) => {
  const owner = await verifiedEmployer();
  const title = `Accountant ${randomUUID().slice(0, 6)}`;

  await page.goto('/login');
  await logIn(page, owner.email, owner.password);
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();

  await page.goto(`/employer/${owner.orgId}/jobs`);
  await page.getByRole('link', { name: 'Post a job' }).click();
  await page.getByLabel('Job title').fill(title);
  await page
    .getByLabel('Description')
    .fill('Keep the books for our shops, file monthly VAT returns and pay suppliers on time.');
  await page.getByLabel('Category').selectOption({ label: 'Accounting and finance' });
  await page.getByLabel('Branch').selectOption({ label: 'Basantapur office' });
  await page.getByLabel('Required skills').fill('Tally, Bookkeeping');
  await page.getByRole('button', { name: 'Save draft' }).click();

  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  // The saved choices show in the edit form once its options have loaded.
  await expect(page.getByLabel('Branch')).toHaveValue(/.+/);
  await expect(page.getByLabel('Branch').locator('option:checked')).toHaveText('Basantapur office');
  await expect(page.getByLabel('Category').locator('option:checked')).toHaveText(
    'Accounting and finance',
  );
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Live', { exact: true })).toBeVisible();

  // A visitor who is not signed in searches around Kathmandu.
  const other = await browser.newContext();
  const visitor = await other.newPage();
  const errors: string[] = [];
  visitor.on('console', (m) => {
    if (m.type() === 'error' && /worker/i.test(m.text())) errors.push(m.text());
  });
  await visitor.goto('/jobs');
  await visitor.getByPlaceholder('Job title or keyword').fill(title);
  await visitor.getByRole('button', { name: 'Search', exact: true }).click();
  await visitor.getByRole('link', { name: title }).first().click();
  await expect(visitor.getByRole('heading', { name: title })).toBeVisible();
  await expect(visitor.getByText('Tally')).toBeVisible();
  await expect(visitor.getByText('to see how well this job fits your profile.')).toBeVisible();
  // MapLibre loads its worker from /vendor (bundlers move the module it sits next to).
  expect(errors).toEqual([]);
  await other.close();
});

test('a visitor searches farther than 100 km with a custom distance', async ({ page }) => {
  await page.goto('/jobs');
  await expect(page.getByText(/^\d+ jobs? within 5 km$/)).toBeVisible();
  await page.getByRole('button', { name: 'Custom…' }).click();
  await page.getByLabel('Custom distance (km)').fill('300');
  await page.getByRole('button', { name: 'Search this far' }).click();
  await expect(page.getByText(/^\d+ jobs? within 300 km$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Custom: 300 km' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test.describe('with location shared', () => {
  test.use({
    geolocation: { latitude: 27.7041, longitude: 85.3073 },
    permissions: ['geolocation'],
  });

  test('a visitor sees jobs within 5 km of where they are', async ({ page }) => {
    await page.goto('/jobs');
    await expect(page.getByText('Your current location')).toBeVisible();
    await expect(page.getByText(/^\d+ jobs? within 5 km$/)).toBeVisible();
    await expect(page.getByRole('button', { name: '5 km', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: '10 km', exact: true }).click();
    await expect(page.getByText(/^\d+ jobs? within 10 km$/)).toBeVisible();
  });
});

test('a visitor who does not share their location still gets results and a way back', async ({
  page,
}) => {
  await page.goto('/jobs');
  await expect(page.getByText(/these results are not around you/)).toBeVisible();
  await expect(page.getByText(/^\d+ jobs? within 5 km$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use my location' })).toBeEnabled();
});

test('the search works while the browser is still asking about location', async ({ page }) => {
  // The permission question is left open until the visitor answers it below.
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (ok) => {
      Object.assign(window, {
        allowLocation: () =>
          ok({ coords: { latitude: 28.2096, longitude: 83.9856 } } as GeolocationPosition),
      });
    };
    navigator.permissions.query = () => Promise.resolve({ state: 'prompt' } as PermissionStatus);
  });
  await page.goto('/jobs');
  await expect(page.getByText(/\d+ jobs? within \d+ km/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('These results are not around you yet.')).toBeVisible();

  // Allowing it late still moves the search.
  await page.evaluate(() => (window as unknown as { allowLocation: () => void }).allowLocation());
  await expect(page.getByText('Your current location')).toBeVisible();

  // Typing a town and pressing Search, without choosing a suggestion, uses the town.
  await page.getByLabel('Search for a place').fill('Pokhara');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText(/Searching around Pokhara/)).toBeVisible();
});

import { expect, test } from '@playwright/test';

test('home page searches by keyword and town, and explains both sides', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/NearFeeds/);
  await expect(page.getByRole('status')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /Find work near you\.\s*Hire people around you\./,
  );

  // Seekers and employers tabs.
  await expect(page.getByRole('tab', { name: 'For job seekers' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('tab', { name: 'For employers' }).click();
  await expect(
    page.getByRole('heading', { name: 'Hire people who live nearby, fast' }),
  ).toBeVisible();

  // FAQ answers open in place.
  await page.getByText('Can employers see my phone number?').click();
  await expect(page.getByText(/Only when you apply to their job/)).toBeVisible();

  const search = page.getByRole('search', { name: 'Search jobs' });
  await search.getByLabel('Job title or keyword').fill('accountant');
  await search.getByLabel('Town or area').fill('Pokhara');
  await search.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/\/jobs\?q=accountant&near=Pokhara$/);
  await expect(page.getByPlaceholder('Job title or keyword')).toHaveValue('accountant');
  await expect(page.getByText(/Pokhara/).first()).toBeVisible();
});

test('unknown pages return a helpful 404', async ({ page }) => {
  const response = await page.goto('/this-page-does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'Go to the home page' })).toBeVisible();
});

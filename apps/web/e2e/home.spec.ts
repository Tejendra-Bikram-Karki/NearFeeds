import { expect, test } from '@playwright/test';

test('home page shows the tagline, a job search and how it works', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/NearFeeds/);
  await expect(page.getByRole('status')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Opportunities Around You.');
  await expect(page.getByRole('heading', { name: 'Three steps to your next job' })).toBeVisible();
  await page.getByLabel('Job title or keyword').fill('accountant');
  await page.getByRole('button', { name: 'Search jobs nearby' }).click();
  await expect(page).toHaveURL(/\/jobs\?q=accountant$/);
  await expect(page.getByPlaceholder('Job title or keyword')).toHaveValue('accountant');
});

test('unknown pages return a helpful 404', async ({ page }) => {
  const response = await page.goto('/this-page-does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'Go to the home page' })).toBeVisible();
});

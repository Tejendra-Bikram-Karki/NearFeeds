import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiSignUp, publishJob, verifiedEmployer } from './support/helpers';

test('a job seeker saves jobs and finds them under My jobs', async ({ page }) => {
  const employer = await verifiedEmployer('saved-owner');
  const title = `Barista ${randomUUID().slice(0, 6)}`;
  const jobId = await publishJob(employer, title);
  await employer.session.dispose();
  const seeker = await apiSignUp('saved-seeker');
  await seeker.session.dispose();

  // Signed out, saving asks to log in first and brings me back.
  await page.goto(`/jobs/${jobId}`);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByLabel('Email or mobile number').fill(seeker.email);
  await page.getByLabel('Password').fill(seeker.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved', pressed: true })).toBeVisible();

  // It shows under My jobs → Saved.
  await page.goto('/applications');
  await expect(page.getByRole('heading', { name: 'My jobs' })).toBeVisible();
  await page.getByRole('link', { name: 'Saved' }).click();
  await expect(page).toHaveURL(/tab=saved/);
  const card = page.getByRole('article').filter({ hasText: title });
  await expect(card).toBeVisible();
  await expect(page.getByText('1 saved job.')).toBeVisible();

  // Unsaving from the list removes it.
  await card.getByRole('button', { name: 'Unsave job' }).click();
  await expect(page.getByText('No saved jobs yet')).toBeVisible();
});

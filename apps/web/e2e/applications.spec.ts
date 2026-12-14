import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiSignUp, publishJob, verifiedEmployer } from './support/helpers';

test('a job seeker applies to a job, sees it in My applications and withdraws', async ({
  page,
}) => {
  const employer = await verifiedEmployer('apply-owner');
  const title = `Cashier ${randomUUID().slice(0, 6)}`;
  const jobId = await publishJob(employer, title);
  await employer.session.dispose();

  const seeker = await apiSignUp('apply-seeker');
  expect(
    (
      await seeker.session.put('/candidates/me', { headline: 'Cashier with 3 years in retail' })
    ).status(),
  ).toBe(200);
  await seeker.session.dispose();

  // Signed out, the job page asks to log in first.
  await page.goto(`/jobs/${jobId}`);
  await page.getByRole('link', { name: 'Log in to apply' }).click();
  await page.getByLabel('Email or mobile number').fill(seeker.email);
  await page.getByLabel('Password').fill(seeker.password);
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByLabel('Note to the employer (optional)').fill('I live nearby.');
  await expect(page.getByText('your email and phone number')).toBeVisible();
  await page.getByRole('button', { name: 'Apply now' }).click();
  await expect(page.getByText(/You applied on/)).toBeVisible();

  await page.getByRole('link', { name: 'View my applications' }).click();
  await expect(page.getByRole('heading', { name: 'My applications' })).toBeVisible();
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  await expect(page.getByText('I live nearby.')).toBeVisible();
  await expect(page.getByText('Sent', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Withdraw' }).click();
  await page.getByRole('button', { name: 'Yes, withdraw' }).click();
  await expect(page.getByText(`Application to ${title} withdrawn.`)).toBeVisible();
  await expect(page.getByText('Withdrawn', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Withdraw' })).toHaveCount(0);
});

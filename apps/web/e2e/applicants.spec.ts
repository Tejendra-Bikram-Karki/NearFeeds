import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiSignUp, publishJob, verifiedEmployer } from './support/helpers';

test('an employer opens an applicant, sees their contact details and shortlists them', async ({
  page,
  browser,
}) => {
  const employer = await verifiedEmployer('applicants-owner');
  const title = `Cashier ${randomUUID().slice(0, 6)}`;
  const jobId = await publishJob(employer, title);
  await employer.session.dispose();

  const seeker = await apiSignUp('applicants-seeker');
  await seeker.session.put('/candidates/me', { headline: 'Cashier with 3 years in retail' });
  expect(
    (
      await seeker.session.post(`/jobs/${jobId}/applications`, { coverNote: 'I live nearby.' })
    ).status(),
  ).toBe(201);
  await seeker.session.dispose();

  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(employer.email);
  await page.getByLabel('Password').fill(employer.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();

  await page.goto(`/employer/${employer.orgId}/jobs`);
  await page.getByRole('link', { name: /1 applicant · 1 new/ }).click();
  await expect(page.getByRole('heading', { name: 'Applicants' })).toBeVisible();
  await page.getByRole('link', { name: /E2E applicants-seeker/ }).click();

  await expect(page.getByRole('heading', { name: 'E2E applicants-seeker' })).toBeVisible();
  await expect(page.getByText('I live nearby.')).toBeVisible();
  await expect(page.getByRole('link', { name: seeker.email })).toBeVisible();
  await expect(page.getByText('Reviewing', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Shortlist' }).click();
  await expect(page.getByText('Shortlisted', { exact: true })).toBeVisible();
  await expect(page.getByText(/moved it to Shortlisted/)).toBeVisible();

  // The candidate sees it in My applications.
  const theirs = await browser.newContext();
  const candidate = await theirs.newPage();
  await candidate.goto('/login');
  await candidate.getByLabel('Email or mobile number').fill(seeker.email);
  await candidate.getByLabel('Password').fill(seeker.password);
  await candidate.getByRole('button', { name: 'Log in' }).click();
  await expect(candidate.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
  await candidate.goto('/applications');
  await expect(candidate.getByText('Shortlisted', { exact: true })).toBeVisible();
  await theirs.close();
});

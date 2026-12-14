import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiSignUp, publishJob, verifiedEmployer } from './support/helpers';

test('an employer screens, shortlists, interviews and hires an applicant', async ({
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
  const step = (p: typeof page) =>
    p.getByRole('list', { name: 'Application progress' }).locator('[aria-current="step"]');
  await expect(step(page)).toHaveText('Screening');

  // Shortlist with a note for the team.
  await page.getByRole('button', { name: 'Shortlist' }).click();
  await page.getByLabel('Note for your team (optional)').fill('Strong retail background.');
  await page.getByRole('button', { name: 'Confirm: Shortlisted' }).click();
  await expect(step(page)).toHaveText('Shortlisted');
  await expect(page.getByText(/moved it from Screening to Shortlisted/)).toBeVisible();
  await expect(page.getByText('Strong retail background.')).toBeVisible();

  // Schedule an interview; the owner runs it.
  await page.getByRole('button', { name: 'Schedule an interview' }).click();
  await page.getByLabel('Address').fill('Head office, New Road');
  await page.getByLabel('Message to the candidate (optional)').fill('Bring your CV.');
  await page.getByRole('button', { name: 'Schedule interview' }).click();
  await expect(step(page)).toHaveText('Interview');
  await expect(page.getByText('Upcoming')).toBeVisible();

  // The candidate sees the interview in My applications.
  const theirs = await browser.newContext();
  const candidate = await theirs.newPage();
  await candidate.goto('/login');
  await candidate.getByLabel('Email or mobile number').fill(seeker.email);
  await candidate.getByLabel('Password').fill(seeker.password);
  await candidate.getByRole('button', { name: 'Log in' }).click();
  await expect(candidate.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
  await candidate.goto('/applications');
  await expect(candidate.getByText(/^Interview on /)).toBeVisible();
  await expect(candidate.getByText('Head office, New Road')).toBeVisible();
  await expect(candidate.getByText('Strong retail background.')).toHaveCount(0);

  // The bell shows unread updates; the interview invitation is among them.
  await candidate.getByRole('button', { name: /^Notifications, \d+ unread$/ }).click();
  const panel = candidate.getByRole('dialog', { name: 'Notifications' });
  await expect(panel.getByText(/^Interview invitation: /)).toBeVisible();
  await panel.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(candidate.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();
  await candidate.keyboard.press('Escape');

  // Feedback, then hire.
  await page.getByRole('button', { name: 'Record feedback' }).click();
  await page.getByRole('radio', { name: 'Strong yes' }).click();
  await page.getByLabel('Feedback').fill('Great with customers.');
  await page.getByRole('button', { name: 'Save feedback' }).click();
  await expect(step(page)).toHaveText('Interviewed');
  await page.getByRole('button', { name: 'Mark as hired' }).click();
  await page.getByRole('button', { name: 'Confirm: Hired' }).click();
  await expect(page.getByText(/moved it from Interviewed to Hired/)).toBeVisible();

  await candidate.reload();
  await expect(candidate.getByText('Hired', { exact: true }).first()).toBeVisible();
  await theirs.close();
});

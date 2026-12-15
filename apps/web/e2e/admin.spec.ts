import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  apiSignUp,
  grantPlatformRole,
  publishJob,
  totp,
  verifiedEmployer,
  mainNav,
} from './support/helpers';

test('a Super Admin approves a job that was waiting, from the admin dashboard', async ({
  page,
  browser,
}) => {
  // An employer without the Business Verified badge posts a job: it waits for approval.
  const employer = await verifiedEmployer('admin-employer', false);
  const title = `Business Head ${randomUUID().slice(0, 6)}`;
  await publishJob(employer, title);
  await employer.session.dispose();

  const theirs = await browser.newContext();
  const employerPage = await theirs.newPage();
  await employerPage.goto('/login');
  await employerPage.getByLabel('Email or mobile number').fill(employer.email);
  await employerPage.getByLabel('Password').fill(employer.password);
  await employerPage.getByRole('button', { name: 'Log in' }).click();
  await expect(employerPage.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
  await employerPage.goto(`/employer/${employer.orgId}/jobs`);
  await expect(employerPage.getByText('Not shown in search yet.', { exact: false })).toBeVisible();

  // A Super Admin with two-factor sign-in.
  const admin = await apiSignUp('admin-super');
  await grantPlatformRole(admin.email, 'super_admin');
  const setup = await admin.session.post('/me/mfa/totp');
  const secret = ((await setup.json()) as { data: { secret: string } }).data.secret;
  expect((await admin.session.post('/me/mfa/totp/confirm', { code: totp(secret) })).status()).toBe(
    200,
  );
  await admin.session.dispose();

  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(admin.email);
  await page.getByLabel('Password').fill(admin.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByLabel('Authentication code').fill(totp(secret, 1));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();

  await (await mainNav(page)).getByRole('link', { name: 'Admin', exact: true }).click();
  await expect(page.getByText('Jobs waiting for approval')).toBeVisible();
  await page.getByRole('link', { name: /Jobs waiting for approval/ }).click();
  await page.getByRole('textbox', { name: 'Search jobs' }).fill(title);
  await page.getByRole('button', { name: 'Search' }).click();
  const card = page.getByRole('listitem').filter({ hasText: title });
  await expect(card).toHaveCount(1);
  await card.getByRole('button', { name: 'Approve and publish' }).click();
  await expect(page.getByText(`"${title}" is approved and now live.`)).toBeVisible();

  // The employer now sees it live.
  await employerPage.reload();
  await expect(employerPage.getByText('Live', { exact: true })).toBeVisible();
  await theirs.close();
});

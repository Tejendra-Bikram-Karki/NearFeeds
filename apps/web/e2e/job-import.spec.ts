import { expect, test } from '@playwright/test';
import { apiSignUp, grantPlatformRole, totp } from './support/helpers';

test('an admin starts, schedules and stops jobs from other sites', async ({ page }, info) => {
  // One switch for the whole platform, so only one project may flip it.
  test.skip(info.project.name !== 'desktop', 'Runs once.');
  test.setTimeout(90_000);
  const admin = await apiSignUp('import-admin');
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

  await page.goto('/admin/job-import');
  await expect(page.getByRole('heading', { name: 'Job import', exact: true })).toBeVisible();

  // A partner feed needs the site's permission.
  await page.getByRole('button', { name: 'Add a partner feed' }).click();
  await page.getByLabel('Site name').fill('Partner Jobs');
  await page.getByLabel('Feed address').fill('https://feeds.example.com/jobs.xml');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Confirm that this site allows NearFeeds')).toBeVisible();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();

  await page.getByLabel('Start on (optional)').fill('2099-01-01T09:00');
  await page.getByRole('button', { name: 'Start imports' }).click();
  await expect(page.getByText('Waiting to start')).toBeVisible();

  await page.getByLabel('Start on (optional)').fill('');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Stop imports' }).click();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
});

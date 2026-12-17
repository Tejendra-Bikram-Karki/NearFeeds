import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiSignUp, grantPlatformRole, totp } from './support/helpers';

test('a Super Admin removes several feed posts at once with one reason', async ({ page }) => {
  test.setTimeout(120_000);
  const tag = randomUUID().slice(0, 6);
  const author = await apiSignUp('bulk-spammer');
  const places = await (await author.session.get('/locations/search?q=Thamel')).json();
  const thamel = places.data.find((p: { name: string }) => p.name === 'Thamel');
  for (const n of [1, 2]) {
    expect(
      (
        await author.session.post('/feed/posts', {
          kind: 'update',
          body: `Cheap followers ${tag} offer ${n}`,
          localityId: thamel.id,
        })
      ).status(),
    ).toBe(201);
  }
  await author.session.dispose();

  const admin = await apiSignUp('bulk-admin');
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

  await page.goto('/admin/manage');
  await page.getByRole('tab', { name: 'Feed posts' }).click();
  await page.getByLabel('Search').fill(tag);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText(`Cheap followers ${tag} offer 2`)).toBeVisible();

  await page.getByRole('checkbox', { name: 'Select all on this page' }).check();
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  const confirm = page.getByRole('button', { name: 'Yes, remove 2' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Reason').fill('Spam');
  await confirm.click();
  await expect(page.getByRole('status').filter({ hasText: 'Remove: 2 done' })).toBeVisible();
  const rows = page.getByRole('listitem').filter({ hasText: `Cheap followers ${tag}` });
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Removed' })).toHaveCount(2);
});

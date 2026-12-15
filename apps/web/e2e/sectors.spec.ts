import { expect, test } from '@playwright/test';
import { apiSignUp, grantPlatformRole, totp } from './support/helpers';

test('a Super Admin opens a sector and visitors can explore it', async ({ page, browser }) => {
  const admin = await apiSignUp('sector-admin');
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

  await page.goto('/admin/sectors');
  const community = page.getByRole('switch', { name: 'Community' });
  await expect(page.getByRole('switch', { name: 'Jobs' })).toBeDisabled();
  await expect(community).toHaveAttribute('aria-checked', 'false');
  await community.click();
  await expect(community).toHaveAttribute('aria-checked', 'true');

  try {
    // Signed-in navigation shows Explore once a sector beyond jobs is open.
    await page.reload();
    await expect(
      page.getByRole('navigation', { name: 'Spaces' }).getByRole('link', { name: 'Explore' }),
    ).toBeVisible();
    const visitor = await (await browser.newContext()).newPage();
    // Public pages cache sectors for a minute; the API answers at once.
    await expect
      .poll(async () => (await visitor.request.get('/api/v1/sectors/community')).status())
      .toBe(200);
    await visitor.goto('/explore');
    await expect(visitor.getByRole('heading', { name: 'Explore near you' })).toBeVisible();
  } finally {
    await community.click();
    await expect(community).toHaveAttribute('aria-checked', 'false');
  }
});

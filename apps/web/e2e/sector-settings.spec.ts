import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  apiSignUp,
  dropSector,
  grantPlatformRole,
  totp,
  verifiedEmployer,
} from './support/helpers';

test('a Super Admin builds a new sector with its own fields, and a business lists in it', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const tag = randomUUID().slice(0, 6);
  const name = `Boat rides ${tag}`;
  const slug = `boat-rides-${tag}`;

  const admin = await apiSignUp('sector-builder');
  await grantPlatformRole(admin.email, 'super_admin');
  const setup = await admin.session.post('/me/mfa/totp');
  const secret = ((await setup.json()) as { data: { secret: string } }).data.secret;
  expect((await admin.session.post('/me/mfa/totp/confirm', { code: totp(secret) })).status()).toBe(
    200,
  );
  await admin.session.dispose();

  try {
    await page.goto('/login');
    await page.getByLabel('Email or mobile number').fill(admin.email);
    await page.getByLabel('Password').fill(admin.password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.getByLabel('Authentication code').fill(totp(secret, 1));
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();

    // Create the sector; it starts switched off and opens its settings.
    await page.goto('/admin/sectors');
    await page.getByRole('button', { name: 'New sector' }).click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await expect(page.getByLabel('Web address')).toHaveValue(slug);
    await page.getByLabel('What businesses list').selectOption('tour');
    await page.getByRole('button', { name: 'Create sector' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/sectors/${slug}$`));
    await expect(page.getByRole('heading', { name })).toBeVisible();

    // Two extra fields: a required number shown on cards, and a yes or no.
    await page.getByRole('button', { name: 'Add field' }).click();
    await page.getByLabel('Field name').fill('Seats');
    await page.getByLabel('Field type').selectOption('number');
    await page.getByLabel('Required').check();
    await page.getByLabel('Show on listing cards').check();
    await page.getByRole('button', { name: 'Add field' }).click();
    await page.getByLabel('Field name').fill('Life jackets included');
    await page.getByLabel('Field type').selectOption('yes_no');
    await page.getByRole('button', { name: 'Save fields' }).click();
    await expect(page.getByText('Fields saved.')).toBeVisible();

    await page.getByLabel('New category name').fill('Lake boats');
    await page.getByRole('button', { name: 'Add category' }).click();
    await expect(page.getByText('Lake boats')).toBeVisible();

    const open = page.getByRole('switch', { name: 'Open to everyone' });
    await open.click();
    await expect(open).toHaveAttribute('aria-checked', 'true');

    // A business lists a boat ride and must give the seats.
    const owner = await verifiedEmployer('boat-owner');
    const biz = await (await browser.newContext()).newPage();
    await biz.goto('/login');
    await biz.getByLabel('Email or mobile number').fill(owner.email);
    await biz.getByLabel('Password').fill(owner.password);
    await biz.getByRole('button', { name: 'Log in' }).click();
    await expect(biz.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
    await biz.goto(`/employer/${owner.orgId}/listings/new`);
    await biz.getByText(name, { exact: true }).click();
    const title = `Sunset row on Phewa ${tag}`;
    await biz.getByLabel('Name').fill(title);
    await biz
      .getByLabel('Description')
      .fill('A quiet wooden boat across the lake at sunset, with a local boatman.');
    await biz.getByLabel('Category').selectOption({ label: 'Lake boats' });
    await biz.getByLabel('Life jackets included').check();
    // The boats leave from the lakeside, not the office: pin the spot on the map.
    await biz.getByLabel('Somewhere else: pin it on the map').check();
    const map = biz.getByRole('region', { name: 'Map: tap to pin the spot' });
    await expect(map.locator('canvas')).toBeVisible();
    if (test.info().project.name === 'mobile') await map.tap();
    else await map.click();
    await expect(biz.getByLabel('Street, building or landmark')).toBeVisible();
    await biz.getByLabel('Street, building or landmark').fill('Boat stand 3, Lakeside');
    await biz.getByRole('button', { name: 'Save draft' }).click();
    await expect(biz.getByText('Seats is required.')).toBeVisible();
    await biz.getByLabel('Seats').fill('8');
    await biz.getByRole('button', { name: 'Save draft' }).click();
    await expect(biz.getByRole('heading', { name: title })).toBeVisible();
    await biz.getByRole('button', { name: 'Publish' }).click();
    await expect(biz.getByText('Your listing is live.')).toBeVisible();
    await biz.getByRole('link', { name: 'View public page' }).click();

    const details = biz.getByRole('region', { name: 'Details' });
    await expect(details).toContainText('Seats');
    await expect(details).toContainText('8');
    await expect(details).toContainText('Life jackets included');
    await expect(details).toContainText('Yes');
    await expect(biz.getByRole('link', { name: 'Get directions' })).toHaveAttribute(
      'href',
      /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=-?\d+\.\d+,-?\d+\.\d+$/,
    );
    await expect(biz.getByText(/Boat stand 3, Lakeside/).first()).toBeVisible();
  } finally {
    await dropSector(slug);
  }
});

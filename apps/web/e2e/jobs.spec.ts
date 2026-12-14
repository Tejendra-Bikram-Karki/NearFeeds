import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@nearfeeds/database';
import { expect, type Page, test } from '@playwright/test';
import { apiSignUp } from './support/helpers';

async function logIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

/** An organization with a head office at Basantapur, marked verified so jobs go live at once. */
async function verifiedEmployer() {
  const owner = await apiSignUp('jobs-owner');
  const org = await owner.session.post('/orgs', {
    name: `Valley Accounts ${randomUUID().slice(0, 6)}`,
  });
  expect(org.status()).toBe(201);
  const orgId = ((await org.json()) as { data: { id: string } }).data.id;
  const branch = await owner.session.post(`/orgs/${orgId}/branches`, {
    name: 'Basantapur office',
    isHeadquarters: true,
    location: { lat: 27.7042, lng: 85.3067, source: 'manual' },
  });
  expect(branch.status()).toBe(201);
  await owner.session.dispose();

  const prisma = createPrismaClient({ connectionString: process.env['DATABASE_URL']! });
  try {
    await prisma.organization.update({
      where: { id: orgId },
      data: { verification: 'verified', verifiedAt: new Date() },
    });
  } finally {
    await prisma.$disconnect();
  }
  return { ...owner, orgId };
}

test('an employer posts a job and a visitor finds it near Kathmandu', async ({ page, browser }) => {
  const owner = await verifiedEmployer();
  const title = `Accountant ${randomUUID().slice(0, 6)}`;

  await page.goto('/login');
  await logIn(page, owner.email, owner.password);
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();

  await page.goto(`/employer/${owner.orgId}/jobs`);
  await page.getByRole('link', { name: 'Post a job' }).click();
  await page.getByLabel('Job title').fill(title);
  await page
    .getByLabel('Description')
    .fill('Keep the books for our shops, file monthly VAT returns and pay suppliers on time.');
  await page.getByLabel('Category').selectOption({ label: 'Accounting and finance' });
  await page.getByLabel('Branch').selectOption({ label: 'Basantapur office' });
  await page.getByLabel('Required skills').fill('Tally, Bookkeeping');
  await page.getByRole('button', { name: 'Save draft' }).click();

  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  // The saved choices show in the edit form once its options have loaded.
  await expect(page.getByLabel('Branch')).toHaveValue(/.+/);
  await expect(page.getByLabel('Branch').locator('option:checked')).toHaveText('Basantapur office');
  await expect(page.getByLabel('Category').locator('option:checked')).toHaveText(
    'Accounting and finance',
  );
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Live', { exact: true })).toBeVisible();

  // A visitor who is not signed in searches around Kathmandu.
  const other = await browser.newContext();
  const visitor = await other.newPage();
  const errors: string[] = [];
  visitor.on('console', (m) => {
    if (m.type() === 'error' && /worker/i.test(m.text())) errors.push(m.text());
  });
  await visitor.goto('/jobs');
  await visitor.getByPlaceholder('Job title or keyword').fill(title);
  await visitor.getByRole('button', { name: 'Search', exact: true }).click();
  await visitor.getByRole('link', { name: title }).first().click();
  await expect(visitor.getByRole('heading', { name: title })).toBeVisible();
  await expect(visitor.getByText('Tally')).toBeVisible();
  await expect(visitor.getByText('to see how well this job fits your profile.')).toBeVisible();
  // MapLibre loads its worker from /vendor (bundlers move the module it sits next to).
  expect(errors).toEqual([]);
  await other.close();
});

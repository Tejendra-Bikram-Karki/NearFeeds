import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { apiSignUp, verifiedEmployer } from './support/helpers';

async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
}

test('an employer asks screening questions and filters applicants who meet them', async ({
  page,
  browser,
}) => {
  const owner = await verifiedEmployer('screening-owner');
  const title = `Cashier ${randomUUID().slice(0, 6)}`;

  await logIn(page, owner.email, owner.password);
  await page.goto(`/employer/${owner.orgId}/jobs`);
  await page.getByRole('link', { name: 'Post a job' }).click();
  await page.getByLabel('Job title').fill(title);
  await page
    .getByLabel('Description')
    .fill('Handle the till, count cash at closing and help customers at the counter.');
  await page.getByLabel('Category').selectOption({ index: 1 });
  await page.getByLabel('Branch').selectOption({ label: 'Basantapur office' });

  // One template plus a custom number question with a minimum.
  await page.getByRole('button', { name: '+ Can you start within two weeks?' }).click();
  await page.getByRole('group', { name: 'Question 1' }).getByLabel('Must-have').check();
  await page.getByRole('button', { name: '+ Write your own question' }).click();
  const q2 = page.getByRole('group', { name: 'Question 2' });
  await q2.getByLabel('Question 2 text').fill('Years working a till?');
  await q2.getByLabel('Answer type for question 2').selectOption('number');
  await q2.getByLabel('Minimum for question 2').fill('2');
  await q2.getByLabel('Must-have').check();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByLabel('Question 2 text')).toHaveValue('Years working a till?');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  const jobId = page.url().split('/').at(-1)!;

  // Two candidates apply: one meets the must-haves, one doesn't.
  for (const [label, years] of [
    ['screening-strong', '4'],
    ['screening-new', '1'],
  ] as const) {
    const seeker = await apiSignUp(label);
    await seeker.session.put('/candidates/me', { headline: 'Cashier with retail experience' });
    await seeker.session.dispose();
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await logIn(p, seeker.email, seeker.password);
    await p.goto(`/jobs/${jobId}`);
    const apply = p.getByRole('button', { name: 'Apply now' });
    await expect(apply).toBeDisabled();
    await p
      .getByRole('radiogroup', { name: 'Can you start within two weeks?' })
      .getByRole('radio', { name: 'Yes' })
      .click();
    await p.getByLabel('Years working a till?').fill(years);
    await apply.click();
    await expect(p.getByText(/You applied on/)).toBeVisible();
    await ctx.close();
  }

  await page.goto(`/employer/${owner.orgId}/applicants?jobId=${jobId}`);
  await expect(page.getByText('Meets must-haves', { exact: false }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /E2E screening-new/ })).toBeVisible();
  await page.getByRole('button', { name: 'Meets must-haves' }).click();
  await expect(page.getByRole('link', { name: /E2E screening-new/ })).toHaveCount(0);
  await page.getByRole('link', { name: /E2E screening-strong/ }).click();
  await expect(page.getByText('✓ Meets every must-have')).toBeVisible();
  await expect(page.getByText('Years working a till?')).toBeVisible();
  await expect(page.getByText('4 ✓')).toBeVisible();
  // The AI card explains what it would send; CI runs without a Gemini key.
  await expect(page.getByText('AI evaluation is not set up on this server yet.')).toBeVisible();
  await expect(page.getByText(/Only anonymised facts are sent/)).toBeVisible();
});

test('AI evaluation is off until an employer admin turns it on', async ({ page }) => {
  const owner = await verifiedEmployer('ai-optin-owner');
  await logIn(page, owner.email, owner.password);
  await page.goto(`/employer/${owner.orgId}`);
  const toggle = page.getByRole('switch', { name: /let your team evaluate applicants with AI/ });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
});

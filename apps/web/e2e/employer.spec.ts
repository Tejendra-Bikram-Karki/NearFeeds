import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { apiSignUp, emailedLink } from './support/helpers';

async function logIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

test('an employer creates an organization, adds a branch and invites a colleague who joins', async ({
  page,
  browser,
}) => {
  const owner = await apiSignUp('org-owner');
  const colleague = await apiSignUp('org-colleague');
  await owner.session.dispose();
  await colleague.session.dispose();
  const name = `Himal Traders ${randomUUID().slice(0, 6)}`;

  await page.goto('/login');
  await logIn(page, owner.email, owner.password);
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();

  // Job seekers do not see the Organization area until they turn on employer mode.
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Organization' }),
  ).toHaveCount(0);
  await page.getByRole('link', { name: 'Run a business? Turn on organization mode' }).click();
  await page.getByRole('switch', { name: 'Organization mode' }).click();
  await expect(page.getByRole('link', { name: 'Open Organization area' })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Organization' })
    .click();
  await page.getByRole('link', { name: 'Create an organization' }).click();
  await page.getByLabel('Name people know you by').fill(name);
  await page.getByLabel('Tax number').fill('123');
  await page.getByRole('button', { name: 'Create organization' }).click();
  await expect(page.getByText('Enter the tax number as written.')).toBeVisible();
  await page.getByLabel('Tax number').fill('123456789');
  await page.getByRole('button', { name: 'Create organization' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.getByText('Not verified')).toBeVisible();

  await page.getByRole('link', { name: 'Branches' }).click();
  await page.getByRole('button', { name: 'Add a branch' }).click();
  await page.getByLabel('Branch name').fill('Lakeside outlet');
  await page.getByLabel('This is the head office').check();
  await page.getByLabel('City or town').fill('Pokhara');
  await page.getByRole('option', { name: /^Pokhara/ }).click();
  await expect(page.getByLabel('Country')).toHaveValue('NP');
  await page.getByRole('button', { name: 'Add branch' }).click();
  await expect(page.getByText('Branch added.')).toBeVisible();
  await expect(page.getByText('Head office')).toBeVisible();

  await page.getByRole('link', { name: 'Team' }).click();
  await page.getByLabel('Email').fill(colleague.email);
  await page.getByLabel('Role', { exact: true }).selectOption({ label: 'Recruiter' });
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText(`Invitation sent to ${colleague.email}.`)).toBeVisible();

  // The colleague opens the emailed link in their own browser and joins.
  const link = await emailedLink(colleague.email, /https?:\/\/\S+\/invitations\/\S+/);
  const other = await browser.newContext();
  const theirs = await other.newPage();
  await theirs.goto(new URL(link).pathname);
  await expect(theirs.getByRole('heading', { name: `Join ${name}` })).toBeVisible();
  await theirs.getByRole('link', { name: 'Log in to accept' }).click();
  await logIn(theirs, colleague.email, colleague.password);
  await theirs.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(theirs.getByRole('heading', { name })).toBeVisible();
  await other.close();

  // The public company page shows the branch.
  const slug = (await page.getByRole('link', { name: /^\/companies\// }).textContent())!.trim();
  await page.goto(slug);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.getByText('Lakeside outlet')).toBeVisible();
});

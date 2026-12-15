import { expect, type Page, test } from '@playwright/test';
import { apiSignUp } from './support/helpers';

async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
}

test('a job seeker builds a profile and previews what employers see', async ({ page }) => {
  const { email, password, session } = await apiSignUp('profile');
  await session.dispose();
  await logIn(page, email, password);

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'My profile' })
    .click();
  await expect(page.getByRole('heading', { name: 'My profile' })).toBeVisible();
  await expect(page.getByText('Profile 0% complete')).toBeVisible();

  await page.getByLabel('Headline').fill('Accountant with 4 years of Tally experience');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Profile 10% complete')).toBeVisible();

  await page.getByLabel('City or town').fill('Pokhara');
  await page.getByRole('option', { name: /^Pokhara/ }).click();
  await page.getByRole('button', { name: 'Save location' }).click();
  await expect(page.getByText('Profile 25% complete')).toBeVisible();

  for (const skill of ['Tally', 'Bookkeeping', 'Customer service']) {
    await page.getByLabel('Add a skill').fill(skill);
    await page.getByLabel('Add a skill').press('Enter');
  }
  await page.getByRole('button', { name: 'Save skills' }).click();
  await expect(page.getByText('Profile 40% complete')).toBeVisible();

  await page.getByRole('link', { name: 'Preview as an employer' }).click();
  await expect(page.getByText('Accountant with 4 years of Tally experience')).toBeVisible();
  await expect(page.getByText(/Pokhara/)).toBeVisible();
  // Contact details stay hidden by default.
  await expect(page.getByText(/shared only after you apply/)).toBeVisible();
  await expect(page.getByText(email)).toHaveCount(0);
});

import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { apiSignUp } from './support/helpers';

async function logIn(browser: Browser, email: string, password: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
  return page;
}

test('finds someone by name, starts with a suggested opener and gets smart replies', async ({
  browser,
}) => {
  const tag = randomUUID().slice(0, 6);
  const owner = await apiSignUp(`cafe${tag}`);
  await owner.session.dispose();
  const seeker = await apiSignUp('seeker');
  await seeker.session.dispose();

  const s = await logIn(browser, seeker.email, seeker.password);
  await s.goto('/messages');
  await s.getByRole('link', { name: 'New message' }).click();
  await s.getByLabel('To', { exact: true }).fill(`cafe${tag}`);
  const person = s.getByRole('option', { name: new RegExp(`E2E cafe${tag}`) });
  await expect(person).toBeVisible();
  await s.getByLabel('To', { exact: true }).press('Enter');
  await expect(s.getByText(`Start a conversation with E2E cafe${tag}`)).toBeVisible();

  // An opener fills the box; it is sent only when I press Send.
  await s.getByRole('button', { name: 'Hi! Are you still hiring?' }).click();
  await expect(s.getByLabel('Message', { exact: true })).toHaveValue('Hi! Are you still hiring?');
  await s.getByRole('button', { name: 'Send' }).click();
  await expect(s).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);

  // The owner replies with a question about an interview.
  const o = await logIn(browser, owner.email, owner.password);
  await o.goto('/messages');
  await o.getByRole('tab', { name: /Requests/ }).click();
  await o.getByRole('link', { name: /E2E seeker/ }).click();
  await o.getByLabel('Message', { exact: true }).fill('Yes! Can you come for an interview Sunday?');
  await o.getByLabel('Message', { exact: true }).press('Enter');

  // The seeker gets replies that fit.
  const replies = s.getByRole('group', { name: 'Suggested replies' });
  await expect(replies.getByRole('button', { name: 'Yes, that works for me.' })).toBeVisible({
    timeout: 12_000,
  });
  await replies.getByRole('button', { name: 'What time suits you?' }).click();
  await s.getByLabel('Message', { exact: true }).press('Enter');
  await expect(s.locator('ol').getByText('What time suits you?')).toBeVisible();

  // Searching the conversation list.
  await s.goto('/messages');
  await s.getByLabel('Search conversations').fill(`cafe${tag}`);
  await expect(s.getByRole('link', { name: new RegExp(`E2E cafe${tag}`) })).toBeVisible();
  await s.getByLabel('Search conversations').fill('nobody-by-this-name');
  await expect(s.getByText('No conversations match')).toBeVisible();
});

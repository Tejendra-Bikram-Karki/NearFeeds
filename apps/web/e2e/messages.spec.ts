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

test('a job seeker messages a poster from the feed and they chat', async ({ browser }) => {
  const tag = randomUUID().slice(0, 6);
  const owner = await apiSignUp('dm-owner');
  const places = await (await owner.session.get('/locations/search?q=Thamel')).json();
  const thamel = places.data.find((p: { name: string }) => p.name === 'Thamel');
  await owner.session.post('/feed/posts', {
    kind: 'hiring',
    body: `Need a cook for our Thamel restaurant ${tag}`,
    localityId: thamel.id,
  });
  await owner.session.dispose();
  const seeker = await apiSignUp('dm-seeker');
  await seeker.session.dispose();

  // The seeker finds the post and writes to its author.
  const s = await logIn(browser, seeker.email, seeker.password);
  await s.goto('/feed');
  const post = s.getByRole('article').filter({ hasText: tag });
  await post.getByRole('link', { name: 'Message' }).click();
  await expect(s.getByText('Start a conversation with E2E dm-owner')).toBeVisible();
  await s.getByLabel('Message', { exact: true }).fill(`Hello! I have 5 years as a cook. ${tag}`);
  await s.getByRole('button', { name: 'Send' }).click();
  await expect(s).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
  await expect(s.locator('ol').getByText(`Hello! I have 5 years as a cook. ${tag}`)).toBeVisible();

  // The owner sees a request, reads it and replies.
  const o = await logIn(browser, owner.email, owner.password);
  await expect(o.getByRole('link', { name: 'Messages, 1 unread' })).toBeVisible();
  await o.getByRole('link', { name: 'Messages, 1 unread' }).click();
  await o.getByRole('tab', { name: 'Requests (1)' }).click();
  await o.getByRole('link', { name: /E2E dm-seeker/ }).click();
  await expect(o.getByText('wants to message you')).toBeVisible();
  await o.getByLabel('Message', { exact: true }).fill('Great, can you come for a trial on Sunday?');
  await o.getByLabel('Message', { exact: true }).press('Enter');
  await expect(o.getByText('wants to message you')).toHaveCount(0);

  // The seeker gets the reply without reloading, and the owner sees "Seen".
  await expect(s.locator('ol').getByText('Great, can you come for a trial on Sunday?')).toBeVisible(
    {
      timeout: 12_000,
    },
  );
  await expect(o.getByText('Seen')).toBeVisible({ timeout: 12_000 });

  // Replying moved it from Requests to the owner's inbox.
  await o.goto('/messages');
  await expect(o.getByRole('tab', { name: 'Requests', exact: true })).toBeVisible();
  await expect(o.getByRole('link', { name: /E2E dm-seeker/ })).toBeVisible();
});

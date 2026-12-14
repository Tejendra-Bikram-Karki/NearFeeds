import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiSignUp } from './support/helpers';

test('people nearby post, react and comment in the feed', async ({ page }) => {
  const tag = randomUUID().slice(0, 6);
  const author = await apiSignUp('feed-author');
  const places = await (await author.session.get('/locations/search?q=Thamel')).json();
  const thamel = places.data.find((p: { name: string }) => p.name === 'Thamel');
  expect(
    (
      await author.session.post('/feed/posts', {
        kind: 'hiring',
        body: `Hiring a barista for our Thamel cafe ${tag}. Morning shifts.`,
        localityId: thamel.id,
      })
    ).status(),
  ).toBe(201);
  await author.session.dispose();

  const reader = await apiSignUp('feed-reader');
  await reader.session.dispose();
  await page.goto('/feed');
  await page.getByLabel('Email or mobile number').fill(reader.email);
  await page.getByLabel('Password').fill(reader.password);
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(
    page.getByRole('heading', { name: /What's happening around Kathmandu/ }),
  ).toBeVisible();
  // Nothing is wider than the screen on phones.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  const post = page.getByRole('article').filter({ hasText: tag });
  await expect(post).toBeVisible();
  await expect(post.getByText('Hiring nearby')).toBeVisible();
  await expect(post.getByText(/Thamel · \d+ km away/)).toBeVisible();

  // React: a quick like, then switch to celebrate from the picker.
  await post.getByRole('button', { name: 'Like' }).click();
  await expect(post.getByText('1 reaction')).toBeVisible();
  await post.getByRole('button', { name: 'More reactions' }).click();
  await post.getByRole('button', { name: 'Celebrate' }).click();
  await expect(post.getByRole('button', { name: 'Celebrate', pressed: true })).toBeVisible();

  // Comment.
  await post.getByRole('button', { name: 'Comment' }).click();
  await post.getByLabel('Write a comment').fill('I can start Monday!');
  await post.getByRole('button', { name: 'Reply' }).click();
  await expect(post.getByText('I can start Monday!')).toBeVisible();
  await expect(post.getByText('1 comment')).toBeVisible();

  // Write a post of my own; it appears at the top.
  await page.getByRole('button', { name: 'Looking for work' }).first().click();
  await page.getByLabel('Your post').fill(`Experienced cook looking for work ${tag}`);
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  const mine = page.getByRole('article').first();
  await expect(mine).toContainText(`Experienced cook looking for work ${tag}`);
  await expect(mine.getByText('Looking for work').first()).toBeVisible();

  // Filtering by kind hides other posts.
  await page.getByRole('button', { name: 'Ask nearby' }).last().click();
  await expect(page.getByRole('article').filter({ hasText: tag })).toHaveCount(0);
});

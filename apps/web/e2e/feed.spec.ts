import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiSignUp, grantPlatformRole, totp } from './support/helpers';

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

test('a moderator removes a reported scam post and the author is told why', async ({ page }) => {
  const tag = randomUUID().slice(0, 6);
  const author = await apiSignUp('feed-scammer');
  const places = await (await author.session.get('/locations/search?q=Thamel')).json();
  const thamel = places.data.find((p: { name: string }) => p.name === 'Thamel');
  const created = await author.session.post('/feed/posts', {
    kind: 'hiring',
    body: `Pay NPR 50,000 and get a job in Dubai ${tag}`,
    localityId: thamel.id,
  });
  const postId = ((await created.json()) as { data: { id: string } }).data.id;
  await author.session.dispose();

  const reporter = await apiSignUp('feed-flagger');
  expect(
    (
      await reporter.session.post(`/feed/posts/${postId}/report`, { reason: 'Scam or fake job' })
    ).status(),
  ).toBe(204);
  await reporter.session.dispose();

  const mod = await apiSignUp('feed-moderator');
  await grantPlatformRole(mod.email, 'content_moderator');
  const setup = await mod.session.post('/me/mfa/totp');
  const secret = ((await setup.json()) as { data: { secret: string } }).data.secret;
  expect((await mod.session.post('/me/mfa/totp/confirm', { code: totp(secret) })).status()).toBe(
    200,
  );
  await mod.session.dispose();

  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(mod.email);
  await page.getByLabel('Password').fill(mod.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByLabel('Authentication code').fill(totp(secret, 1));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();

  await page.goto('/admin/posts');
  const card = page.getByRole('article').filter({ hasText: tag });
  await expect(card.getByText('1 report')).toBeVisible();
  await expect(card.getByText('Scam or fake job')).toBeVisible();
  await card.getByRole('button', { name: 'Remove…' }).click();
  await card.getByRole('button', { name: 'Scam or asks for money to get a job' }).click();
  await card.getByRole('button', { name: 'Remove post' }).click();
  await expect(page.getByText('Post removed and the author told why.')).toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: tag })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Decided' }).click();
  const decided = page.getByRole('article').filter({ hasText: tag });
  await expect(decided.getByText('Removed', { exact: true })).toBeVisible();
});

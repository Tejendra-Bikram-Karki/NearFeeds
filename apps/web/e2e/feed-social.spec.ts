import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { apiSignUp } from './support/helpers';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

async function logIn(browser: Browser, email: string, password: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
  return page;
}

test('posts with photos and @mentions, and reposts with thoughts', async ({ browser }) => {
  const tag = randomUUID().slice(0, 6);
  const friend = await apiSignUp(`friend${tag}`);
  const friendId = (await (await friend.session.get('/me')).json()).data.id as string;
  await friend.session.dispose();
  const writer = await apiSignUp('writer');
  await writer.session.dispose();

  // The writer mentions their friend, picked from suggestions, and adds a photo.
  const w = await logIn(browser, writer.email, writer.password);
  await w.goto('/feed');
  await w.getByRole('button', { name: /Start a post/ }).click();
  const box = w.getByLabel('Your post');
  await box.fill(`New coffee machine at the shop ${tag}! Thanks @friend${tag.slice(0, 4)}`);
  const option = w.getByRole('option', { name: new RegExp(`E2E friend${tag}`) });
  await expect(option).toBeVisible();
  await box.press('Enter');
  await expect(box).toHaveValue(`New coffee machine at the shop ${tag}! Thanks @E2E friend${tag} `);
  await w.getByLabel('Add photos').setInputFiles({
    name: 'shop.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(w.getByRole('list', { name: 'Photos to post' }).locator('li')).toHaveCount(1);
  await expect(w.getByText('Uploading…')).toHaveCount(0);
  await w.getByRole('button', { name: 'Post', exact: true }).click();

  const post = w.getByRole('article').filter({ hasText: `New coffee machine at the shop ${tag}` });
  await expect(post.getByRole('link', { name: `E2E friend${tag}` })).toHaveAttribute(
    'href',
    `/people/${friendId}`,
  );
  await post.getByRole('button', { name: 'Open photo 1 of 1' }).click();
  await expect(w.getByRole('dialog', { name: /photo 1 of 1/ })).toBeVisible();
  await w.keyboard.press('Escape');
  await expect(w.getByRole('dialog')).toHaveCount(0);

  // The friend was told, and reposts with their own words.
  const f = await logIn(browser, friend.email, friend.password);
  await f.getByRole('button', { name: /Notifications/ }).click();
  await expect(f.getByText('E2E writer mentioned you in a post')).toBeVisible();
  await f.goto('/feed');
  const original = f
    .getByRole('article')
    .filter({ hasText: `New coffee machine at the shop ${tag}` });
  await original.getByRole('button', { name: 'Repost' }).click();
  await f.getByRole('menuitem', { name: /Repost with your thoughts/ }).click();
  await f.getByLabel('Repost with your thoughts').fill(`Best coffee in Thamel ${tag}`);
  await original.getByRole('button', { name: 'Repost', exact: true }).last().click();
  await expect(f.getByText('Reposted to your network.')).toBeVisible();

  const share = f.getByRole('article').first();
  await expect(share).toContainText(`Best coffee in Thamel ${tag}`);
  await expect(share).toContainText(`New coffee machine at the shop ${tag}`);
  await expect(share.getByRole('link', { name: 'View original post →' })).toBeVisible();
  await expect(original.getByText('1 repost')).toBeVisible();

  expect(await f.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

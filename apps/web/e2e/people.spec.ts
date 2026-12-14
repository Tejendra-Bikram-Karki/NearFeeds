import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { apiSignUp } from './support/helpers';

/** A 1×1 PNG: enough for the browser to crop and upload. */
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

test('a member adds a photo and cover, and others see a LinkedIn-style profile', async ({
  browser,
}) => {
  const tag = randomUUID().slice(0, 6);
  const owner = await apiSignUp('people-owner');
  await owner.session.put('/candidates/me', { headline: `Barista in Thamel ${tag}` });
  await owner.session.post('/candidates/me/experiences', {
    title: 'Barista',
    companyName: `Himalayan Java ${tag}`,
    employmentType: 'full_time',
    startDate: '2023-03-01',
  });
  const places = await (await owner.session.get('/locations/search?q=Thamel')).json();
  const thamel = places.data.find((p: { name: string }) => p.name === 'Thamel');
  await owner.session.post('/feed/posts', {
    kind: 'update',
    body: `Latte art practice today ${tag}`,
    localityId: thamel.id,
  });
  const ownerId = (await (await owner.session.get('/me')).json()).data.id as string;
  await owner.session.dispose();

  // The owner adds a profile photo and cover from the profile editor.
  const o = await logIn(browser, owner.email, owner.password);
  await o.goto('/profile');
  await o.getByLabel('Profile photo file').setInputFiles({
    name: 'me.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(o.getByText('Profile photo updated.')).toBeVisible();
  await o.getByLabel('Cover image file').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(o.getByText('Cover image updated.')).toBeVisible();
  await expect(o.getByRole('button', { name: 'Remove photo' })).toBeVisible();

  // Their own profile shows everything, and "View as others" hides private work history.
  await o.getByRole('link', { name: 'View my profile →' }).click();
  await expect(o).toHaveURL(new RegExp(`/people/${ownerId}$`));
  await expect(o.getByRole('heading', { name: 'E2E people-owner' })).toBeVisible();
  await expect(o.getByText(`Himalayan Java ${tag}`)).toBeVisible();
  await expect(o.getByRole('link', { name: 'Edit profile' })).toBeVisible();
  await o.getByRole('button', { name: 'View as others' }).click();
  await expect(o.getByText('Your experience and skills are private.')).toBeVisible();
  await expect(o.getByText(`Himalayan Java ${tag}`)).toHaveCount(0);
  await o.getByRole('button', { name: 'Back to my view' }).click();
  // The header shows the photo and links to the profile.
  const photo = o.getByRole('link', { name: 'View my profile', exact: true }).locator('img');
  await expect(photo).toHaveJSProperty('complete', true);
  expect(await photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  // A stranger finds the owner from the feed and opens their profile.
  const stranger = await apiSignUp('people-stranger');
  await stranger.session.dispose();
  const s = await logIn(browser, stranger.email, stranger.password);
  await s.goto('/feed');
  await s
    .getByRole('article')
    .filter({ hasText: tag })
    .getByRole('link', { name: 'E2E people-owner' })
    .click();
  await expect(s.getByRole('heading', { name: 'E2E people-owner' })).toBeVisible();
  await expect(s.getByText(`Barista in Thamel ${tag}`).first()).toBeVisible();
  await expect(
    s.getByRole('region', { name: 'Activity' }).getByText(`Latte art practice today ${tag}`),
  ).toBeVisible();
  await expect(s.getByText("E2E's experience and skills are private.")).toBeVisible();
  await expect(s.getByRole('link', { name: 'Edit profile' })).toHaveCount(0);
  await expect(s.getByRole('link', { name: 'Message', exact: true }).first()).toHaveAttribute(
    'href',
    `/messages/new?to=${ownerId}`,
  );
  const overflow = await s.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

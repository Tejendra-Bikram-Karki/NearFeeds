import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createPrismaClient } from '@nearfeeds/database';
import { expect, type Page, test } from '@playwright/test';
import { apiSignUp, setSectorActive } from './support/helpers';

const VIDEO = path.join(import.meta.dirname, 'fixtures', 'reel.webm');

async function waitForSector(page: Page, slug: string) {
  // The open-sector list is cached for up to 30 seconds.
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get('/api/v1/sectors')).json()) as {
          data: { slug: string }[];
        };
        return body.data.some((s) => s.slug === slug);
      },
      { timeout: 40_000, intervals: [1_000] },
    )
    .toBe(true);
}

async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test('members post, like, comment on and share reels, and earn points from sponsored ones', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await setSectorActive('earn', true);
  const prisma = createPrismaClient({ connectionString: process.env['DATABASE_URL']! });
  try {
    await waitForSector(page, 'earn');

    // A friend to share with, and an organization with an approved sponsored reel.
    const friendLabel = `earn-friend-${randomUUID().slice(0, 6)}`;
    const friend = await apiSignUp(friendLabel);
    const brand = await apiSignUp('earn-brand');
    const org = await brand.session.post('/orgs', {
      name: `Momo House ${randomUUID().slice(0, 6)}`,
    });
    const orgId = ((await org.json()) as { data: { id: string } }).data.id;
    const bytes = await readFile(VIDEO);
    const upload = await brand.session.post('/documents/upload-url', {
      kind: 'reel_video',
      fileName: 'ad.webm',
      contentType: 'video/webm',
      sizeBytes: bytes.length,
    });
    const created = (await upload.json()) as {
      data: { document: { id: string }; upload: { url: string; headers: Record<string, string> } };
    };
    const put = await fetch(created.data.upload.url, {
      method: 'PUT',
      headers: created.data.upload.headers,
      body: bytes,
    });
    expect(put.ok).toBe(true);
    await brand.session.post(`/documents/${created.data.document.id}/complete`);
    const ad = await brand.session.post(`/orgs/${orgId}/ads`, {
      videoDocumentId: created.data.document.id,
      caption: 'Steamed momos, two for one',
      linkUrl: 'https://example.com/momo',
      linkLabel: 'Order now',
      rewardPoints: 7,
      maxViews: 50,
    });
    expect(ad.status()).toBe(201);
    const adBody = (await ad.json()) as { data: { id: string; reel: { id: string } } };
    const adId = adBody.data.id;
    await prisma.adCampaign.update({ where: { id: adId }, data: { status: 'active' } });

    // A member opens Earn from the spaces menu and posts a reel.
    const me = await apiSignUp('earn-poster');
    await logIn(page, me.email, me.password);
    // Walk Together and Earn live under Explore, and as cards on the home page.
    await page
      .getByRole('navigation', { name: 'What do you want to do?' })
      .getByRole('link', { name: /^Earn/ })
      .click();
    await expect(page).toHaveURL(/\/earn$/);
    await page
      .getByRole('navigation', { name: 'Earn' })
      .getByRole('link', { name: 'Post a reel' })
      .click();
    await page.locator('#reel-video').setInputFiles(VIDEO);
    await page.getByLabel('Caption').fill('Evening walk by the lake');
    await page.getByRole('button', { name: 'Post reel' }).click();
    await expect(page).toHaveURL(/\/earn\/r\//);
    const mine = page.getByRole('article', { name: /Reel by E2E earn-poster/ });
    await expect(mine).toBeVisible();
    await expect(mine.getByText('Evening walk by the lake')).toBeVisible();

    // Like, comment and share it to the friend's messages.
    await mine.getByRole('button', { name: 'Like', exact: true }).click();
    await expect(mine.getByRole('button', { name: 'Unlike' })).toBeVisible();
    await mine.getByRole('button', { name: 'Comments' }).click();
    const comments = page.getByRole('dialog', { name: /Comments/ });
    await comments.getByLabel('Add a comment').fill('Lovely colours');
    await comments.getByRole('button', { name: 'Post' }).click();
    await expect(comments.getByText('Lovely colours')).toBeVisible();
    await comments.getByRole('button', { name: 'Close' }).click();

    await mine.getByRole('button', { name: 'Share' }).click();
    const share = page.getByRole('dialog', { name: 'Share reel' });
    await share.getByLabel('Send in a message').fill(friendLabel);
    await share.getByRole('button', { name: new RegExp(friendLabel) }).click();
    await share.getByRole('button', { name: 'Send to 1' }).click();
    await expect(page.getByText('Sent to 1 person')).toBeVisible();

    // The feed mixes in sponsored reels.
    await page.getByRole('link', { name: 'Watch more reels' }).click();
    await expect(page).toHaveURL(/\/earn$/);
    await expect(page.getByText('Sponsored').first()).toBeAttached();

    // Watching this organization's sponsored reel pays once.
    await page.goto(`/earn/r/${adBody.data.reel.id}`);
    const sponsored = page.getByRole('article', { name: /Reel by Momo House/ });
    await expect(sponsored.getByText('Sponsored')).toBeVisible();
    await expect(sponsored.getByRole('link', { name: /Order now/ })).toHaveAttribute(
      'href',
      'https://example.com/momo',
    );
    await expect(sponsored.getByText('✓ Earned 7 pts')).toBeVisible({ timeout: 40_000 });
    await expect(page.getByRole('link', { name: 'Points balance: 7' })).toBeVisible();

    await page
      .getByRole('navigation', { name: 'Earn' })
      .getByRole('link', { name: 'My points' })
      .click();
    await expect(page.getByText(/Watched Momo House .*sponsored reel/)).toBeVisible();

    // The friend got the reel as a message.
    const inbox = await friend.session.get('/me/conversations?box=requests');
    expect(JSON.stringify(await inbox.json())).toContain('/earn/r/');
  } finally {
    // Earn stays open: desktop and mobile runs share the database, and switching it
    // off here would pull the space out from under the other run.
    await prisma.$disconnect();
  }
});

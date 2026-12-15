import { expect, test } from '@playwright/test';
import { apiSignUp, setSectorActive } from './support/helpers';

// Not restaurants: listings.spec switches that one on and off in parallel.
const OPEN = ['stays', 'shops'];

test('people switch between Jobs and Explore, and between nearby sectors', async ({ page }) => {
  // Public pages cache sectors for a minute each, so this test waits for them.
  test.setTimeout(240_000);
  for (const slug of OPEN) await setSectorActive(slug, true);
  try {
    // The open-sector list is cached for up to 30 seconds.
    await expect
      .poll(
        async () => {
          const body = (await (await page.request.get('/api/v1/sectors')).json()) as {
            data: { slug: string }[];
          };
          return OPEN.every((s) => body.data.some((x) => x.slug === s));
        },
        { timeout: 40_000, intervals: [1_000] },
      )
      .toBe(true);

    // Public pages cache the open sectors for a minute too.
    await expect
      .poll(
        async () => {
          await page.goto('/explore');
          return page
            .getByRole('main')
            .getByRole('link', { name: /Hotels and stays/ })
            .count();
        },
        { timeout: 100_000, intervals: [3_000] },
      )
      .toBeGreaterThan(0);
    await expect
      .poll(
        async () => {
          await page.goto('/explore/stays');
          return page.getByRole('navigation', { name: 'Nearby places' }).count();
        },
        { timeout: 100_000, intervals: [3_000] },
      )
      .toBeGreaterThan(0);

    const user = await apiSignUp('spaces');
    await page.goto('/login');
    await page.getByLabel('Email or mobile number').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: 'Log in' }).click();

    const choices = page.getByRole('navigation', { name: 'What do you want to do?' });
    await expect(choices.getByRole('link', { name: /Find work/ })).toBeVisible();
    await choices.getByRole('link', { name: /Explore nearby/ }).click();
    await expect(page).toHaveURL(/\/explore$/);
    await expect(page.getByRole('heading', { name: 'Explore near you' })).toBeVisible();
    const spaces = page.getByRole('navigation', { name: 'Spaces' });
    // Only Jobs and Explore sit in the switcher; everything else is a card under Explore.
    await expect(spaces.getByRole('link')).toHaveCount(2);
    await expect(spaces.getByRole('link', { name: 'Explore' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page
      .getByRole('link', { name: /Hotels and stays/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: /Hotels and stays near you/ })).toBeVisible();
    const nearby = page.getByRole('navigation', { name: 'Nearby places' });
    await nearby.getByRole('link', { name: /Shops/ }).click();
    await expect(page).toHaveURL(/\/explore\/shops$/);
    await expect(nearby.getByRole('link', { name: /Shops/ })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await spaces.getByRole('link', { name: 'Jobs' }).click();
    await expect(page).toHaveURL(/\/jobs$/);
    await expect(spaces.getByRole('link', { name: 'Jobs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  } finally {
    for (const slug of OPEN) await setSectorActive(slug, false);
  }
});

import { expect, test } from '@playwright/test';
import { apiSignUp, setSectorActive } from './support/helpers';

const walkProfile = (label: string, lat: number, lng: number) => ({
  birthDate: '1994-06-01',
  bio: 'Sunrise walks around the Garden of Dreams.',
  paces: ['steady'],
  times: ['early_morning'],
  purposes: ['friendship'],
  area: { lat, lng, label, countryCode: 'NP' },
  safetyAccepted: true,
});

test('adults join Walk Together, find a walker nearby and chat only after both say yes', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await setSectorActive('walk', true);
  try {
    // The open-sector list is cached for up to 30 seconds.
    await expect
      .poll(
        async () => {
          const body = (await (await page.request.get('/api/v1/sectors')).json()) as {
            data: { slug: string }[];
          };
          return body.data.some((s) => s.slug === 'walk');
        },
        { timeout: 40_000, intervals: [1_000] },
      )
      .toBe(true);

    const sita = await apiSignUp('walk-sita');
    // A per-run area name tells this Sita apart from walkers other runs left nearby.
    const area = `Lazimpat ${Math.random().toString(36).slice(2, 7)}`;
    const joined = await sita.session.put(
      '/walk/me',
      walkProfile(`${area}, Kathmandu`, 27.7233, 85.3232),
    );
    expect(joined.status()).toBe(200);

    const ram = await apiSignUp('walk-ram');
    await page.goto('/login');
    await page.getByLabel('Email or mobile number').fill(ram.email);
    await page.getByLabel('Password').fill(ram.password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Walk Together and Earn live under Explore, and as cards on the home page.
    await page
      .getByRole('navigation', { name: 'What do you want to do?' })
      .getByRole('link', { name: /^Walk together/ })
      .click();
    await expect(page).toHaveURL(/\/walk/);
    await expect(
      page.getByRole('heading', { name: 'Find people nearby to walk with' }),
    ).toBeVisible();

    // Under 18 is refused.
    const teen = new Date();
    teen.setUTCFullYear(teen.getUTCFullYear() - 16);
    await page.getByLabel('Date of birth').fill(teen.toISOString().slice(0, 10));
    await page.getByLabel('Where do you usually walk?').fill('Thamel');
    await page.getByRole('option', { name: /^Thamel/ }).click();
    await expect(page.getByText(/Others will see: .*Thamel/)).toBeVisible();
    await page.getByRole('button', { name: 'Steady walk' }).click();
    await page.getByRole('button', { name: 'Early morning' }).click();
    const join = page.getByRole('button', { name: 'Join Walk Together' });
    await expect(join).toBeDisabled();
    await page.getByLabel(/I am 18 or over/).check();
    await join.click();
    await expect(page.getByText(/adults aged 18 and over/)).toBeVisible();

    await page.getByLabel('Date of birth').fill('1992-03-15');
    await join.click();
    await expect(page.getByText(/Welcome to Walk Together/)).toBeVisible();

    // Sita shows up by first name and a rough distance only.
    const card = page.getByRole('article').filter({ hasText: area }).first();
    await expect(card).toContainText('E2E');
    await expect(card).toContainText(/Under 2 km|About \d+ km/);
    await card.getByRole('button', { name: /Invite to walk/ }).click();
    await card.getByLabel('Add a note (optional)').fill('Sunrise walk on Saturday?');
    await card.getByRole('button', { name: 'Send invite' }).click();
    await expect(card.getByText(/Invite sent/).first()).toBeVisible();

    // No chat until Sita says yes.
    await page.getByRole('button', { name: /^Invites/ }).click();
    await expect(page.getByText('Invites you sent (1)')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open chat' })).toHaveCount(0);

    const inbox = (await (await sita.session.get('/walk/invites')).json()) as {
      data: { incoming: { id: string; message: string }[] };
    };
    const invite = inbox.data.incoming.find((i) => i.message === 'Sunrise walk on Saturday?');
    expect(invite).toBeTruthy();
    expect(
      (await sita.session.post(`/walk/invites/${invite!.id}`, { action: 'accept' })).status(),
    ).toBe(200);

    await page.reload();
    await expect(page.getByText('Connected (1)')).toBeVisible();
    await page.getByRole('link', { name: 'Open chat' }).click();
    await expect(page).toHaveURL(/\/messages\//);
    await expect(page.getByText('Sunrise walk on Saturday?', { exact: true })).toBeVisible();
  } finally {
    await setSectorActive('walk', false);
  }
});

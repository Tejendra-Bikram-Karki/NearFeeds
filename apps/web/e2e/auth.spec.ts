import { expect, test } from '@playwright/test';
import {
  apiSignUp,
  emailedCode,
  grantPlatformRole,
  totp,
  uniqueEmail,
  userIdFor,
  logOut,
  mainNav,
} from './support/helpers';

test('AT-01: a new user signs up with email, confirms the code and reaches their account', async ({
  page,
}) => {
  const email = uniqueEmail('at01');
  const password = 'my long e2e password';

  await page.goto('/');
  await page.getByRole('link', { name: 'Sign up' }).click();
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();

  await page.getByLabel('Full name').fill('Sita Gurung');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Use at least 10 characters.')).toBeVisible();

  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
  await page.getByLabel('Verification code').fill(await emailedCode(email));
  await page.getByRole('button', { name: 'Confirm' }).click();

  await expect(page.getByText('Your account is confirmed.')).toBeVisible();
  await expect(page.getByLabel('Email or mobile number')).toHaveValue(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page.getByRole('heading', { name: 'Namaste, Sita' })).toBeVisible();
  await (await mainNav(page)).getByRole('link', { name: 'Account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('link', { name: 'Open security settings' }).click();
  await expect(page.getByRole('heading', { name: 'Account security' })).toBeVisible();
  await expect(page.getByRole('main').getByText('Sita Gurung')).toBeVisible();
  await expect(page.getByText('This device')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Signed in' })).toBeVisible();
});

test('signed-out visitors are sent to log in, then back', async ({ page }) => {
  const { email, password, session } = await apiSignUp('redirect');
  await session.dispose();
  await page.goto('/account/security');
  await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Fsecurity/);
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/account\/security$/);
});

test('signed-in members skip log in and sign up, and links lead to the right place', async ({
  page,
}) => {
  const { email, password, session } = await apiSignUp('signedin');
  await session.dispose();
  await page.goto('/');
  // Hidden on small phones, so read the link itself rather than by role. Payments are
  // off by default, so visitors go to organizations rather than a pricing page.
  await expect(page.locator('header a', { hasText: 'For organizations' })).toHaveAttribute(
    'href',
    '/employer',
  );
  await page.goto('/login?next=%2Ffeed');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/feed$/);

  await page.goto('/register');
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/login?next=%2F%2Fevil.example');
  await expect(page).toHaveURL(/localhost:\d+\/dashboard$/);

  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Go to your dashboard' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open the feed|Nearby feed/ })).toHaveAttribute(
    'href',
    '/feed',
  );
});

test('AT-17: disabling an account signs the user out at once and blocks login', async ({
  page,
}) => {
  // The user is signed in on the web.
  const { email, password, session: userApi } = await apiSignUp('at17-user');
  await userApi.dispose();
  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();

  // A platform admin with two-factor sign-in disables the account.
  const admin = await apiSignUp('at17-admin');
  await grantPlatformRole(admin.email, 'platform_admin');
  const setup = await admin.session.post('/me/mfa/totp');
  const { secret } = ((await setup.json()) as { data: { secret: string } }).data;
  expect((await admin.session.post('/me/mfa/totp/confirm', { code: totp(secret) })).status()).toBe(
    200,
  );
  const disabled = await admin.session.post(`/admin/users/${await userIdFor(email)}/disable`, {
    reason: 'E2E: policy violation',
  });
  expect(disabled.status()).toBe(200);
  await admin.session.dispose();

  // The user's next page load finds the session gone.
  await page.reload();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('This account has been disabled.')).toBeVisible();
});

test('two-factor sign-in can be turned on from account security and is asked at login', async ({
  page,
}) => {
  const { email, password, session } = await apiSignUp('mfa');
  await session.dispose();
  await page.goto('/login');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
  await page.goto('/account/security');

  await page.getByRole('button', { name: 'Turn on two-factor sign-in' }).click();
  await expect(page.getByAltText('QR code to scan with your authenticator app')).toBeVisible();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('6-digit code from the app').fill(totp(secret));
  await page.getByRole('button', { name: 'Confirm and turn on' }).click();
  await expect(
    page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem'),
  ).toHaveCount(10);
  await page.getByRole('button', { name: 'I have saved them' }).click();

  await logOut(page);
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Two-factor sign-in' })).toBeVisible();
  await page.getByLabel('Authentication code').fill(totp(secret, 1));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
});

test('an unconfirmed member who comes back is sent a code and ends up where they were going', async ({
  page,
}) => {
  const email = uniqueEmail('comeback');
  const password = 'my long e2e password';
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/register');
  await expect(page.getByLabel('Phone country')).toContainText('+977 Nepal');
  await page.getByLabel('Full name').fill('Maya Lama');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Send a new code in \d+ s$/ })).toBeDisabled();
  expect(errors).toEqual([]);

  // Signing up again points to the ways in.
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Maya Lama');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('An account already uses this email')).toBeVisible();
  await page.getByRole('link', { name: 'Log in instead' }).click();
  await expect(page.getByLabel('Email or mobile number')).toHaveValue(email);

  await page.goto('/login?next=%2Fnotifications');
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('link', { name: 'Enter the code' }).click();
  const code = await emailedCode(email);
  await page.getByLabel('Verification code').fill(`${code.slice(0, 3)} ${code.slice(3)}`);
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Your account is confirmed.')).toBeVisible();
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/notifications$/);
});

test('a forgotten password can be reset from the log in page', async ({ page }) => {
  const { email, session } = await apiSignUp('forgot');
  await session.dispose();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  // The log in page has a field with the same label, so wait for the next page.
  await expect(page).toHaveURL(/\/forgot-password/);
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByRole('button', { name: 'Send reset code' }).click();
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await expect(page.getByLabel('Email or mobile number')).toHaveValue(email);
  await expect
    .poll(async () => {
      await page.getByLabel('Reset code').fill(await emailedCode(email));
      await page.getByLabel('New password').fill('a brand new e2e password');
      await page.getByRole('button', { name: 'Change password' }).click();
      return page
        .getByText('Your password has been changed.')
        .waitFor({ timeout: 2000 })
        .then(() => true)
        .catch(() => false);
    })
    .toBe(true);
  await page.getByLabel('Password').fill('a brand new e2e password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: /^Namaste/ })).toBeVisible();
});

test.describe('a phone in Nepal set to US English', () => {
  test.use({ locale: 'en-US', timezoneId: 'Asia/Kathmandu' });

  test('signs up with a local mobile number', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByLabel('Phone country')).toHaveValue('NP');
    await page.getByLabel('Full name').fill('Hari Shrestha');
    await page.getByLabel('Email').fill(uniqueEmail('nepal'));
    const local = `984${String(Date.now()).slice(-7)}`;
    await page.getByLabel('Mobile number').fill(local);
    await page.getByLabel('Password').fill('my long e2e password');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
  });
});

test('logging in after following a members-only link opens it, not an empty card', async ({
  page,
}) => {
  const { email, password, session } = await apiSignUp('stale-link');
  await session.dispose();
  await page.goto('/');
  // The home page fetches this link ahead while the visitor is still signed out.
  await page.waitForLoadState('networkidle');
  await page.locator('a[href="/employer"]:visible').first().click();
  await expect(page).toHaveURL(/\/login\?next=%2Femployer$/);
  await page.getByLabel('Email or mobile number').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/employer$/);
  await expect(page.getByRole('main')).toContainText(/organization/i);
});

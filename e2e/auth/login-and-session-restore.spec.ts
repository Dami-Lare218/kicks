import { expect, test } from '@playwright/test';

import { accountMenuTrigger, getStoredToken, logInLink, signUpViaApi } from './auth-helpers.ts';

test.describe('QA-2: A signed-up user logs in with the correct email (any letter case) and password, then reloads; a wrong password is rejected', () => {
  test('logs in with the email in a different letter case and stays signed in after a reload', async ({
    page,
    request,
  }) => {
    // Signup, login and a full reload each wait on bcrypt and a cold Vite page load.
    test.setTimeout(60_000);
    const { email, password } = await signUpViaApi(request);

    await page.goto('/login');
    await page.getByLabel('Email').fill(email.toUpperCase());
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in' }).click();

    await expect(accountMenuTrigger(page)).toBeVisible();
    expect(await getStoredToken(page)).not.toBeNull();

    await page.reload();
    await expect(accountMenuTrigger(page)).toBeVisible();
    await expect(logInLink(page)).toHaveCount(0);
  });

  test('a wrong password shows "Invalid email or password" and stores no token', async ({
    page,
    request,
  }) => {
    const { email } = await signUpViaApi(request);

    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('wrong-password-1');
    await page.getByRole('button', { name: 'Log in' }).click();

    await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
    expect(await getStoredToken(page)).toBeNull();
  });
});

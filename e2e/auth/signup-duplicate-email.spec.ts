import { expect, test } from '@playwright/test';

import { countUsersByEmail, signUpViaApi } from './auth-helpers.ts';

test.describe('QA-4: Signup with an email that already exists', () => {
  test('gets 409, shown inline under the email field, and no second user is created', async ({
    page,
    request,
  }) => {
    const { email } = await signUpViaApi(request);

    await page.goto('/signup');
    await page.getByLabel('Name').fill('Second Person');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('another-pass-1');

    const signupResponse = page.waitForResponse(
      (response) => response.url().endsWith('/api/users') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Create account' }).click();
    expect((await signupResponse).status()).toBe(409);

    await expect(page.locator('#email-error')).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');

    expect(await countUsersByEmail(email)).toBe(1);
  });
});

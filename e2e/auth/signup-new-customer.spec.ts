import { expect, test } from '@playwright/test';

import {
  accountMenuTrigger,
  getStoredToken,
  header,
  uniqueEmail,
  type PublicUser,
} from './auth-helpers.ts';

test.describe('QA-1: A new visitor signs up with name "Ada Obi", a fresh email and an 8+ character password', () => {
  test('gets 201, lands on /, sees "Ada Obi" in the header with email and Log out in the menu, and is a customer', async ({
    page,
    request,
  }) => {
    const email = uniqueEmail();

    await page.goto('/signup');
    await page.getByLabel('Name').fill('Ada Obi');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('kicks-pass-123');

    const signupResponse = page.waitForResponse(
      (response) => response.url().endsWith('/api/users') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Create account' }).click();
    expect((await signupResponse).status()).toBe(201);

    await expect(page).toHaveURL(/\/$/);
    await expect(header(page)).toContainText('Ada Obi');

    await accountMenuTrigger(page).click();
    const menu = page.getByRole('menu');
    await expect(menu).toContainText(email);
    await expect(menu.getByRole('menuitem', { name: 'Log out' })).toBeVisible();

    const token = await getStoredToken(page);
    expect(token).not.toBeNull();
    const meResponse = await request.get('/api/users/me', {
      headers: { Authorization: `Bearer ${token ?? ''}` },
    });
    expect(meResponse.status()).toBe(200);
    const me = (await meResponse.json()) as { data: { user: PublicUser } };
    expect(me.data.user.role).toBe('customer');
  });
});

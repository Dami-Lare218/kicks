import { expect, test } from '@playwright/test';

import {
  accountMenuTrigger,
  getStoredToken,
  logInLink,
  openWithToken,
  signUpViaApi,
} from './auth-helpers.ts';

test.describe('QA-6: A signed-in user opens the menu with the keyboard (Enter, arrows, Esc) on a 375px screen and chooses Log out', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('the token is removed, the header shows Log in, and a reload keeps them signed out', async ({
    page,
    request,
  }) => {
    const { token } = await signUpViaApi(request, { name: 'Ada Obi' });
    await openWithToken(page, token);

    const trigger = accountMenuTrigger(page);
    await expect(trigger).toBeVisible();
    await trigger.focus();

    // Enter opens the menu; Esc closes it again and returns focus to the trigger.
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();

    // Enter reopens it; the arrow keys move to Log out; Enter chooses it.
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
    const logOut = menu.getByRole('menuitem', { name: 'Log out' });
    await page.keyboard.press('ArrowDown');
    await expect(logOut).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(logInLink(page)).toBeVisible();
    expect(await getStoredToken(page)).toBeNull();

    await page.reload();
    await expect(logInLink(page)).toBeVisible();
    await expect(accountMenuTrigger(page)).toHaveCount(0);
  });
});

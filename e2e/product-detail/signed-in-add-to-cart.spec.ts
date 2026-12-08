import { expect, test, type Request } from '@playwright/test';

import { openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import {
  addToCartButton,
  expectProductLoaded,
  pickSize,
  sizeRadio,
  sizeTile,
} from './product-detail-helpers.ts';

test.describe('QA-4: A signed-in customer picks a size and sees "Cart is coming soon", with no cart request and no sold-out selection', () => {
  test('size 41 → "Cart is coming soon", no cart or write request, and sold-out sizes cannot be selected by mouse or keyboard', async ({
    page,
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    await openWithToken(page, token);
    await expect(page.getByRole('button', { name: /account menu for/i })).toBeVisible();

    const apiRequests: Request[] = [];
    page.on('request', (sent) => {
      if (new URL(sent.url()).pathname.startsWith('/api/')) {
        apiRequests.push(sent);
      }
    });

    await page.goto('/products/stride-runner-2');
    await expectProductLoaded(page, 'Stride Runner 2');

    // Mouse: clicking a sold-out tile (42) selects nothing.
    await sizeTile(page, 42).click({ force: true });
    await expect(sizeRadio(page, 42)).not.toBeChecked();

    await pickSize(page, 41);

    // Keyboard: from 41, ArrowRight skips the sold-out 42 and selects 43; ArrowLeft goes back to 41.
    await sizeRadio(page, 41).focus();
    await page.keyboard.press('ArrowRight');
    await expect(sizeRadio(page, 43)).toBeChecked();
    await expect(sizeRadio(page, 42)).not.toBeChecked();
    await page.keyboard.press('ArrowLeft');
    await expect(sizeRadio(page, 41)).toBeChecked();
    await expect(sizeRadio(page, 42)).not.toBeChecked();

    const requestsBeforeAdd = apiRequests.length;
    await addToCartButton(page).click();

    const notice = page.getByRole('status').filter({ hasText: 'Cart is coming soon.' });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('EU 41');
    await expect(page).toHaveURL('/products/stride-runner-2');

    // Nothing was sent to a cart, and pressing Add to cart sent no API request at all.
    expect(
      apiRequests.filter((sent) => new URL(sent.url()).pathname.startsWith('/api/cart')),
    ).toEqual([]);
    expect(apiRequests.filter((sent) => sent.method() !== 'GET')).toEqual([]);
    expect(apiRequests.length).toBe(requestsBeforeAdd);
  });
});

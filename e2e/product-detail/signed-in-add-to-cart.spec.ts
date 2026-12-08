import { expect, test, type Request } from '@playwright/test';

import { openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import { cartButton, getCartViaApi } from '../cart/cart-helpers.ts';
import {
  addToCartButton,
  expectProductLoaded,
  pickSize,
  sizeRadio,
  sizeTile,
} from './product-detail-helpers.ts';

test.describe('QA-4: A signed-in customer picks a size and adds it to the cart, and sold-out sizes cannot be selected', () => {
  test('size 41 → one cart request, "Added EU 41 to your cart." and a saved line; sold-out sizes cannot be selected by mouse or keyboard', async ({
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
    await expect(cartButton(page)).toHaveAccessibleName('Cart, empty');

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

    // Choosing sizes sent nothing to the cart.
    expect(apiRequests.filter((sent) => sent.method() !== 'GET')).toEqual([]);

    const addRequest = page.waitForRequest(
      (sent) => new URL(sent.url()).pathname === '/api/cart/items' && sent.method() === 'POST',
    );
    await addToCartButton(page).click();
    const sent = await addRequest;

    const notice = page.getByRole('status').filter({ hasText: 'Added EU 41 to your cart.' });
    await expect(notice).toBeVisible();
    await expect(page.getByText('Cart is coming soon.')).toHaveCount(0);
    await expect(page).toHaveURL('/products/stride-runner-2');
    await expect(cartButton(page)).toHaveAccessibleName('Cart, 1 item');

    // Exactly one write: the add, for size 41 and quantity 1, with no user ID from the client.
    const writes = apiRequests.filter((request_) => request_.method() !== 'GET');
    expect(writes).toHaveLength(1);
    expect(sent.postDataJSON()).toEqual({
      productId: expect.any(String) as unknown as string,
      size: 41,
      quantity: 1,
    });

    // The line is saved on the server.
    const cart = await getCartViaApi(request, token);
    expect(cart.items.map(({ size, quantity, status }) => ({ size, quantity, status }))).toEqual([
      { size: 41, quantity: 1, status: 'available' },
    ]);
  });
});

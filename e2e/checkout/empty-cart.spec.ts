import { expect, test } from '@playwright/test';

import { openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import {
  addViaApi,
  deleteCartItem,
  deleteTempProduct,
  failureOf,
  insertTempProduct,
} from '../cart/cart-helpers.ts';
import { countOrdersFor, postOrder } from './checkout-helpers.ts';

test.describe('QA-3: Empty cart', () => {
  test('placing an order with an empty cart returns 409 and creates nothing', async ({
    request,
  }) => {
    // A customer who never had a cart.
    const newcomer = await signUpViaApi(request);
    const none = await postOrder(request, newcomer.token, 'cod');
    expect(none.status()).toBe(409);
    expect((await failureOf(none)).error).toBe('Your cart is empty.');
    expect(await countOrdersFor(newcomer.user.id)).toBe(0);

    // A customer whose cart was emptied.
    const shoe = await insertTempProduct([{ size: 40, stock: 2 }]);
    try {
      const emptied = await signUpViaApi(request);
      await addViaApi(request, emptied.token, shoe.id, 40, 1);
      expect((await deleteCartItem(request, emptied.token, shoe.id, 40)).status()).toBe(200);

      const response = await postOrder(request, emptied.token, 'flutterwave');
      expect(response.status()).toBe(409);
      expect((await failureOf(response)).error).toBe('Your cart is empty.');
      expect(await countOrdersFor(emptied.user.id)).toBe(0);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('/checkout with an empty cart shows the empty state with a link to shop', async ({
    page,
    request,
  }) => {
    const customer = await signUpViaApi(request);
    await openWithToken(page, customer.token);
    await page.goto('/checkout');

    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
    const shop = main.getByRole('link', { name: 'Shop shoes' });
    await expect(shop).toHaveAttribute('href', '/products');
    await expect(page.getByRole('button', { name: /Place order|Continue to payment/ })).toHaveCount(
      0,
    );
  });
});

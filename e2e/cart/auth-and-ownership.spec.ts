import { expect, test } from '@playwright/test';

import {
  expiredTokenFor,
  header,
  logInLink,
  signUpViaApi,
  tamperedToken,
} from '../auth/auth-helpers.ts';
import {
  addViaApi,
  authHeader,
  cartButton,
  deleteCartItem,
  failureOf,
  getCartViaApi,
  patchCartItem,
  postCartItem,
  productIdFor,
} from './cart-helpers.ts';

test.describe('QA-4: Signed out there is no cart icon and the cart API returns 401; customer B never sees or changes customer A’s cart', () => {
  test('no icon when signed out, 401 without a valid token, and carts are scoped to their owner', async ({
    page,
    request,
  }) => {
    await page.goto('/');
    await expect(logInLink(page)).toBeVisible();
    await expect(cartButton(page)).toHaveCount(0);
    await expect(header(page).getByRole('button', { name: /cart/i })).toHaveCount(0);

    const customerA = await signUpViaApi(request, { name: 'Customer A' });
    const customerB = await signUpViaApi(request, { name: 'Customer B' });
    const productId = await productIdFor(request, 'ikoyi-low');

    // Without a token, and with a tampered or expired one, every cart route is 401.
    const noToken = await request.get('/api/cart');
    expect(noToken.status()).toBe(401);
    expect(await failureOf(noToken)).toEqual({
      success: false,
      error: 'Please log in to continue',
    });
    for (const token of [tamperedToken(customerA.token), expiredTokenFor(customerA.user.id)]) {
      expect((await request.get('/api/cart', { headers: authHeader(token) })).status()).toBe(401);
    }
    expect(
      (await request.post('/api/cart/items', { data: { productId, size: 40 } })).status(),
    ).toBe(401);
    expect((await request.delete(`/api/cart/items/${productId}/40`)).status()).toBe(401);

    await addViaApi(request, customerA.token, productId, 40, 2);

    // B's cart is empty: A's items are never visible to B.
    expect((await getCartViaApi(request, customerB.token)).items).toEqual([]);

    // B cannot change or remove A's line, even naming the same product and size.
    const deleteAsB = await deleteCartItem(request, customerB.token, productId, 40);
    expect(deleteAsB.status()).toBe(404);
    expect((await failureOf(deleteAsB)).error).toBe('Item not in your cart');
    expect((await patchCartItem(request, customerB.token, productId, 40, 5)).status()).toBe(404);

    // A user ID in the body is ignored: the line goes into B's own cart.
    const sneaky = await postCartItem(request, customerB.token, {
      productId,
      size: 41,
      user: customerA.user.id,
      userId: customerA.user.id,
    });
    expect(sneaky.status()).toBe(200);

    const cartA = await getCartViaApi(request, customerA.token);
    expect(cartA.items.map(({ size, quantity }) => ({ size, quantity }))).toEqual([
      { size: 40, quantity: 2 },
    ]);
    const cartB = await getCartViaApi(request, customerB.token);
    expect(cartB.items.map(({ size, quantity }) => ({ size, quantity }))).toEqual([
      { size: 41, quantity: 1 },
    ]);
  });
});

import { expect, test } from '@playwright/test';

import { openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import {
  addViaApi,
  cartDrawer,
  cartLine,
  cartLines,
  deleteCartItem,
  failureOf,
  getCartViaApi,
  increaseButton,
  openCart,
  postCartItem,
  productIdFor,
  quantityOf,
} from './cart-helpers.ts';

test.describe('QA-8 (requested): Concurrent cart changes never lose an update', () => {
  test('parallel adds of the same line either both apply or the loser is told to try again', async ({
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    const productId = await productIdFor(request, 'ikoyi-low');
    await addViaApi(request, token, productId, 41, 1);

    const responses = await Promise.all(
      Array.from({ length: 4 }, () => postCartItem(request, token, { productId, size: 41 })),
    );
    const succeeded = responses.filter((response) => response.status() === 200).length;
    for (const response of responses.filter((sent) => sent.status() !== 200)) {
      expect(response.status()).toBe(409);
      expect((await failureOf(response)).error).toBe('Your cart changed. Please try again.');
    }

    // Every accepted add is counted exactly once: nothing was overwritten.
    const cart = await getCartViaApi(request, token);
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]?.quantity).toBe(1 + succeeded);
  });

  test('parallel first adds of the same new line never create a duplicate line', async ({
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    const productId = await productIdFor(request, 'ikoyi-low');
    await addViaApi(request, token, productId, 39, 1);

    const responses = await Promise.all(
      Array.from({ length: 3 }, () => postCartItem(request, token, { productId, size: 44 })),
    );
    for (const response of responses) {
      expect([200, 409]).toContain(response.status());
    }

    const cart = await getCartViaApi(request, token);
    const lines44 = cart.items.filter((item) => item.size === 44);
    expect(lines44).toHaveLength(1);
    const succeeded = responses.filter((response) => response.status() === 200).length;
    expect(lines44[0]?.quantity).toBe(succeeded);
  });

  test('parallel first adds for a brand-new customer with no cart create one line and lose nothing', async ({
    request,
  }) => {
    // A new customer: no cart exists until one of these requests creates it.
    const { token } = await signUpViaApi(request);
    const productId = await productIdFor(request, 'ikoyi-low');
    expect((await getCartViaApi(request, token)).items).toEqual([]);

    const responses = await Promise.all(
      Array.from({ length: 4 }, () => postCartItem(request, token, { productId, size: 42 })),
    );

    // Never a 500: each request either succeeded or was told to try again.
    const statuses = responses.map((response) => response.status());
    for (const status of statuses) {
      expect([200, 409]).toContain(status);
    }
    for (const response of responses.filter((sent) => sent.status() === 409)) {
      expect((await failureOf(response)).error).toBe('Your cart changed. Please try again.');
    }
    const succeeded = statuses.filter((status) => status === 200).length;
    expect(succeeded).toBeGreaterThanOrEqual(1);

    // Exactly one line, holding one pair for every accepted add.
    const cart = await getCartViaApi(request, token);
    const lines42 = cart.items.filter((item) => item.productId === productId && item.size === 42);
    expect(cart.items).toHaveLength(1);
    expect(lines42).toHaveLength(1);
    expect(lines42[0]?.quantity).toBe(succeeded);
  });

  test('a drawer that is out of date is refreshed from the server when its change is refused', async ({
    page,
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    const productId = await productIdFor(request, 'ikoyi-low');
    await addViaApi(request, token, productId, 40, 1);
    await addViaApi(request, token, productId, 43, 1);

    await openWithToken(page, token);
    await openCart(page);
    const line = cartLine(page, 'Ikoyi Low', 40);
    await expect(quantityOf(line)).toHaveText('1');

    // Another tab removes EU 40 while this drawer still shows it.
    expect((await deleteCartItem(request, token, productId, 40)).status()).toBe(200);

    await increaseButton(line).click();
    await expect(cartLines(page)).toHaveCount(1);
    await expect(cartDrawer(page)).not.toContainText('EU 40');
    await expect(cartLine(page, 'Ikoyi Low', 43)).toBeVisible();
    expect((await getCartViaApi(request, token)).items.map((item) => item.size)).toEqual([43]);
  });
});

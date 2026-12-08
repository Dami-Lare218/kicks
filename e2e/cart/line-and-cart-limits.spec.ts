import { expect, test } from '@playwright/test';

import { openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import {
  addViaApi,
  cartLine,
  deleteTempProduct,
  failureOf,
  getCartViaApi,
  increaseButton,
  insertTempProduct,
  openCart,
  patchCartItem,
  postCartItem,
  productIdFor,
  quantityOf,
} from './cart-helpers.ts';

/** Every in-stock size of the catalogue fixtures, as product and size pairs. */
const IN_STOCK_SIZES: { slug: string; sizes: number[] }[] = [
  { slug: 'ikoyi-low', sizes: [39, 40, 41, 42, 43, 44, 45] },
  { slug: 'tempo-racer', sizes: [39, 40, 41, 42, 43, 44, 45] },
  { slug: 'court-classic', sizes: [39, 40, 41, 42, 43, 44] },
  // Stride Runner 2 has 39, 42 and 45 sold out.
  { slug: 'stride-runner-2', sizes: [40, 41, 43, 44] },
];

test.describe('QA-7 (requested): A line holds at most 10 pairs and a cart at most 20 lines', () => {
  test('a well-stocked size stops at 10 in the drawer and the API refuses an 11th pair', async ({
    page,
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    const plenty = await insertTempProduct([{ size: 42, stock: 25 }]);
    try {
      await addViaApi(request, token, plenty.id, 42, 9);

      await openWithToken(page, token);
      await openCart(page);
      const line = cartLine(page, plenty.name, 42);
      await expect(quantityOf(line)).toHaveText('9');
      await increaseButton(line).click();
      await expect(quantityOf(line)).toHaveText('10');
      await expect(increaseButton(line)).toBeDisabled();
      await expect(line).toContainText('You can have up to 10 pairs of one size.');

      const post = await postCartItem(request, token, { productId: plenty.id, size: 42 });
      expect(post.status()).toBe(409);
      expect((await failureOf(post)).error).toBe('You can have up to 10 pairs of one size.');

      const patch = await patchCartItem(request, token, plenty.id, 42, 11);
      expect(patch.status()).toBe(400);
      expect((await failureOf(patch)).fieldErrors?.quantity).toEqual([
        'You can have up to 10 pairs of one size',
      ]);

      expect((await getCartViaApi(request, token)).items.map((item) => item.quantity)).toEqual([
        10,
      ]);
    } finally {
      await deleteTempProduct(plenty);
    }
  });

  test('20 different lines are accepted and a 21st is refused, while existing lines can still grow', async ({
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    const pairs: { productId: string; size: number }[] = [];
    for (const { slug, sizes } of IN_STOCK_SIZES) {
      const productId = await productIdFor(request, slug);
      for (const size of sizes) {
        pairs.push({ productId, size });
      }
    }
    expect(pairs.length).toBeGreaterThanOrEqual(21);

    for (const { productId, size } of pairs.slice(0, 20)) {
      await addViaApi(request, token, productId, size, 1);
    }
    expect((await getCartViaApi(request, token)).items).toHaveLength(20);

    const extra = pairs[20];
    if (!extra) {
      throw new Error('Not enough in-stock fixture sizes');
    }
    const before = await getCartViaApi(request, token);
    const refused = await postCartItem(request, token, { ...extra, quantity: 1 });
    expect(refused.status()).toBe(409);
    expect((await failureOf(refused)).error).toBe('Your cart can hold up to 20 different items.');
    // The refused line changed nothing.
    expect(await getCartViaApi(request, token)).toEqual(before);

    const first = pairs[0];
    if (!first) {
      throw new Error('Missing first pair');
    }
    const cart = await addViaApi(request, token, first.productId, first.size, 1);
    expect(cart.items).toHaveLength(20);
    expect(cart.items[0]?.quantity).toBe(2);
  });
});

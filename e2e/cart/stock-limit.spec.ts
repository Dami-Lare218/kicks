import { expect, test } from '@playwright/test';

import { openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import {
  addToCartButton,
  expectProductLoaded,
  pickSize,
} from '../product-detail/product-detail-helpers.ts';
import {
  cartDrawer,
  cartLine,
  failureOf,
  getCartViaApi,
  increaseButton,
  openCart,
  patchCartItem,
  postCartItem,
  productIdFor,
  quantityOf,
} from './cart-helpers.ts';

test.describe('QA-3: Tempo Racer (3 per size) can be stepped up to 3 in EU 40 and no further, with no stock count shown; over-stock and sold-out requests return 409', () => {
  test('"+" is disabled at the stock, the API refuses more with 409 and the cart stays at 3', async ({
    page,
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    const tempoId = await productIdFor(request, 'tempo-racer');
    const strideId = await productIdFor(request, 'stride-runner-2');

    await openWithToken(page, token);
    await page.goto('/products/tempo-racer');
    await expectProductLoaded(page, 'Tempo Racer');
    await pickSize(page, 40);
    await addToCartButton(page).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Added EU 40 to your cart.' }),
    ).toBeVisible();

    await openCart(page);
    const line = cartLine(page, 'Tempo Racer', 40);
    await expect(line).toContainText('Only a few left.');
    await increaseButton(line).click();
    await expect(quantityOf(line)).toHaveText('2');
    await increaseButton(line).click();
    await expect(quantityOf(line)).toHaveText('3');
    await expect(increaseButton(line)).toBeDisabled();
    await expect(line).toContainText("That's all we have in EU 40.");

    // No stock count anywhere: not in the drawer text, not in the API response.
    await expect(cartDrawer(page)).not.toContainText(/\b\d+ (left|in stock)\b/i);
    const cart = await getCartViaApi(request, token);
    expect(JSON.stringify(cart)).not.toMatch(/"stock"|maxQuantity/);
    expect(cart.items[0]).toMatchObject({ quantity: 3, canIncrease: false, status: 'available' });

    // A direct PATCH to 4 is refused.
    const patch = await patchCartItem(request, token, tempoId, 40, 4);
    expect(patch.status()).toBe(409);
    expect((await failureOf(patch)).error).toBe("We don't have any more of EU 40 in stock.");

    // Adding one more is refused.
    const post = await postCartItem(request, token, { productId: tempoId, size: 40 });
    expect(post.status()).toBe(409);
    expect((await failureOf(post)).error).toBe("We don't have any more of EU 40 in stock.");

    expect((await getCartViaApi(request, token)).items.map((item) => item.quantity)).toEqual([3]);

    // A sold-out size cannot be added.
    const soldOut = await postCartItem(request, token, { productId: strideId, size: 42 });
    expect(soldOut.status()).toBe(409);
    expect((await failureOf(soldOut)).error).toBe('EU 42 is sold out.');
    expect((await getCartViaApi(request, token)).items).toHaveLength(1);
  });
});

import { expect, test } from '@playwright/test';

import { openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import {
  addViaApi,
  cartButton,
  cartDrawer,
  cartLine,
  cartLines,
  decreaseButton,
  fixturePrice,
  getCartViaApi,
  increaseButton,
  naira,
  openCart,
  productIdFor,
  quantityOf,
  removeButton,
  subtotalRow,
} from './cart-helpers.ts';

const PRICE = fixturePrice('stride-runner-2');

test.describe('QA-2: In the drawer the customer raises EU 41 to 3, lowers it to 1, then removes both lines and sees the empty cart', () => {
  test('line totals and the subtotal update live; removing everything shows "Your cart is empty" and the badge disappears', async ({
    page,
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    const productId = await productIdFor(request, 'stride-runner-2');
    await addViaApi(request, token, productId, 40, 1);
    await addViaApi(request, token, productId, 41, 1);

    await openWithToken(page, token);
    await expect(cartButton(page)).toHaveAccessibleName('Cart, 2 items');
    await openCart(page);

    const line41 = cartLine(page, 'Stride Runner 2', 41);
    await expect(subtotalRow(page)).toContainText(naira(2 * PRICE));

    await increaseButton(line41).click();
    await expect(quantityOf(line41)).toHaveText('2');
    await increaseButton(line41).click();
    await expect(quantityOf(line41)).toHaveText('3');
    await expect(line41).toContainText(naira(3 * PRICE));
    await expect(subtotalRow(page)).toContainText(naira(4 * PRICE));
    await expect(subtotalRow(page)).toContainText('4 pairs');

    // The open drawer hides the page behind it, so close it to read the header badge.
    await page.keyboard.press('Escape');
    await expect(cartDrawer(page)).toBeHidden();
    await expect(cartButton(page)).toHaveAccessibleName('Cart, 4 items');
    await openCart(page);

    await decreaseButton(line41).click();
    await expect(quantityOf(line41)).toHaveText('2');
    await decreaseButton(line41).click();
    await expect(quantityOf(line41)).toHaveText('1');
    // At 1 pair, "−" is disabled; Remove takes the line away instead.
    await expect(decreaseButton(line41)).toBeDisabled();
    await expect(subtotalRow(page)).toContainText(naira(2 * PRICE));

    await removeButton(line41).click();
    await expect(cartLines(page)).toHaveCount(1);
    await expect(subtotalRow(page)).toContainText(naira(PRICE));

    await removeButton(cartLine(page, 'Stride Runner 2', 40)).click();
    await expect(cartDrawer(page).getByText('Your cart is empty')).toBeVisible();
    const shop = cartDrawer(page).getByRole('link', { name: 'Shop shoes' });
    await expect(shop).toHaveAttribute('href', '/products');
    expect((await getCartViaApi(request, token)).items).toEqual([]);

    // Close the drawer to read the header badge: no count is shown any more.
    await page.keyboard.press('Escape');
    await expect(cartDrawer(page)).toBeHidden();
    await expect(cartButton(page)).toHaveAccessibleName('Cart, empty');
    await expect(cartButton(page)).not.toContainText(/\d/);

    await openCart(page);
    await expect(cartDrawer(page).getByText('Your cart is empty')).toBeVisible();
    await shop.click();
    await expect(page).toHaveURL('/products');
    await expect(cartDrawer(page)).toBeHidden();
  });
});

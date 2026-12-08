import { expect, test, type Route } from '@playwright/test';

import { openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import {
  addViaApi,
  cartButton,
  cartDrawer,
  cartLine,
  cartLines,
  decreaseButton,
  deleteTempProduct,
  fixturePrice,
  getCartViaApi,
  increaseButton,
  insertTempProduct,
  naira,
  openCart,
  productIdFor,
  quantityOf,
  removeButton,
  setTempProductVariants,
  subtotalRow,
} from './cart-helpers.ts';

const IKOYI_PRICE = fixturePrice('ikoyi-low');

function isCartGet(url: URL): boolean {
  return url.pathname === '/api/cart';
}

test.describe('QA-6: Deleted, sold-out and over-stock lines are flagged and left out of the subtotal; loading and error states work; the drawer works by keyboard at 375px', () => {
  test('a deleted product shows "No longer available" with only Remove; sold-out and over-stock lines are flagged too', async ({
    page,
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    const ikoyiId = await productIdFor(request, 'ikoyi-low');
    const deleted = await insertTempProduct([{ size: 40, stock: 5 }]);
    const changing = await insertTempProduct([
      { size: 41, stock: 5 },
      { size: 42, stock: 5 },
    ]);
    try {
      await addViaApi(request, token, ikoyiId, 40, 1);
      await addViaApi(request, token, deleted.id, 40, 2);
      await addViaApi(request, token, changing.id, 41, 1);
      await addViaApi(request, token, changing.id, 42, 3);

      // After adding: one product is deleted, one size sells out, one falls below the quantity held.
      await deleteTempProduct(deleted);
      await setTempProductVariants(changing, [
        { size: 41, stock: 0 },
        { size: 42, stock: 1 },
      ]);

      await openWithToken(page, token);
      await openCart(page);
      await expect(cartLines(page)).toHaveCount(4);

      const gone = cartLines(page).filter({ hasText: 'Unavailable shoe' });
      await expect(gone).toContainText('This shoe is no longer available. Remove it to check out.');
      await expect(gone).toContainText('EU 40');
      await expect(gone.getByRole('group', { name: /^Quantity of / })).toHaveCount(0);
      await expect(removeButton(gone)).toBeEnabled();

      const soldOut = cartLine(page, changing.name, 41);
      await expect(soldOut).toContainText('EU 41 is sold out. Remove it to check out.');
      await expect(soldOut.getByRole('group', { name: /^Quantity of / })).toHaveCount(0);

      const overStock = cartLine(page, changing.name, 42);
      await expect(overStock).toContainText(
        "We don't have that many in EU 42 any more. Lower the quantity.",
      );
      await expect(increaseButton(overStock)).toBeDisabled();

      // Only the Ikoyi Low line counts; the summary explains why checkout is blocked.
      await expect(subtotalRow(page)).toContainText(naira(IKOYI_PRICE));
      await expect(subtotalRow(page)).toContainText('1 pair');
      await expect(cartDrawer(page)).toContainText(
        "Some items can't be bought as they are. Update or remove them to check out.",
      );
      await expect(cartDrawer(page).getByRole('button', { name: 'Checkout' })).toBeDisabled();

      const before = await getCartViaApi(request, token);
      expect(before.subtotal).toBe(IKOYI_PRICE);
      expect(before.hasIssues).toBe(true);

      // Lowering the over-stock line to what is left makes it available again.
      await decreaseButton(overStock).click();
      await expect(quantityOf(overStock)).toHaveText('2');
      // Still more than is left: the line stays flagged and out of the subtotal.
      await expect(overStock).toContainText(
        "We don't have that many in EU 42 any more. Lower the quantity.",
      );
      await expect(overStock.getByRole('alert')).toHaveCount(0);
      await expect(subtotalRow(page)).toContainText(naira(IKOYI_PRICE));
      await decreaseButton(overStock).click();
      await expect(quantityOf(overStock)).toHaveText('1');
      await expect(overStock).not.toContainText('Lower the quantity');
      await expect(subtotalRow(page)).toContainText(naira(IKOYI_PRICE + changing.price));

      // The deleted and sold-out lines can be removed.
      await removeButton(gone).click();
      await removeButton(soldOut).click();
      await expect(cartLines(page)).toHaveCount(2);
      await expect(cartDrawer(page)).not.toContainText("Some items can't be bought");
      expect((await getCartViaApi(request, token)).hasIssues).toBe(false);
    } finally {
      await deleteTempProduct(deleted);
      await deleteTempProduct(changing);
    }
  });

  test('a slow cart load shows the skeleton; a failed load (500) shows the error and "Try again" recovers it', async ({
    page,
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    await addViaApi(request, token, await productIdFor(request, 'ikoyi-low'), 43, 1);

    // Loading: hold the cart request until the skeleton has been seen.
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(isCartGet, async (route: Route) => {
      await released;
      await route.continue();
    });
    await openWithToken(page, token);
    // While the cart is loading, the bag shows no count (read before the drawer covers the page).
    await expect(cartButton(page)).toHaveAccessibleName('Cart');
    await cartButton(page).click();
    await expect(cartDrawer(page)).toBeVisible();
    await expect(
      cartDrawer(page).locator('[aria-hidden="true"] .animate-pulse').first(),
    ).toBeVisible();
    await expect(cartDrawer(page).getByText('Your cart is empty')).toHaveCount(0);
    release();
    await expect(cartLines(page)).toHaveCount(1);
    await page.unroute(isCartGet);

    // Error: the next load fails with a 500.
    await page.route(isCartGet, async (route: Route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, error: 'Something went wrong. Please try again.' }),
      });
    });
    await page.reload();
    await cartButton(page).click();
    const alert = cartDrawer(page).getByRole('alert');
    await expect(alert).toContainText("We couldn't load your cart.");
    await expect(cartDrawer(page).getByText('Your cart is empty')).toHaveCount(0);

    await page.unroute(isCartGet);
    await cartDrawer(page).getByRole('button', { name: 'Try again' }).click();
    await expect(cartLines(page)).toHaveCount(1);
    await expect(cartLine(page, 'Ikoyi Low', 43)).toBeVisible();
  });

  test('at 375px the drawer fills the width without overflow, works by keyboard, and returns focus to the cart button', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    const { token } = await signUpViaApi(request);
    await addViaApi(request, token, await productIdFor(request, 'ikoyi-low'), 40, 1);
    await addViaApi(request, token, await productIdFor(request, 'court-classic'), 44, 1);

    await openWithToken(page, token);
    await expect(cartButton(page)).toHaveAccessibleName('Cart, 2 items');
    await cartButton(page).focus();
    await page.keyboard.press('Enter');
    const drawer = cartDrawer(page);
    await expect(drawer).toBeVisible();

    const box = await drawer.boundingBox();
    // Measured to the nearest pixel: the slide-in transform can leave a sub-pixel width.
    expect(box?.width ?? 0).toBeCloseTo(375, 0);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);

    // Keyboard: "+" on Ikoyi Low with Enter, then Remove Court Classic with Space.
    const ikoyi = cartLine(page, 'Ikoyi Low', 40);
    await increaseButton(ikoyi).focus();
    await expect(increaseButton(ikoyi)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(quantityOf(ikoyi)).toHaveText('2');

    await removeButton(cartLine(page, 'Court Classic', 44)).focus();
    await page.keyboard.press('Space');
    await expect(cartLines(page)).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(cartButton(page)).toBeFocused();
    await expect(cartButton(page)).toHaveAccessibleName('Cart, 2 items');
  });
});

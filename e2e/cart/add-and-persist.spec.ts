import { expect, test, type Page } from '@playwright/test';

import { accountMenuTrigger, openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import {
  addToCartButton,
  expectProductLoaded,
  pickSize,
} from '../product-detail/product-detail-helpers.ts';
import {
  addViaApi,
  cartButton,
  cartDrawer,
  cartLine,
  cartLines,
  fixturePrice,
  getCartViaApi,
  naira,
  openCart,
  productIdFor,
  quantityOf,
  subtotalRow,
} from './cart-helpers.ts';

const PRICE = fixturePrice('stride-runner-2');

/** Logs in through the login form, as a returning customer would. */
async function logInWithForm(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(accountMenuTrigger(page)).toBeVisible();
}

/** The saved cart a customer would see: 2 × EU 40 and 1 × EU 41, ₦255,000. */
async function expectSavedCart(page: Page): Promise<void> {
  await expect(cartButton(page)).toHaveAccessibleName('Cart, 3 items');
  await openCart(page);
  await expect(cartLines(page)).toHaveCount(2);
  await expect(quantityOf(cartLine(page, 'Stride Runner 2', 40))).toHaveText('2');
  await expect(quantityOf(cartLine(page, 'Stride Runner 2', 41))).toHaveText('1');
  await expect(subtotalRow(page)).toContainText('₦255,000');
}

test.describe('QA-1: A signed-in customer adds Stride Runner 2 in EU 40 twice and EU 41 once; the cart shows 2 lines and ₦255,000, and survives reload, logout, login and a new browser session', () => {
  test('adding from the product page merges the same size into one line and keeps a different size separate', async ({
    page,
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    await openWithToken(page, token);
    await expect(cartButton(page)).toHaveAccessibleName('Cart, empty');

    await page.goto('/products/stride-runner-2');
    await expectProductLoaded(page, 'Stride Runner 2');

    await pickSize(page, 40);
    await addToCartButton(page).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Added EU 40 to your cart.' }),
    ).toBeVisible();
    await expect(cartButton(page)).toHaveAccessibleName('Cart, 1 item');

    await addToCartButton(page).click();
    await expect(cartButton(page)).toHaveAccessibleName('Cart, 2 items');

    await pickSize(page, 41);
    await addToCartButton(page).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Added EU 41 to your cart.' }),
    ).toBeVisible();
    await expect(cartButton(page)).toHaveAccessibleName('Cart, 3 items');
    await expect(cartButton(page)).toContainText('3');

    // "View cart" opens the drawer: 2 lines (EU 40 ×2, EU 41 ×1) and ₦255,000.
    await page.getByRole('button', { name: 'View cart' }).click();
    await expect(cartDrawer(page)).toBeVisible();
    await expect(cartLines(page)).toHaveCount(2);
    await expect(quantityOf(cartLine(page, 'Stride Runner 2', 40))).toHaveText('2');
    await expect(quantityOf(cartLine(page, 'Stride Runner 2', 41))).toHaveText('1');
    await expect(cartLine(page, 'Stride Runner 2', 40)).toContainText(naira(2 * PRICE));
    await expect(subtotalRow(page)).toContainText(naira(3 * PRICE));
    expect(naira(3 * PRICE)).toBe('₦255,000');

    // The server agrees: whole kobo, current price, no duplicate lines.
    const apiCart = await getCartViaApi(request, token);
    expect(apiCart.items.map(({ size, quantity }) => ({ size, quantity }))).toEqual([
      { size: 40, quantity: 2 },
      { size: 41, quantity: 1 },
    ]);
    expect(apiCart.subtotal).toBe(25_500_000);
  });

  test('the saved cart survives a reload, logging out and logging back in', async ({
    page,
    request,
  }) => {
    const { token, email, password } = await signUpViaApi(request);
    const productId = await productIdFor(request, 'stride-runner-2');
    await addViaApi(request, token, productId, 40, 2);
    await addViaApi(request, token, productId, 41, 1);

    await openWithToken(page, token);
    await expect(cartButton(page)).toHaveAccessibleName('Cart, 3 items');

    await page.reload();
    await expectSavedCart(page);
    await page.keyboard.press('Escape');
    await expect(cartDrawer(page)).toBeHidden();

    // Log out: the cart icon goes away.
    await accountMenuTrigger(page).click();
    await page.getByRole('menuitem', { name: 'Log out' }).click();
    await expect(cartButton(page)).toHaveCount(0);

    // Log back in through the form: the same cart is there.
    await logInWithForm(page, email, password);
    await expectSavedCart(page);
  });

  test('a separate browser session sees the same saved cart', async ({
    page,
    request,
    browser,
    baseURL,
  }) => {
    const { token, email, password } = await signUpViaApi(request);
    const productId = await productIdFor(request, 'stride-runner-2');
    await addViaApi(request, token, productId, 40, 2);
    await addViaApi(request, token, productId, 41, 1);

    await openWithToken(page, token);
    await expectSavedCart(page);

    // A new browser context has no stored token: logging in there loads the same cart.
    const otherContext = await browser.newContext(baseURL ? { baseURL } : {});
    try {
      const otherPage = await otherContext.newPage();
      await logInWithForm(otherPage, email, password);
      await expectSavedCart(otherPage);
    } finally {
      await otherContext.close();
    }
  });
});

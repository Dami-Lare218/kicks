import { expect, test, type APIRequestContext } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import {
  addViaApi,
  cartLine,
  decreaseButton,
  deleteCartItem,
  deleteTempProduct,
  failureOf,
  getCartViaApi,
  insertTempProduct,
  naira,
  openCart,
  patchCartItem,
  removeButton,
  type TempProduct,
} from '../cart/cart-helpers.ts';
import {
  choosePayment,
  customerWithCart,
  fillAddress,
  holdsOn,
  lineOf,
  mockTransaction,
  orderIdFromUrl,
  placeOrder,
  sendWebhook,
  stockOf,
  storedOrder,
  verifyPayment,
  waitForOrder,
} from './checkout-helpers.ts';

const HELD_MESSAGE = /2 pairs of EU 42 are in a payment in progress/;

test.describe('QA-1: Flutterwave success', () => {
  test('a customer pays on Flutterwave and returns to a paid order; the cart and stock change once', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 5 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 42, quantity: 1 }]);
      await openWithToken(page, customer.token);
      await page.goto('/checkout');
      await fillAddress(page);
      await choosePayment(page, 'flutterwave');
      await page.getByRole('button', { name: 'Continue to payment' }).click();

      // The browser goes to the (mock) hosted checkout, pays, and comes back.
      await page.waitForURL(/localhost:5199\/pay\//);
      await page.getByRole('link', { name: 'Pay now' }).click();
      await page.waitForURL(/\/checkout\/confirmation\/[a-f\d]{24}/);
      const orderId = orderIdFromUrl(page.url());

      await expect(page.getByRole('heading', { name: 'Payment received' })).toBeVisible();
      await expect(page.getByText(naira(shoe.price)).last()).toBeVisible();

      const order = await waitForOrder(orderId, {
        paymentStatus: 'paid',
        status: 'paid',
        stockState: 'committed',
        cartState: 'reconciled',
      });
      expect(order.payment?.transactionId).toBeTruthy();
      expect(lineOf(await getCartViaApi(request, customer.token), shoe, 42)).toBeUndefined();
      expect(await stockOf(shoe, 42)).toBe(4);
      expect(await holdsOn(shoe)).toEqual([]);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  /** Two pairs of EU 42 in a Flutterwave payment, then changes while it is pending. */
  async function heldOrderWithChanges(
    request: APIRequestContext,
    shoe: TempProduct,
    other: TempProduct,
  ): Promise<{ token: string; orderId: string; txRef: string }> {
    const customer = await customerWithCart(request, [{ product: shoe, size: 42, quantity: 2 }]);
    const { order } = await placeOrder(request, customer.token, 'flutterwave');

    const lower = await patchCartItem(request, customer.token, shoe.id, 42, 1);
    expect(lower.status()).toBe(409);
    expect((await failureOf(lower)).error).toMatch(HELD_MESSAGE);
    const remove = await deleteCartItem(request, customer.token, shoe.id, 42);
    expect(remove.status()).toBe(409);
    expect((await failureOf(remove)).error).toMatch(HELD_MESSAGE);
    expect(lineOf(await getCartViaApi(request, customer.token), shoe, 42)?.quantity).toBe(2);

    const raise = await patchCartItem(request, customer.token, shoe.id, 42, 3);
    expect(raise.status()).toBe(200);
    await addViaApi(request, customer.token, other.id, 40, 1);

    return { token: customer.token, orderId: order.id, txRef: order.paymentReference ?? '' };
  }

  test('while the payment is pending, held pairs cannot be lowered or removed; a successful webhook takes out only those pairs', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 5 }]);
    const other = await insertTempProduct([{ size: 40, stock: 5 }]);
    try {
      const { token, orderId, txRef } = await heldOrderWithChanges(request, shoe, other);

      // In the drawer, at 2 pairs (the held pairs) "−" is disabled and Remove is hidden.
      expect((await patchCartItem(request, token, shoe.id, 42, 2)).status()).toBe(200);
      await openWithToken(page, token);
      await openCart(page);
      const line = cartLine(page, shoe.name, 42);
      await expect(line).toContainText('2 pairs are in a payment in progress.');
      await expect(decreaseButton(line)).toBeDisabled();
      await expect(removeButton(line)).toHaveCount(0);
      expect((await patchCartItem(request, token, shoe.id, 42, 3)).status()).toBe(200);

      const transaction = await mockTransaction({ txRef, status: 'successful' });
      const webhook = await sendWebhook(request, transaction.id);
      expect(webhook.status()).toBe(200);

      await waitForOrder(orderId, { paymentStatus: 'paid', cartState: 'reconciled' });
      const cart = await getCartViaApi(request, token);
      expect(lineOf(cart, shoe, 42)).toMatchObject({ quantity: 1, heldQuantity: 0 });
      expect(lineOf(cart, other, 40)).toMatchObject({ quantity: 1, heldQuantity: 0 });
      expect(cart.items.every((item) => item.quantity > 0 && item.heldQuantity === 0)).toBe(true);
    } finally {
      await deleteTempProduct(shoe);
      await deleteTempProduct(other);
    }
  });

  test('when the pending payment is cancelled instead, the cart keeps every pair and the line is free again', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 5 }]);
    const other = await insertTempProduct([{ size: 40, stock: 5 }]);
    try {
      const { token, orderId } = await heldOrderWithChanges(request, shoe, other);

      const cancelled = await verifyPayment(request, token, orderId, {
        redirectStatus: 'cancelled',
      });
      expect(cancelled.status()).toBe(200);
      const order = await waitForOrder(orderId, {
        status: 'cancelled',
        paymentStatus: 'failed',
        stockState: 'released',
      });
      expect(order.payment?.transactionId ?? null).toBeNull();

      const cart = await getCartViaApi(request, token);
      expect(lineOf(cart, shoe, 42)).toMatchObject({ quantity: 3, heldQuantity: 0 });
      expect(lineOf(cart, other, 40)).toMatchObject({ quantity: 1 });
      expect(await stockOf(shoe, 42)).toBe(5);

      expect((await patchCartItem(request, token, shoe.id, 42, 1)).status()).toBe(200);
      expect((await deleteCartItem(request, token, shoe.id, 42)).status()).toBe(200);
      expect(await storedOrder(orderId)).toMatchObject({ cartState: 'none' });
    } finally {
      await deleteTempProduct(shoe);
      await deleteTempProduct(other);
    }
  });
});

import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import {
  deleteTempProduct,
  getCartViaApi,
  insertTempProduct,
  setTempProductVariants,
} from '../cart/cart-helpers.ts';
import {
  choosePayment,
  countOrdersFor,
  countPlacedOrdersFor,
  customerWithCart,
  expirePaymentWindow,
  expireProductHoldOnly,
  fillAddress,
  getOrderViaApi,
  holdsOn,
  insertExpiredHold,
  insertOrder,
  lineOf,
  placeOrder,
  postOrder,
  SEVERAL_SWEEPS_MS,
  stockOf,
  storedOrder,
  SWEEP_TIMEOUT_MS,
  unplacedOrdersFor,
  waitForOrder,
} from './checkout-helpers.ts';

const CART_HAS_ISSUES =
  "Some items in your cart can't be bought as they are. Update your cart and try again.";

/** Every unplaced intent the customer has is cancelled and fully released, and never shown. */
async function expectOnlyReleasedIntents(userId: string): Promise<void> {
  for (const intent of await unplacedOrdersFor(userId)) {
    expect(intent).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'failed',
      stockState: 'released',
      placedAt: null,
    });
  }
}

test.describe('QA-4: Stock', () => {
  test('when the last pair goes between loading checkout and placing the order, cart validation refuses it with 409 and the cart-issues message', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 1 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 42, quantity: 1 }]);
      await openWithToken(page, customer.token);
      await page.goto('/checkout');
      await fillAddress(page);
      await choosePayment(page, 'cod');

      // The last pair is set to 0 after the page loaded.
      await setTempProductVariants(shoe, [{ size: 42, stock: 0 }]);

      const placed = page.waitForResponse(
        (response) =>
          response.url().endsWith('/api/orders') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Place order' }).click();
      const response = await placed;
      expect(response.status()).toBe(409);
      // The size is already sold out when the cart is validated (plan step 4).
      const message = ((await response.json()) as { error: string }).error;
      expect(message).toBe(CART_HAS_ISSUES);
      // No stock count is given.
      expect(message).not.toMatch(/\d/);
      // The 409 refreshes the cart, which now has issues, so the page replaces the
      // form (and its brief error alert) with the cart-issues notice: the final state.
      await expect(page.getByRole('heading', { name: 'Your cart needs a change' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Open your cart' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Place order' })).toBeHidden();

      // Refused before any order was written: not even an intent exists.
      expect(await countOrdersFor(customer.userId)).toBe(0);
      expect(await stockOf(shoe, 42)).toBe(0);
      expect(await holdsOn(shoe)).toEqual([]);
      expect(lineOf(await getCartViaApi(request, customer.token), shoe, 42)?.quantity).toBe(1);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('two customers racing for the last pair: exactly one order succeeds', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 1 }]);
    try {
      const first = await customerWithCart(request, [{ product: shoe, size: 42, quantity: 1 }]);
      const second = await customerWithCart(request, [{ product: shoe, size: 42, quantity: 1 }]);

      const responses = await Promise.all([
        postOrder(request, first.token, 'cod'),
        postOrder(request, second.token, 'cod'),
      ]);

      expect(responses.map((response) => response.status()).sort()).toEqual([201, 409]);
      const refused = responses.find((response) => response.status() === 409);
      const refusal = ((await refused?.json()) as { error: string }).error;
      const lostReservation = `We don't have enough of ${shoe.name} EU 42 left.`;
      // Lost the reservation race (step 6), or saw the size sold out at cart validation (step 4).
      expect([lostReservation, CART_HAS_ISSUES]).toContain(refusal);
      const firstPlaced = await countPlacedOrdersFor(first.userId);
      const secondPlaced = await countPlacedOrdersFor(second.userId);
      expect(firstPlaced + secondPlaced).toBe(1);
      // Which path the loser took depends on timing. Losing the reservation keeps the
      // attempt only as a cancelled, released intent that holds no stock; a refusal at
      // cart validation comes before any order is written, so no intent exists.
      const loser = firstPlaced === 0 ? first : second;
      expect(await unplacedOrdersFor(loser.userId)).toHaveLength(
        refusal === lostReservation ? 1 : 0,
      );
      await expectOnlyReleasedIntents(first.userId);
      await expectOnlyReleasedIntents(second.userId);
      expect(await stockOf(shoe, 42)).toBe(0);
      // The winner's COD order committed its pair; no hold is left for either order.
      expect(await holdsOn(shoe)).toEqual([]);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('an unpaid Flutterwave order past its payment window is released by the sweeper; the cart is unchanged', async ({
    request,
  }) => {
    test.setTimeout(60_000);
    const shoe = await insertTempProduct([{ size: 42, stock: 4 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 42, quantity: 2 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      expect(await stockOf(shoe, 42)).toBe(2);

      // The mock has no transaction for this order: the payment window passes.
      await expirePaymentWindow(order.id);
      await waitForOrder(order.id, {
        status: 'cancelled',
        paymentStatus: 'failed',
        stockState: 'released',
      });

      expect(await stockOf(shoe, 42)).toBe(4);
      expect(await holdsOn(shoe)).toEqual([]);
      expect(lineOf(await getCartViaApi(request, customer.token), shoe, 42)).toMatchObject({
        quantity: 2,
        heldQuantity: 0,
      });
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('an incomplete placement left by a crash is released by the sweeper and never shown to the customer', async ({
    request,
  }) => {
    test.setTimeout(60_000);
    const shoe = await insertTempProduct([{ size: 42, stock: 4 }]);
    try {
      const customer = await signUpViaApi(request);
      const orderId = await insertOrder({
        userId: customer.user.id,
        product: shoe,
        size: 42,
        quantity: 1,
        paymentMethod: 'cod',
        stockState: 'reserving',
        cartState: 'none',
        status: 'pending',
        paymentStatus: 'pending',
        placedAt: null,
        reservationExpiresAt: new Date(Date.now() - 60_000),
      });
      await insertExpiredHold(shoe, orderId, 42, 1);
      expect(await stockOf(shoe, 42)).toBe(3);

      await waitForOrder(orderId, { stockState: 'released', status: 'cancelled' });
      expect(await stockOf(shoe, 42)).toBe(4);
      expect(await holdsOn(shoe)).toEqual([]);
      expect((await getOrderViaApi(request, customer.token, orderId)).status()).toBe(404);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('the product-hold safety net releases a hold whose order is missing, and leaves an order-pass hold alone', async ({
    request,
  }) => {
    test.setTimeout(60_000);
    const orphaned = await insertTempProduct([{ size: 42, stock: 4 }]);
    const awaitingPayment = await insertTempProduct([{ size: 42, stock: 4 }]);
    try {
      // A hold recorded for an order that does not exist.
      const missingOrderId = randomUUID().replace(/-/g, '').slice(0, 24);
      await insertExpiredHold(orphaned, missingOrderId, 42, 1);
      expect(await stockOf(orphaned, 42)).toBe(3);

      // A hold of an order still awaiting payment, whose own window has not passed.
      const customer = await customerWithCart(request, [
        { product: awaitingPayment, size: 42, quantity: 1 },
      ]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      await expireProductHoldOnly(awaitingPayment, order.id);

      await expect.poll(async () => stockOf(orphaned, 42), { timeout: SWEEP_TIMEOUT_MS }).toBe(4);
      expect(await holdsOn(orphaned)).toEqual([]);

      // Several more sweeps run; the order pass owns this hold, so it stays.
      await new Promise((resolve) => {
        setTimeout(resolve, SEVERAL_SWEEPS_MS);
      });
      expect(await stockOf(awaitingPayment, 42)).toBe(3);
      expect(await holdsOn(awaitingPayment)).toEqual([{ order: order.id, size: 42, quantity: 1 }]);
      expect(await storedOrder(order.id)).toMatchObject({
        stockState: 'reserved',
        paymentStatus: 'pending',
      });
    } finally {
      await deleteTempProduct(orphaned);
      await deleteTempProduct(awaitingPayment);
    }
  });
});

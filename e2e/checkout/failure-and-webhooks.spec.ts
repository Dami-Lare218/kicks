import { expect, test } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import {
  addViaApi,
  deleteTempProduct,
  getCartViaApi,
  insertTempProduct,
} from '../cart/cart-helpers.ts';
import {
  choosePayment,
  customerWithCart,
  expirePaymentWindow,
  fillAddress,
  getOrderViaApi,
  holdCartLine,
  holdsOn,
  insertOrder,
  lineOf,
  mockPayment,
  mockTransaction,
  orderIdFromUrl,
  orderViaApi,
  placeOrder,
  sendWebhook,
  stockOf,
  storedOrder,
  verifyPayment,
  waitForOrder,
} from './checkout-helpers.ts';

test.describe('QA-6: Failure, cancellation and webhook security', () => {
  test('cancelling on Flutterwave shows "Payment not completed", restores the stock once and disables the stored link', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 4 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      await openWithToken(page, customer.token);
      await page.goto('/checkout');
      await fillAddress(page);
      await choosePayment(page, 'flutterwave');
      await page.getByRole('button', { name: 'Continue to payment' }).click();

      await page.waitForURL(/localhost:5199\/pay\//);
      await page.getByRole('link', { name: 'Cancel payment' }).click();
      await page.waitForURL(/\/checkout\/confirmation\/[a-f\d]{24}/);
      const orderId = orderIdFromUrl(page.url());

      await expect(page.getByRole('heading', { name: 'Payment not completed' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Check out again' })).toBeVisible();

      const order = await waitForOrder(orderId, {
        paymentStatus: 'failed',
        status: 'cancelled',
        stockState: 'released',
      });
      expect(await stockOf(shoe, 40)).toBe(4);
      expect(await holdsOn(shoe)).toEqual([]);
      expect(lineOf(await getCartViaApi(request, customer.token), shoe, 40)).toMatchObject({
        quantity: 1,
        heldQuantity: 0,
      });

      // Field selection: the release step read the hidden payment.checkoutLink and disabled it.
      const link = order.payment?.checkoutLink ?? '';
      expect(link).not.toBe('');
      const payment = await mockPayment(order.payment?.txRef ?? '');
      expect(payment).toMatchObject({ link, disabled: true });
      // The order API never returns the link.
      const view = await getOrderViaApi(request, customer.token, orderId);
      expect(await view.text()).not.toContain(link);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('a verified failed transaction cancels the order and restores the stock once', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 4 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 2 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      const transaction = await mockTransaction({
        txRef: order.paymentReference ?? '',
        status: 'failed',
      });

      expect((await sendWebhook(request, transaction.id)).status()).toBe(200);
      await waitForOrder(order.id, {
        paymentStatus: 'failed',
        status: 'cancelled',
        stockState: 'released',
      });
      // A repeated delivery changes nothing.
      expect((await sendWebhook(request, transaction.id)).status()).toBe(200);

      expect(await stockOf(shoe, 40)).toBe(4);
      expect(lineOf(await getCartViaApi(request, customer.token), shoe, 40)?.quantity).toBe(2);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('a webhook with a missing or wrong verif-hash returns 401 and changes nothing', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 4 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      const transaction = await mockTransaction({
        txRef: order.paymentReference ?? '',
        status: 'successful',
      });

      expect((await sendWebhook(request, transaction.id, null)).status()).toBe(401);
      expect((await sendWebhook(request, transaction.id, 'wrong-hash')).status()).toBe(401);

      expect(await storedOrder(order.id)).toMatchObject({
        paymentStatus: 'pending',
        stockState: 'reserved',
        cartState: 'none',
      });
      expect(await stockOf(shoe, 40)).toBe(3);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('a webhook delivered twice and racing the customer return pays the order once; a line added during payment stays', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 4 }]);
    const other = await insertTempProduct([{ size: 44, stock: 4 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 2 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      await addViaApi(request, customer.token, other.id, 44, 1);
      const transaction = await mockTransaction({
        txRef: order.paymentReference ?? '',
        status: 'successful',
      });

      const responses = await Promise.all([
        sendWebhook(request, transaction.id),
        sendWebhook(request, transaction.id),
        verifyPayment(request, customer.token, order.id, {
          transactionId: String(transaction.id),
          redirectStatus: 'successful',
        }),
      ]);
      expect(responses.map((response) => response.status())).toEqual([200, 200, 200]);

      const paid = await waitForOrder(order.id, {
        paymentStatus: 'paid',
        status: 'paid',
        stockState: 'committed',
        cartState: 'reconciled',
      });
      expect(paid.payment?.transactionId).toBe(String(transaction.id));
      expect(await stockOf(shoe, 40)).toBe(2);
      const cart = await getCartViaApi(request, customer.token);
      expect(lineOf(cart, shoe, 40)).toBeUndefined();
      expect(lineOf(cart, other, 44)).toMatchObject({ quantity: 1 });
    } finally {
      await deleteTempProduct(shoe);
      await deleteTempProduct(other);
    }
  });

  test('a late payment after the sweeper cancelled the order is flagged for a refund, takes no stock, and shows the refund message', async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    const shoe = await insertTempProduct([{ size: 40, stock: 4 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      await expirePaymentWindow(order.id);
      await waitForOrder(order.id, { status: 'cancelled', stockState: 'released' });
      expect(await stockOf(shoe, 40)).toBe(4);

      const transaction = await mockTransaction({
        txRef: order.paymentReference ?? '',
        status: 'successful',
      });
      expect((await sendWebhook(request, transaction.id)).status()).toBe(200);
      const flagged = await waitForOrder(order.id, {
        paymentStatus: 'refund_pending',
        status: 'cancelled',
        stockState: 'released',
      });
      expect(flagged.payment?.resolution?.reason).toBe('late-payment');
      expect(await stockOf(shoe, 40)).toBe(4);

      // A duplicate delivery changes nothing.
      expect((await sendWebhook(request, transaction.id)).status()).toBe(200);
      const after = await storedOrder(order.id);
      expect(after?.payment?.transactionId).toBe(String(transaction.id));
      expect(after?.payment?.resolution?.flaggedAt).toEqual(flagged.payment?.resolution?.flaggedAt);
      expect(await stockOf(shoe, 40)).toBe(4);

      await openWithToken(page, customer.token);
      await page.goto(`/checkout/confirmation/${order.id}`);
      await expect(page.getByRole('heading', { name: 'This order was cancelled' })).toBeVisible();
      await expect(
        page.getByText('We received your payment after this order was cancelled'),
      ).toBeVisible();
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('after a simulated crash after commit, reading the cart removes only the ordered pairs; checking out again does not re-order them', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 43, stock: 5 }]);
    const other = await insertTempProduct([{ size: 44, stock: 5 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 43, quantity: 2 }]);
      const orderId = await insertOrder({
        userId: customer.userId,
        product: shoe,
        size: 43,
        quantity: 2,
        paymentMethod: 'cod',
        stockState: 'committed',
        cartState: 'pending',
        status: 'pending',
        paymentStatus: 'pending',
        placedAt: new Date(),
        reservationExpiresAt: new Date(),
      });
      await holdCartLine(customer.userId, shoe, 43, orderId, 2);
      // The customer added a new line since.
      await addViaApi(request, customer.token, other.id, 44, 1);

      const cart = await getCartViaApi(request, customer.token);
      expect(lineOf(cart, shoe, 43)).toBeUndefined();
      expect(lineOf(cart, other, 44)).toMatchObject({ quantity: 1, heldQuantity: 0 });
      expect(await storedOrder(orderId)).toMatchObject({ cartState: 'reconciled' });

      const { order } = await placeOrder(request, customer.token, 'cod');
      expect(order.items).toEqual([expect.objectContaining({ productId: other.id, size: 44 })]);
      expect((await orderViaApi(request, customer.token, order.id)).items).toHaveLength(1);
    } finally {
      await deleteTempProduct(shoe);
      await deleteTempProduct(other);
    }
  });
});

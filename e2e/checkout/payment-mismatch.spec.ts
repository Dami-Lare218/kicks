import { expect, test } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import { deleteTempProduct, getCartViaApi, insertTempProduct } from '../cart/cart-helpers.ts';
import {
  customerWithCart,
  expirePaymentWindow,
  holdsOn,
  lineOf,
  mockTransaction,
  placeOrder,
  sendWebhook,
  stockOf,
  storedOrder,
  waitForOrder,
} from './checkout-helpers.ts';

/** The temporary product costs ₦50,000 (5,000,000 kobo); Flutterwave amounts are in naira. */
const UNDERPAID_NAIRA = 40_000;

test.describe('QA-7: Payment mismatch (A3)', () => {
  test('an underpaid successful payment cancels the order, keeps the audit details and is never paid', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 4 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 42, quantity: 1 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      expect(await stockOf(shoe, 42)).toBe(3);
      const transaction = await mockTransaction({
        txRef: order.paymentReference ?? '',
        status: 'successful',
        amount: UNDERPAID_NAIRA,
      });

      expect((await sendWebhook(request, transaction.id)).status()).toBe(200);
      const flagged = await waitForOrder(order.id, {
        status: 'cancelled',
        paymentStatus: 'refund_pending',
        stockState: 'released',
      });
      expect(flagged.payment?.transactionId).toBe(String(transaction.id));
      expect(flagged.payment?.resolution).toMatchObject({
        reason: 'amount-mismatch',
        receivedAmountKobo: 4_000_000,
        receivedCurrency: 'NGN',
        expectedAmountKobo: 5_000_000,
      });

      expect(await stockOf(shoe, 42)).toBe(4);
      expect(await holdsOn(shoe)).toEqual([]);
      expect(lineOf(await getCartViaApi(request, customer.token), shoe, 42)).toMatchObject({
        quantity: 1,
        heldQuantity: 0,
      });

      // A duplicate delivery changes nothing.
      expect((await sendWebhook(request, transaction.id)).status()).toBe(200);
      const after = await storedOrder(order.id);
      expect(after).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending' });
      expect(after?.payment?.resolution?.flaggedAt).toEqual(flagged.payment?.resolution?.flaggedAt);
      expect(await stockOf(shoe, 42)).toBe(4);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('a successful payment in another currency, on the customer return, shows the mismatch and records it', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 4 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 42, quantity: 1 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      const txRef = order.paymentReference ?? '';
      const transaction = await mockTransaction({
        txRef,
        status: 'successful',
        amount: 50_000,
        currency: 'USD',
      });

      await openWithToken(page, customer.token);
      await page.goto(
        `/checkout/confirmation/${order.id}?status=successful&tx_ref=${encodeURIComponent(txRef)}&transaction_id=${String(transaction.id)}`,
      );
      await expect(page.getByRole('heading', { name: 'This order was cancelled' })).toBeVisible();
      await expect(page.getByText("didn't match its total")).toBeVisible();

      const stored = await waitForOrder(order.id, {
        status: 'cancelled',
        paymentStatus: 'refund_pending',
        stockState: 'released',
      });
      expect(stored.payment?.resolution).toMatchObject({
        reason: 'currency-mismatch',
        receivedCurrency: 'USD',
      });
      expect(await stockOf(shoe, 42)).toBe(4);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('the sweeper flags an expired order whose payment is underpaid, instead of paying or expiring it', async ({
    request,
  }) => {
    test.setTimeout(60_000);
    const shoe = await insertTempProduct([{ size: 42, stock: 4 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 42, quantity: 1 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      await mockTransaction({
        txRef: order.paymentReference ?? '',
        status: 'successful',
        amount: UNDERPAID_NAIRA,
      });

      await expirePaymentWindow(order.id);
      const flagged = await waitForOrder(order.id, {
        status: 'cancelled',
        paymentStatus: 'refund_pending',
        stockState: 'released',
      });
      expect(flagged.payment?.resolution?.reason).toBe('amount-mismatch');
      expect(await stockOf(shoe, 42)).toBe(4);
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

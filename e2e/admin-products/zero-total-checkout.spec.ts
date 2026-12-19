// A ₦0 order (plan decision A2): Flutterwave is refused with 409 before any
// order or stock hold is written; cash on delivery works as usual.
import { expect, test } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import { deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import {
  countOrdersFor,
  customerWithCart,
  holdsOn,
  mockPayment,
  placeOrder,
  postOrder,
  stockOf,
} from '../checkout/checkout-helpers.ts';

const ZERO_TOTAL_NEEDS_COD = 'Orders with a ₦0 total can only be paid with cash on delivery.';

test.describe('A ₦0 order', () => {
  test('Flutterwave is refused with 409 and nothing is written', async ({ request }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 2 }], 0);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);

      const response = await postOrder(request, customer.token, 'flutterwave');

      expect(response.status()).toBe(409);
      expect(await response.json()).toEqual({ success: false, error: ZERO_TOTAL_NEEDS_COD });
      expect(await countOrdersFor(customer.userId)).toBe(0);
      expect(await stockOf(shoe, 40)).toBe(2);
      expect(await holdsOn(shoe)).toEqual([]);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('cash on delivery is placed as usual and takes the stock', async ({ request }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 2 }], 0);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);

      const { order, checkoutUrl } = await placeOrder(request, customer.token, 'cod');

      expect(order).toMatchObject({ total: 0, paymentMethod: 'cod', paymentStatus: 'pending' });
      expect(checkoutUrl).toBeNull();
      expect(await stockOf(shoe, 40)).toBe(1);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('the smallest non-zero total can still be paid with Flutterwave', async ({ request }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 2 }], 100);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);

      const { order, checkoutUrl } = await placeOrder(request, customer.token, 'flutterwave');

      expect(checkoutUrl).not.toBeNull();
      expect((await mockPayment(order.paymentReference ?? '')).amount).toBe(1);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('the checkout page disables Flutterwave and selects cash on delivery', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 2 }], 0);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      await openWithToken(page, customer.token);
      await page.goto('/checkout');

      const flutterwave = page.getByRole('radio', { name: /Flutterwave/ });
      await expect(flutterwave).toBeDisabled();
      await expect(page.getByRole('radio', { name: /Cash on delivery/ })).toBeChecked();
      await expect(
        page.getByText('Not available for a ₦0 order. Choose cash on delivery.'),
      ).toBeVisible();
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

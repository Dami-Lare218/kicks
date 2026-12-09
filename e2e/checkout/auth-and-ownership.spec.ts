import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { signUpViaApi } from '../auth/auth-helpers.ts';
import { deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import {
  ADDRESS,
  customerWithCart,
  getOrderViaApi,
  placeOrder,
  storedOrder,
  verifyPayment,
} from './checkout-helpers.ts';

test.describe('QA-5: Auth and ownership', () => {
  test('/checkout while signed out redirects to /login', async ({ page }) => {
    await page.goto('/checkout');
    await page.waitForURL(/\/login$/);
  });

  test('POST /api/orders without a token returns 401', async ({ request }) => {
    const response = await request.post('/api/orders', {
      data: { checkoutKey: randomUUID(), shippingAddress: ADDRESS, paymentMethod: 'cod' },
    });
    expect(response.status()).toBe(401);
  });

  test("another customer gets 404 for A's order and its payment verify; A's order is unchanged", async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 3 }]);
    try {
      const a = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      const { order } = await placeOrder(request, a.token, 'flutterwave');
      const before = await storedOrder(order.id);

      const b = await signUpViaApi(request);
      expect((await getOrderViaApi(request, b.token, order.id)).status()).toBe(404);
      const verify = await verifyPayment(request, b.token, order.id, {
        redirectStatus: 'cancelled',
      });
      expect(verify.status()).toBe(404);

      const after = await storedOrder(order.id);
      expect(after).toMatchObject({
        status: before?.status,
        paymentStatus: before?.paymentStatus,
        stockState: before?.stockState,
      });
      expect(after?.stockState).toBe('reserved');
      expect((await getOrderViaApi(request, a.token, order.id)).status()).toBe(200);
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

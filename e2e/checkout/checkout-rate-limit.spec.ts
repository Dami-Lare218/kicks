import { expect, test } from '@playwright/test';

import {
  authHeader,
  deleteTempProduct,
  failureOf,
  insertTempProduct,
} from '../cart/cart-helpers.ts';
import { FORCED_CHECKOUT_VARS } from '../support/test-env.ts';
import {
  customerWithCart,
  getOrderViaApi,
  placeOrder,
  sendWebhook,
  verifyPayment,
} from './checkout-helpers.ts';

/**
 * Runs in its own Playwright project after every other test (playwright.config.ts):
 * every request from the test machine shares one per-IP checkout limit.
 */
const LIMIT = Number(FORCED_CHECKOUT_VARS.CHECKOUT_RATE_LIMIT_MAX);
const RATE_LIMITED = 'Too many checkout attempts. Please wait a few minutes and try again.';

test.describe('QA-8: Checkout rate limiting', () => {
  test('placing orders and verifying payments share a per-IP limit; reading an order and the webhook are not limited', async ({
    request,
  }) => {
    test.setTimeout(300_000);
    const shoe = await insertTempProduct([{ size: 40, stock: 2 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');

      // Invalid bodies still count: the limit applies before validation.
      let attempts = 0;
      let status = 0;
      while (attempts <= LIMIT) {
        attempts += 1;
        const response = await request.post('/api/orders', {
          headers: authHeader(customer.token),
          data: {},
        });
        status = response.status();
        if (status === 429) {
          expect((await failureOf(response)).error).toBe(RATE_LIMITED);
          break;
        }
        expect(status).toBe(400);
      }
      expect(status).toBe(429);
      expect(attempts).toBeLessThanOrEqual(LIMIT);

      const verify = await verifyPayment(request, customer.token, order.id, {});
      expect(verify.status()).toBe(429);
      expect((await failureOf(verify)).error).toBe(RATE_LIMITED);

      expect((await getOrderViaApi(request, customer.token, order.id)).status()).toBe(200);
      // The webhook is not limited: an unsigned delivery still gets its 401.
      expect((await sendWebhook(request, 1, null)).status()).toBe(401);
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

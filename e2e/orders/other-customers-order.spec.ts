import { expect, test } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import { deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import { getOrderViaApi } from '../checkout/checkout-helpers.ts';
import { listOrdersViaApi, newCustomer, orderPairs, ORDER_SUMMARY_KEYS } from './orders-helpers.ts';

test.describe("QA-3: Customer B opens customer A's order URL, or calls GET /api/orders/<A's id>", () => {
  test("gets 'We can't find that order' / 404, and A's orders never appear in B's list", async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 3 }]);
    try {
      const customerA = await newCustomer(request);
      const customerB = await newCustomer(request);
      const orderA = await orderPairs(request, customerA, shoe, 40, 1, 'flutterwave');

      const response = await getOrderViaApi(request, customerB.token, orderA.id);
      expect(response.status()).toBe(404);
      expect(await response.json()).toEqual({ success: false, error: 'Order not found' });

      const listA = await listOrdersViaApi(request, customerA.token);
      expect(listA.orders.map((order) => order.id)).toEqual([orderA.id]);
      // The list carries only summary fields: no payment reference or other internal ID.
      expect(Object.keys(listA.orders[0] ?? {}).sort()).toEqual(ORDER_SUMMARY_KEYS);
      expect(JSON.stringify(listA.orders)).not.toContain(orderA.paymentReference ?? 'KICKS-');

      const listB = await listOrdersViaApi(request, customerB.token);
      expect(listB.status).toBe(200);
      expect(listB.orders).toEqual([]);

      await openWithToken(page, customerB.token);
      await page.goto(`/account/orders/${orderA.id}`);
      await expect(
        page.getByRole('heading', { name: "We can't find that order", level: 1 }),
      ).toBeVisible();
      await expect(page.getByText(`#${orderA.number}`)).toHaveCount(0);

      await page.goto('/account/orders');
      await expect(page.getByRole('heading', { name: 'No orders yet' })).toBeVisible();
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

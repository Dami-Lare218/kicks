import { expect, test } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import { deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import { insertOrder } from '../checkout/checkout-helpers.ts';
import { listOrdersViaApi, newCustomer } from './orders-helpers.ts';

test.describe('QA-4: A new customer with no orders opens My orders', () => {
  test('sees the empty state with a Shop shoes button; an order whose placement never completed is not listed', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 3 }]);
    try {
      const customer = await newCustomer(request);
      // A placement a crash left behind: never placed, so never shown.
      await insertOrder({
        userId: customer.userId,
        product: shoe,
        size: 42,
        quantity: 1,
        paymentMethod: 'cod',
        stockState: 'reserving',
        cartState: 'none',
        status: 'pending',
        paymentStatus: 'pending',
        placedAt: null,
        reservationExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });

      const { status, orders } = await listOrdersViaApi(request, customer.token);
      expect(status).toBe(200);
      expect(orders).toEqual([]);

      await openWithToken(page, customer.token);
      await page.goto('/account/orders');
      await expect(page.getByRole('heading', { name: 'No orders yet' })).toBeVisible();
      await expect(page.getByRole('list', { name: 'Orders' })).toHaveCount(0);

      await page.getByRole('link', { name: 'Shop shoes' }).click();
      await expect(page).toHaveURL(/\/products$/);
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

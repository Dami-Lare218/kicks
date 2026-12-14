import { expect, test } from '@playwright/test';

import { VALID_PASSWORD } from '../auth/auth-helpers.ts';
import { deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import { listOrdersViaApi, newCustomer, orderPairs } from './orders-helpers.ts';

test.describe('QA-2: A signed-out visitor opens /account/orders or /account/orders/<id>', () => {
  test('is sent to log in and returned afterwards; GET /api/orders without a token is 401', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 3 }]);
    try {
      const customer = await newCustomer(request);
      const order = await orderPairs(request, customer, shoe, 42, 1, 'cod');
      expect((await listOrdersViaApi(request, null)).status).toBe(401);
      expect((await listOrdersViaApi(request, 'not-a-real-token')).status).toBe(401);

      await page.goto('/account/orders');
      await expect(page).toHaveURL(/\/login$/);

      await page.goto(`/account/orders/${order.id}`);
      await expect(page).toHaveURL(/\/login$/);
      await page.getByLabel('Email').fill(customer.email);
      await page.getByLabel('Password').fill(VALID_PASSWORD);
      await page.getByRole('button', { name: 'Log in' }).click();

      await expect(page).toHaveURL(new RegExp(`/account/orders/${order.id}$`));
      await expect(
        page.getByRole('heading', { name: `Order #${order.number}`, level: 1 }),
      ).toBeVisible();
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

import { expect, test, type Route } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import { deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import { newCustomer, orderPairs, orderRows } from './orders-helpers.ts';

/** Only the list request, not `/api/orders/<id>`. */
function isOrderListApi(url: URL): boolean {
  return url.pathname === '/api/orders';
}

test.describe('QA-5: The orders API fails, or the network is down', () => {
  test("the list shows a loading state, then 'We couldn't load your orders.'; Try again reloads it", async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 3 }]);
    try {
      const customer = await newCustomer(request);
      const order = await orderPairs(request, customer, shoe, 42, 1, 'cod');
      await openWithToken(page, customer.token);

      // Hold the first list request so the loading state can be seen, then fail it.
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(
        isOrderListApi,
        async (route: Route) => {
          await gate;
          await route.fulfill({
            status: 500,
            json: { success: false, error: 'Something went wrong' },
          });
        },
        { times: 1 },
      );

      await page.goto('/account/orders');
      await expect(page.getByText('Loading your orders…')).toBeAttached();
      release();

      const alert = page.getByRole('alert');
      await expect(alert).toContainText("We couldn't load your orders.");
      await expect(orderRows(page)).toHaveCount(0);

      await alert.getByRole('button', { name: 'Try again' }).click();
      await expect(orderRows(page)).toHaveCount(1);
      await expect(orderRows(page).first()).toContainText(`Order #${order.number}`);
      await expect(page.getByRole('alert')).toHaveCount(0);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('a network failure shows the same error, and Try again recovers', async ({
    page,
    request,
  }) => {
    const customer = await newCustomer(request);
    await openWithToken(page, customer.token);
    await page.route(isOrderListApi, (route: Route) => route.abort('internetdisconnected'), {
      times: 1,
    });

    await page.goto('/account/orders');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText("We couldn't load your orders.");
    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'No orders yet' })).toBeVisible();
  });

  test("a malformed order ID in the URL shows 'We can't find that order'", async ({
    page,
    request,
  }) => {
    const customer = await newCustomer(request);
    await openWithToken(page, customer.token);

    await page.goto('/account/orders/not-an-order-id');

    await expect(
      page.getByRole('heading', { name: "We can't find that order", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'My orders' }).last()).toHaveAttribute(
      'href',
      '/account/orders',
    );
  });
});

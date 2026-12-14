import { expect, test } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import { deleteTempProduct, insertTempProduct, naira } from '../cart/cart-helpers.ts';
import { ADDRESS } from '../checkout/checkout-helpers.ts';
import {
  listOrdersViaApi,
  newCustomer,
  orderPairs,
  orderRows,
  payOnline,
  shownDate,
} from './orders-helpers.ts';

test.describe('QA-1: A customer with two placed orders (one COD, one paid Flutterwave) opens My orders', () => {
  test('both appear newest first with date, total, payment method and status; one opens with items, address, payment and order status', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([
      { size: 41, stock: 5 },
      { size: 43, stock: 5 },
    ]);
    try {
      const customer = await newCustomer(request);
      // Older: paid online. Newer: cash on delivery.
      const online = await orderPairs(request, customer, shoe, 41, 1, 'flutterwave');
      await payOnline(request, customer, online);
      const cod = await orderPairs(request, customer, shoe, 43, 2, 'cod');

      const { orders } = await listOrdersViaApi(request, customer.token);
      expect(orders.map((order) => order.id)).toEqual([cod.id, online.id]);

      await openWithToken(page, customer.token);
      await page.getByRole('button', { name: /account menu for/i }).click();
      await page.getByRole('menuitem', { name: 'My orders' }).click();
      await expect(page).toHaveURL(/\/account\/orders$/);
      await expect(page.getByRole('heading', { name: 'My orders', level: 1 })).toBeVisible();

      const rows = orderRows(page);
      await expect(rows).toHaveCount(2);

      const [newest, oldest] = orders;
      const codRow = rows.nth(0);
      await expect(codRow).toContainText(`Order #${cod.number}`);
      await expect(codRow).toContainText(await shownDate(page, newest?.placedAt ?? ''));
      await expect(codRow).toContainText(naira(shoe.price * 2));
      await expect(codRow).toContainText('Cash on delivery');
      await expect(codRow).toContainText('Pending');

      const onlineRow = rows.nth(1);
      await expect(onlineRow).toContainText(`Order #${online.number}`);
      await expect(onlineRow).toContainText(await shownDate(page, oldest?.placedAt ?? ''));
      await expect(onlineRow).toContainText(naira(shoe.price));
      await expect(onlineRow).toContainText('Online (Flutterwave)');
      await expect(onlineRow).toContainText('Paid');

      await onlineRow.getByRole('link').click();
      await expect(page).toHaveURL(new RegExp(`/account/orders/${online.id}$`));
      await expect(
        page.getByRole('heading', { name: `Order #${online.number}`, level: 1 }),
      ).toBeVisible();

      const items = page.getByRole('list', { name: 'Items' });
      await expect(items.getByRole('listitem')).toHaveCount(1);
      await expect(items).toContainText(shoe.name);
      await expect(items).toContainText('EU 41, 1 pair');
      await expect(page.getByText(ADDRESS.fullName)).toBeVisible();
      await expect(page.getByText(ADDRESS.addressLine1)).toBeVisible();
      await expect(page.getByText(`${ADDRESS.city}, ${ADDRESS.state}`)).toBeVisible();

      const statuses = page.locator('dl').first();
      await expect(statuses.getByText('Order status')).toBeVisible();
      await expect(statuses.getByText('Payment status')).toBeVisible();
      await expect(statuses.locator('dd')).toHaveText(['Paid', 'Paid']);

      await page.getByRole('link', { name: 'My orders' }).last().click();
      await rows.nth(0).getByRole('link').click();
      await expect(page).toHaveURL(new RegExp(`/account/orders/${cod.id}$`));
      await expect(page.locator('dl').first().locator('dd')).toHaveText([
        'Pending',
        'Pay on delivery',
      ]);
      await expect(page.getByRole('list', { name: 'Items' })).toContainText('EU 43, 2 pairs');
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

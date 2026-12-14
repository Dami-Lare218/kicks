import { expect, test } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import { deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import { newCustomer, orderPairs, orderRows } from './orders-helpers.ts';

test.describe('QA-6: On a 375px-wide phone, the orders list', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('shows stacked rows with no horizontal scroll, and every order link is reachable and opens with the keyboard', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([
      { size: 40, stock: 5 },
      { size: 44, stock: 5 },
    ]);
    try {
      const customer = await newCustomer(request);
      const first = await orderPairs(request, customer, shoe, 40, 1, 'cod');
      const second = await orderPairs(request, customer, shoe, 44, 3, 'cod');
      await openWithToken(page, customer.token);
      await page.goto('/account/orders');

      const rows = orderRows(page);
      await expect(rows).toHaveCount(2);
      // Each row stacks its details on several lines instead of one desktop row.
      for (const row of await rows.all()) {
        const box = await row.boundingBox();
        expect(box?.width ?? 0).toBeLessThanOrEqual(375);
        expect(box?.height ?? 0).toBeGreaterThan(60);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);

      // Tab through the page until each order link has had focus.
      const links = [second, first].map((order) =>
        page.getByRole('link', { name: new RegExp(`Order #${order.number}`) }),
      );
      const reached = new Set<string>();
      for (let step = 0; step < 30 && reached.size < links.length; step += 1) {
        await page.keyboard.press('Tab');
        for (const [index, link] of links.entries()) {
          if (await link.evaluate((element) => element === document.activeElement)) {
            reached.add(String(index));
          }
        }
      }
      expect(reached.size).toBe(2);

      await links[0]?.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/account/orders/${second.id}$`));
      await expect(
        page.getByRole('heading', { name: `Order #${second.number}`, level: 1 }),
      ).toBeVisible();
      const detailOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(detailOverflow).toBeLessThanOrEqual(0);
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

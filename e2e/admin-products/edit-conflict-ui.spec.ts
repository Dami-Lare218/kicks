// QA-2 (plans/feat/admin-products.md): a checkout reserves stock while an
// admin has the edit form open. The save writes nothing and offers Reload.
import { expect, test } from '@playwright/test';

import { deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import { customerWithCart, placeOrder } from '../checkout/checkout-helpers.ts';
import { stockAndHolds } from './admin-products-helpers.ts';
import { openAsAdmin, stockInputs } from './admin-ui-helpers.ts';

const STOCK_CHANGED_42 =
  'Stock for EU 42 changed because of a checkout. Reload to see the latest stock.';

test.describe('QA-2: An admin opens a product’s edit form, a customer then reserves EU 42, and the admin saves a new EU 42 stock', () => {
  test('the save returns 409 with Reload and writes nothing; after reloading, the next save succeeds', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 42, stock: 3 }]);
    try {
      await openAsAdmin(page, request);
      await page.goto(`/admin/products/${shoe.id}/edit`);
      await expect(page.getByRole('heading', { level: 1, name: shoe.name })).toBeVisible();
      await expect(stockInputs(page).first()).toHaveValue('3');

      // A customer reserves one EU 42 pair after the form was loaded.
      const customer = await customerWithCart(request, [{ product: shoe, size: 42, quantity: 1 }]);
      await placeOrder(request, customer.token, 'flutterwave');
      const reserved = await stockAndHolds(shoe);
      expect(reserved.variants).toEqual([{ size: 42, stock: 2 }]);
      expect(reserved.holds).toHaveLength(1);

      const saveResponse = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/api/admin/products/${shoe.id}`) &&
          response.request().method() === 'PUT',
      );
      await stockInputs(page).first().fill('10');
      await page.getByRole('button', { name: 'Save changes' }).click();
      expect((await saveResponse).status()).toBe(409);

      const banner = page.getByRole('alert').filter({ hasText: STOCK_CHANGED_42 });
      await expect(banner).toBeVisible();
      await expect(banner).toContainText('Nothing was saved.');
      await expect(page).toHaveURL(new RegExp(`/admin/products/${shoe.id}/edit$`));

      // Stock and reservations are unchanged.
      const after = await stockAndHolds(shoe);
      expect(after.variants).toEqual(reserved.variants);
      expect(after.holds).toEqual(reserved.holds);
      expect(after.revision).toBe(reserved.revision);

      // Reload shows the latest stock and the pair on hold.
      await banner.getByRole('button', { name: 'Reload' }).click();
      await expect(stockInputs(page).first()).toHaveValue('2');
      await expect(page.getByText('1 pair on hold for checkouts')).toBeVisible();

      await stockInputs(page).first().fill('10');
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(page).toHaveURL(/\/admin\/products$/);
      await expect(
        page.getByRole('status').getByText(`Changes to ${shoe.name} saved.`),
      ).toBeVisible();

      const saved = await stockAndHolds(shoe);
      expect(saved.variants).toEqual([{ size: 42, stock: 10 }]);
      expect(saved.holds).toEqual(reserved.holds);
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

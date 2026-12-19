// QA-5 (plans/feat/admin-products.md), through the admin UI: archive and
// restore from the product table, each confirmed in a dialog. The API-level
// rules (cart, checkout, past orders) are in archive-rules.spec.ts.
import { expect, test } from '@playwright/test';

import { deleteTempProduct, getCartViaApi, insertTempProduct } from '../cart/cart-helpers.ts';
import { customerWithCart, lineOf, postOrder } from '../checkout/checkout-helpers.ts';
import { openAsAdmin, tableRow } from './admin-ui-helpers.ts';

test.describe('QA-5: An admin archives a product that is in a customer’s cart', () => {
  // Archive, customer checks and restore all go through the browser and the API,
  // which takes longer than the default 30 s on a cold run.
  test.describe.configure({ timeout: 60_000 });

  test('it disappears from the store, its page shows not found, the cart line is unavailable and checkout refused; restoring makes it purchasable again', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 4 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      await openAsAdmin(page, request);
      await page.goto('/admin/products');

      // Archive, confirmed in a dialog that explains what happens.
      await tableRow(page, shoe.name)
        .getByRole('button', { name: `Archive ${shoe.name}` })
        .click();
      const archiveDialog = page.getByRole('alertdialog', { name: `Archive ${shoe.name}?` });
      await expect(archiveDialog).toContainText("It's hidden from the store and can't be bought");
      await expect(archiveDialog).toContainText('Past orders keep its name, price and photo');
      await archiveDialog.getByRole('button', { name: 'Archive product' }).click();
      await expect(archiveDialog).toBeHidden();
      await expect(
        page.getByRole('status').getByText(`${shoe.name} archived. It's hidden from the store.`),
      ).toBeVisible();
      await expect(tableRow(page, shoe.name)).toHaveCount(0);

      // The storefront and the customer's cart no longer offer it.
      await page.goto(`/products/${shoe.slug}`);
      await expect(
        page.getByRole('heading', { level: 1, name: "We couldn't find that shoe." }),
      ).toBeVisible();
      const cart = await getCartViaApi(request, customer.token);
      expect(lineOf(cart, shoe, 40)?.status).toBe('unavailable');
      expect((await postOrder(request, customer.token, 'cod')).status()).toBe(409);

      // Restore from the Archived filter, also confirmed.
      await page.goto('/admin/products');
      await page.getByRole('link', { name: 'Archived' }).click();
      await expect(page).toHaveURL(/status=archived/);
      await tableRow(page, shoe.name)
        .getByRole('button', { name: `Restore ${shoe.name}` })
        .click();
      const restoreDialog = page.getByRole('alertdialog', { name: `Restore ${shoe.name}?` });
      await expect(restoreDialog).toContainText('goes back on sale');
      await restoreDialog.getByRole('button', { name: 'Restore product' }).click();
      await expect(
        page
          .getByRole('status')
          .getByText(`${shoe.name} restored. It's back on sale in the store.`),
      ).toBeVisible();
      await expect(tableRow(page, shoe.name)).toHaveCount(0);

      await page.goto(`/products/${shoe.slug}`);
      await expect(page.getByRole('heading', { level: 1, name: shoe.name })).toBeVisible();
      expect(lineOf(await getCartViaApi(request, customer.token), shoe, 40)?.status).toBe(
        'available',
      );
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

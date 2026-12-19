// QA-7 (plans/feat/admin-products.md): the admin product list and edit form on a 375px phone.
import { expect, test, type Page } from '@playwright/test';

import { deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import { openAsAdmin, sizeInputs, stockInputs } from './admin-ui-helpers.ts';

/** Accessible names of the elements Tab reaches, in order, up to `limit` presses. */
async function tabStops(page: Page, limit: number): Promise<string[]> {
  const names: string[] = [];
  for (let press = 0; press < limit; press += 1) {
    await page.keyboard.press('Tab');
    names.push(
      await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        if (!element) {
          return '';
        }
        const labelled = element.getAttribute('aria-label');
        const label = element.id
          ? document.querySelector(`label[for="${CSS.escape(element.id)}"]`)?.textContent
          : null;
        return (labelled ?? label ?? element.textContent).trim();
      }),
    );
  }
  return names;
}

async function hasNoSidewaysScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

test.describe('QA-7: An admin on a 375px phone uses the product list and the edit form', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('stacked rows, usable size rows and photo picker, and every control keyboard reachable', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([
      { size: 40, stock: 2 },
      { size: 41, stock: 0 },
    ]);
    try {
      await openAsAdmin(page, request);
      await page.goto('/admin/products');

      // Stacked rows instead of the table, with no sideways scrolling.
      const rows = page.getByRole('list', { name: 'Products' });
      await expect(rows).toBeVisible();
      await expect(page.getByRole('table')).toBeHidden();
      const row = rows.getByRole('listitem').filter({ hasText: shoe.name });
      await expect(row).toContainText('2 pairs, 1 size sold out');
      await expect(row.getByRole('link', { name: `Edit ${shoe.name}` })).toBeVisible();
      await expect(row.getByRole('button', { name: `Archive ${shoe.name}` })).toBeVisible();
      expect(await hasNoSidewaysScroll(page)).toBe(true);

      // The admin menu opens as a sheet.
      await page.getByRole('button', { name: 'Open admin menu' }).click();
      const menu = page.getByRole('dialog', { name: 'Admin' });
      await expect(menu.getByRole('link', { name: 'Products' })).toBeVisible();
      await expect(menu.getByRole('link', { name: 'View store' })).toBeVisible();
      await menu.getByRole('button', { name: 'Close admin menu' }).click();

      // The edit form fits and its size rows and photo picker work.
      await row.getByRole('link', { name: `Edit ${shoe.name}` }).click();
      await expect(page.getByRole('heading', { level: 1, name: shoe.name })).toBeVisible();
      await expect(sizeInputs(page)).toHaveCount(2);
      await expect(stockInputs(page).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add photo' })).toBeVisible();
      await page.getByRole('button', { name: 'Add size' }).click();
      await expect(sizeInputs(page)).toHaveCount(3);
      await expect(sizeInputs(page).nth(2)).toBeFocused();
      expect(await hasNoSidewaysScroll(page)).toBe(true);

      // Every control is reachable with Tab, from the top of the form to Save.
      await page.getByLabel('Name').focus();
      const stops = await tabStops(page, 40);
      for (const name of [
        'Category',
        'Price (₦)',
        'Description',
        'Add photo',
        'Pairs in stock, EU 40',
        'Remove EU 41',
        'Add size',
        'Add EU 39–45',
        'Save changes',
      ]) {
        expect(stops.some((stop) => stop.startsWith(name))).toBe(true);
      }
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});

// QA-1 (plans/feat/admin-products.md): creating a product through the admin UI.
import { expect, test } from '@playwright/test';

import { deleteProductBySlug, qaSlug } from './admin-products-helpers.ts';
import {
  JPEG_BYTES,
  addSizeRow,
  interceptPhotoUploads,
  openAsAdmin,
  photoInput,
  tableRow,
} from './admin-ui-helpers.ts';

/** Phrases that would reveal an exact stock count on the storefront. */
const STOCK_COUNT_TEXT = /\b\d+\s*(left|pairs?|in stock|available)\b/i;

test.describe('QA-1: An admin creates "Lagos Pacer" (Running, ₦85,000, EU 40 × 5, EU 41 × 0, an uploaded photo)', () => {
  test('it appears in the admin table and under Running, EU 41 is sold out with no stock count, and its slug can’t be changed', async ({
    page,
    request,
  }) => {
    const slug = qaSlug();
    try {
      const uploads = await interceptPhotoUploads(page);
      await openAsAdmin(page, request);

      // The admin reaches the area from the account menu.
      await page.getByRole('button', { name: /Account menu for/ }).click();
      await page.getByRole('menuitem', { name: 'Admin' }).click();
      await expect(page).toHaveURL(/\/admin\/products$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Products' })).toBeVisible();

      await page.getByRole('link', { name: 'Add product' }).click();
      await expect(page).toHaveURL(/\/admin\/products\/new$/);

      await page.getByLabel('Name').fill('Lagos Pacer');
      // The web address follows the name until it is edited.
      await expect(page.getByLabel('Web address')).toHaveValue('lagos-pacer');
      await page.getByLabel('Web address').fill(slug);
      await page.getByLabel('Category').selectOption({ label: 'Running' });
      await page.getByLabel('Price (₦)').fill('85000');
      await page.getByLabel('Description').fill('A light road shoe for Lagos mornings.');

      await photoInput(page).setInputFiles({
        name: 'lagos-pacer.jpg',
        mimeType: 'image/jpeg',
        buffer: JPEG_BYTES,
      });
      await expect(page.getByRole('img', { name: 'Main photo' })).toBeVisible();
      expect(uploads).toHaveLength(1);

      await addSizeRow(page, '40', '5');
      await addSizeRow(page, '41', '0');

      await page.getByRole('button', { name: 'Add product' }).click();

      await expect(page).toHaveURL(/\/admin\/products$/);
      await expect(page.getByRole('status').getByText('Lagos Pacer added.')).toBeVisible();
      const row = tableRow(page, 'Lagos Pacer');
      await expect(row).toContainText(slug);
      await expect(row).toContainText('Running');
      await expect(row).toContainText('₦85,000');
      await expect(row).toContainText('5 pairs');
      await expect(row).toContainText('1 size sold out');
      await expect(row).toContainText('Active');

      // The storefront lists it under Running, with EU 41 sold out and no count shown.
      await page.goto('/products?category=running');
      await expect(page.getByRole('link', { name: /Lagos Pacer/ })).toBeVisible();
      await page.goto(`/products/${slug}`);
      await expect(page.getByRole('heading', { level: 1, name: 'Lagos Pacer' })).toBeVisible();
      await expect(page.getByRole('radio', { name: 'EU 41, sold out' })).toBeDisabled();
      await expect(page.getByRole('radio', { name: 'EU 40', exact: true })).toBeEnabled();
      await expect(page.getByRole('main')).not.toContainText(STOCK_COUNT_TEXT);

      // On the edit form the web address is read-only text.
      await page.goto('/admin/products');
      await tableRow(page, 'Lagos Pacer').getByRole('link', { name: 'Edit Lagos Pacer' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Lagos Pacer' })).toBeVisible();
      await expect(page.getByText(`/products/${slug}`, { exact: true })).toBeVisible();
      await expect(
        page.getByText("The web address can't be changed after a product is created."),
      ).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'Web address' })).toHaveCount(0);
    } finally {
      await deleteProductBySlug(slug);
    }
  });
});

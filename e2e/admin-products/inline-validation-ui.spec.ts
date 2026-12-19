// QA-3 (plans/feat/admin-products.md): invalid stock, price, sizes and photos
// show inline errors in the form, ₦0 is accepted, and the API answers 400.
import { expect, test } from '@playwright/test';

import { authHeader } from '../cart/cart-helpers.ts';
import { deleteProductBySlug, qaSlug } from './admin-products-helpers.ts';
import {
  JPEG_BYTES,
  addSizeRow,
  openAsAdmin,
  photoInput,
  sizeInputs,
  stockInputs,
} from './admin-ui-helpers.ts';

const SIX_MB = 6 * 1024 * 1024;

/** A minimal PDF, named and typed as a JPEG. */
const FAKE_JPEG = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

test.describe('QA-3: An admin enters stock -1, stock 2.5, price -₦1, a duplicate EU 42 row, and uploads a 6 MB file and a renamed PDF', () => {
  test('each shows an inline error on its field, price ₦0 is accepted, and direct API calls return 400 with fieldErrors', async ({
    page,
    request,
  }) => {
    const slug = qaSlug();
    try {
      const token = await openAsAdmin(page, request);
      await page.goto('/admin/products/new');

      await page.getByLabel('Name').fill('QA Validation Shoe');
      await page.getByLabel('Web address').fill(slug);
      await page.getByLabel('Category').selectOption({ label: 'Training' });
      await page.getByLabel('Price (₦)').fill('-1');
      await addSizeRow(page, '40', '-1');
      await addSizeRow(page, '41', '2.5');
      await addSizeRow(page, '42', '1');
      await addSizeRow(page, '42', '2');

      await page.getByRole('button', { name: 'Add product' }).click();

      await expect(page.getByLabel('Price (₦)')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByText("Price can't be negative")).toBeVisible();
      await expect(page.getByText("Stock can't be negative")).toBeVisible();
      await expect(page.getByText('Stock must be a whole number')).toBeVisible();
      await expect(page).toHaveURL(/\/admin\/products\/new$/);

      // The repeated size is checked once every row is otherwise valid (two-step
      // validation from the shared schema), so fix price and stock first.
      await page.getByLabel('Price (₦)').fill('0');
      await stockInputs(page).nth(0).fill('1');
      await stockInputs(page).nth(1).fill('2');
      await page.getByRole('button', { name: 'Add product' }).click();
      await expect(page.getByText('EU 42 is listed more than once')).toBeVisible();
      await expect(sizeInputs(page).nth(3)).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByText("Price can't be negative")).toHaveCount(0);
      await expect(page.getByText("Stock can't be negative")).toHaveCount(0);
      await expect(page.getByText('Stock must be a whole number')).toHaveCount(0);
      await expect(page).toHaveURL(/\/admin\/products\/new$/);

      // A 6 MB photo is refused before upload; a renamed PDF is refused by the server.
      await photoInput(page).setInputFiles({
        name: 'huge.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.alloc(SIX_MB, JPEG_BYTES),
      });
      await expect(
        page.getByRole('alert').getByText('Photos must be 5 MB or smaller'),
      ).toBeVisible();

      const uploadResponse = page.waitForResponse('**/api/admin/product-images');
      await photoInput(page).setInputFiles({
        name: 'shoe.jpg',
        mimeType: 'image/jpeg',
        buffer: FAKE_JPEG,
      });
      expect((await uploadResponse).status()).toBe(400);
      await expect(
        page.getByRole('alert').getByText('Choose a JPEG, PNG or WebP photo'),
      ).toBeVisible();

      // Direct API calls get 400 with per-field errors.
      const badProduct = await request.post('/api/admin/products', {
        headers: authHeader(token),
        data: {
          name: 'QA Validation Shoe',
          slug,
          category: 'training',
          price: -100,
          variants: [
            { size: 40, stock: -1 },
            { size: 41, stock: 2.5 },
            { size: 42, stock: 1 },
            { size: 42, stock: 2 },
          ],
        },
      });
      expect(badProduct.status()).toBe(400);
      const failure = (await badProduct.json()) as { fieldErrors: Record<string, string[]> };
      expect(Object.keys(failure.fieldErrors)).toEqual(
        expect.arrayContaining(['price', 'variants.0.stock', 'variants.1.stock']),
      );
      const duplicate = await request.post('/api/admin/products', {
        headers: authHeader(token),
        data: {
          name: 'QA Validation Shoe',
          slug,
          category: 'training',
          price: 0,
          variants: [
            { size: 42, stock: 1 },
            { size: 42, stock: 2 },
          ],
        },
      });
      expect(duplicate.status()).toBe(400);
      expect(
        ((await duplicate.json()) as { fieldErrors: Record<string, string[]> }).fieldErrors,
      ).toEqual(
        expect.objectContaining({
          'variants.1.size': ['EU 42 is listed more than once'],
        }),
      );
      const badUpload = await request.post('/api/admin/product-images', {
        headers: authHeader(token),
        multipart: { image: { name: 'shoe.jpg', mimeType: 'image/jpeg', buffer: FAKE_JPEG } },
      });
      expect(badUpload.status()).toBe(400);
      expect(((await badUpload.json()) as { fieldErrors: object }).fieldErrors).toHaveProperty(
        'image',
      );

      // Removing the repeated size saves, with the price at ₦0.
      await page.getByRole('button', { name: 'Remove EU 42' }).last().click();
      await expect(sizeInputs(page)).toHaveCount(3);
      await page.getByRole('button', { name: 'Add product' }).click();
      await expect(page).toHaveURL(/\/admin\/products$/);
      await expect(page.getByRole('status').getByText('QA Validation Shoe added.')).toBeVisible();
    } finally {
      await deleteProductBySlug(slug);
    }
  });
});

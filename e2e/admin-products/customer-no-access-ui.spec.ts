// QA-6 (plans/feat/admin-products.md): a customer can't use the admin area.
import { expect, test } from '@playwright/test';

import { openWithToken, signUpViaApi } from '../auth/auth-helpers.ts';
import { authHeader } from '../cart/cart-helpers.ts';
import { JPEG_BYTES } from './admin-ui-helpers.ts';

const SOME_PRODUCT_ID = '64b7f0c2a1b2c3d4e5f60900';

test.describe('QA-6: A signed-in customer opens /admin/products and calls the admin API directly', () => {
  test('sees "You don\'t have access"; the API returns 403 (401 with no token)', async ({
    page,
    request,
  }) => {
    const customer = await signUpViaApi(request);
    await openWithToken(page, customer.token);

    await page.goto('/admin/products');
    await expect(
      page.getByRole('heading', { level: 1, name: "You don't have access" }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Add product' })).toHaveCount(0);
    // The account menu has no Admin item for a customer.
    await page.getByRole('button', { name: /Account menu for/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Admin' })).toHaveCount(0);

    const body = { name: 'Nope', slug: 'nope', category: 'running', price: 0, variants: [] };
    const image = { image: { name: 'shoe.jpg', mimeType: 'image/jpeg', buffer: JPEG_BYTES } };
    const asCustomer = { headers: authHeader(customer.token) };

    expect(
      (await request.post('/api/admin/products', { ...asCustomer, data: body })).status(),
    ).toBe(403);
    expect(
      (
        await request.put(`/api/admin/products/${SOME_PRODUCT_ID}`, { ...asCustomer, data: body })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post('/api/admin/product-images', { ...asCustomer, multipart: image })
      ).status(),
    ).toBe(403);

    expect((await request.post('/api/admin/products', { data: body })).status()).toBe(401);
    expect(
      (await request.put(`/api/admin/products/${SOME_PRODUCT_ID}`, { data: body })).status(),
    ).toBe(401);
    expect((await request.post('/api/admin/product-images', { multipart: image })).status()).toBe(
      401,
    );
  });

  test('a signed-out visitor is sent to log in', async ({ page }) => {
    await page.goto('/admin/products');
    await expect(page).toHaveURL(/\/login$/);
  });
});

import { expect, test } from '@playwright/test';

test.describe('QA-5: An unknown product slug shows "We couldn\'t find that shoe" and the API answers 404', () => {
  test('/products/no-such-shoe shows the not-found page with a link back to all shoes', async ({
    page,
  }) => {
    await page.goto('/products/no-such-shoe');

    await expect(
      page.getByRole('heading', { level: 1, name: "We couldn't find that shoe." }),
    ).toBeVisible();
    const back = page.getByRole('link', { name: 'Back to all shoes' });
    await expect(back).toHaveAttribute('href', '/products');

    await back.click();
    await expect(page).toHaveURL('/products');
  });

  test('GET /api/products/no-such-shoe answers 404 "Product not found"', async ({ request }) => {
    const response = await request.get('/api/products/no-such-shoe');

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ success: false, error: 'Product not found' });
  });

  test('GET /api/products/Bad_Slug! answers 404', async ({ request }) => {
    const response = await request.get('/api/products/Bad_Slug!');

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ success: false, error: 'Product not found' });
  });
});

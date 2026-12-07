import { expect, test } from '@playwright/test';

import { expectCardNames, FIXTURES_NEWEST_FIRST, productCards } from './catalog-helpers.ts';

interface ValidationFailure {
  success: boolean;
  error: string;
  fieldErrors: Record<string, string[]>;
}

const ALL_NAMES_NEWEST_FIRST = FIXTURES_NEWEST_FIRST.map((fixture) => fixture.name);

test.describe('QA-4: Training shows the empty state, ?category=sandals shows everything, and the API rejects bad values', () => {
  test('Training shows "No Training shoes yet" with a working "View all shoes" link', async ({
    page,
  }) => {
    await page.goto('/products?category=training');

    await expect(
      page.getByRole('heading', { level: 2, name: 'No Training shoes yet' }),
    ).toBeVisible();
    await expect(productCards(page)).toHaveCount(0);

    await page.getByRole('link', { name: 'View all shoes' }).click();

    await expect(page).toHaveURL('/products');
    await expectCardNames(page, ALL_NAMES_NEWEST_FIRST);
  });

  test('?category=sandals shows all products', async ({ page }) => {
    await page.goto('/products?category=sandals');

    await expect(page.getByRole('heading', { level: 1, name: 'All shoes' })).toBeVisible();
    await expectCardNames(page, ALL_NAMES_NEWEST_FIRST);
  });

  test('GET /api/products?category=sandals&sort=cheap returns 400 with fieldErrors for category and sort', async ({
    request,
  }) => {
    const response = await request.get('/api/products?category=sandals&sort=cheap');

    expect(response.status()).toBe(400);
    const body = (await response.json()) as ValidationFailure;
    expect(body.success).toBe(false);
    expect(body.error).toBe('Validation failed');
    expect(body.fieldErrors).toHaveProperty('category');
    expect(body.fieldErrors).toHaveProperty('sort');
  });
});

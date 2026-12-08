import { expect, test } from '@playwright/test';

import { expectProductLoaded, fixture, sizeGroup, sizeRadio } from './product-detail-helpers.ts';

const TEMPO = fixture('tempo-racer');
const HARBOUR = fixture('harbour-canvas');

/** Phrases that would reveal an exact stock count, such as "3 left" or "3 pairs". */
const STOCK_COUNT_TEXT = /\b\d+\s*(left|pairs?|in stock|available)\b/i;

interface DetailBody {
  success: boolean;
  data: { product: { sizes: Record<string, unknown>[] } & Record<string, unknown> };
}

test.describe('QA-2: Low-stock sizes say "Only a few left", sold-out products cannot be added, and no stock count is shown', () => {
  test('Tempo Racer shows "Only a few left" on its sizes without a count', async ({ page }) => {
    await page.goto('/products/tempo-racer');
    await expectProductLoaded(page, TEMPO.name);

    // Every Tempo Racer size has 3 pairs: in stock, low stock.
    const radios = sizeGroup(page).getByRole('radio');
    await expect(radios).toHaveCount(TEMPO.variants.length);
    for (const { size } of TEMPO.variants) {
      await expect(sizeRadio(page, size)).toBeEnabled();
      await expect(sizeRadio(page, size)).toHaveAccessibleName(`EU ${size}, only a few left`);
    }
    await expect(sizeGroup(page).getByText('Only a few left', { exact: true })).toBeVisible();

    await expect(page.getByRole('main')).not.toContainText(STOCK_COUNT_TEXT);
  });

  test('Harbour Canvas has every size disabled and a disabled "Sold out" button', async ({
    page,
  }) => {
    await page.goto('/products/harbour-canvas');
    await expectProductLoaded(page, HARBOUR.name);

    for (const { size } of HARBOUR.variants) {
      await expect(sizeRadio(page, size)).toBeDisabled();
      await expect(sizeRadio(page, size)).toHaveAccessibleName(`EU ${size}, sold out`);
    }
    const soldOut = page.getByRole('button', { name: 'Sold out' });
    await expect(soldOut).toBeVisible();
    await expect(soldOut).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Add to cart' })).toHaveCount(0);

    await expect(page.getByRole('main')).not.toContainText(STOCK_COUNT_TEXT);
  });

  test('the detail API returns availability flags only, never stock counts', async ({
    request,
  }) => {
    for (const slug of [TEMPO.slug, HARBOUR.slug, 'stride-runner-2']) {
      const response = await request.get(`/api/products/${slug}`);
      expect(response.status()).toBe(200);

      const body = (await response.json()) as DetailBody;
      expect(body.success).toBe(true);
      expect(body.data.product).not.toHaveProperty('variants');
      for (const size of body.data.product.sizes) {
        expect(Object.keys(size).sort()).toEqual(['inStock', 'lowStock', 'size']);
      }
      expect(JSON.stringify(body)).not.toMatch(/"stock"/);
    }

    const tempo = (await (await request.get('/api/products/tempo-racer')).json()) as DetailBody;
    expect(tempo.data.product.sizes.every((size) => size.lowStock === true)).toBe(true);
  });
});
